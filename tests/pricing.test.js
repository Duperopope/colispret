import {test} from 'node:test'
import assert from 'node:assert/strict'
import {kilogramsToGrams,moneyToMinor,quoteDepositPrice,quoteParcelPrice,tariffCityKey,validateTariffRule} from '../src/pricing.js'

const rule = {id:'office',officeId:'st-etienne',direction:'FR-MA',currency:'EUR',rateMinorPerKg:201,minimumMinor:0}
const shipment = {officeId:'st-etienne',agentId:'TG-0001',direction:'FR-MA',city:' Tanger ',at:'2027-01-03T11:00:00.000Z',weightGrams:1500}
const quote = (rules,patch) => quoteParcelPrice({...shipment,rules,...patch})
const snapshot = (rules,patch) => {const result=quote(rules,patch);assert.equal(result.ok,true);return result.snapshot}

test('conversion décimale explicite, sans arrondir un poids saisi ni accepter l’exponentiel',()=>{
 assert.equal(kilogramsToGrams('1,001'),1001)
 assert.equal(kilogramsToGrams('0.001'),1)
 assert.equal(kilogramsToGrams('100000'),100_000_000)
 assert.equal(moneyToMinor('2,07'),207)
 assert.equal(moneyToMinor('0'),0)
 for(const x of ['','0','0.0001','1e0','-1','1,0.2','100000.001',1])assert.equal(kilogramsToGrams(x),null)
 for(const x of ['1.001','1e3','1 000','-1',false])assert.equal(moneyToMinor(x),null)
})

test('priorité agent-ville, agent, bureau-ville, bureau; indépendante de l’ordre',()=>{
 const city={...rule,id:'city',city:'tAnGeR',currency:'MAD'}
 const agent={...rule,id:'agent',agentId:'TG-0001'}
 const both={...agent,id:'both',city:'tanger'}
 assert.equal(snapshot([both,agent,city,rule]).ruleId,'both')
 assert.equal(snapshot([rule,city,agent]).scope,'agent_default')
 assert.equal(snapshot([rule,city]).scope,'office_city')
 assert.equal(snapshot([rule,city]).currency,'MAD')
 assert.equal(snapshot([rule]).scope,'office_default')
})

test('pas de tarif inventé ou de conversion implicite pour une autre route/office/agent',()=>{
 assert.deepEqual(quote([]),{ok:false,reason:'no_rule'})
 assert.equal(quote([{...rule,officeId:'rabat'}]).reason,'no_rule')
 assert.equal(quote([{...rule,direction:'MA-FR'}]).reason,'no_rule')
 assert.equal(quote([{...rule,agentId:'TG-0002'}]).reason,'no_rule')
 assert.equal(quote([{...rule,city:'casablanca'}]).reason,'no_rule')
 assert.equal(quote([rule],{weightGrams:null}).reason,'invalid_input')
})

test('demi-centime arrondi vers le haut et application du minimum sans taux de TVA',()=>{
 const result = snapshot([{...rule,minimumMinor:500}])
 assert.equal(result.baseMinor,302)
 assert.equal(result.totalMinor,500)
 assert.equal(result.minimumApplied,true)
 assert.equal(snapshot([rule],{weightGrams:1499}).baseMinor,301)
 assert.equal(snapshot([{...rule,rateMinorPerKg:1_000_000_000}],{weightGrams:100_000_000}).totalMinor,100_000_000_000_000)
 assert.deepEqual(Object.keys(result).filter(k=>/vat|tax|invoice/i.test(k)),[])
})

test('fenêtre active en UTC : début inclus, fin exclue ; les dates impossibles ne passent pas',()=>{
 const timed={...rule,validFrom:shipment.at,validUntil:'2027-01-04T00:00:00.000Z'}
 assert.equal(snapshot([timed]).ruleId,rule.id)
 assert.equal(quote([timed],{at:timed.validUntil}).reason,'no_rule')
 assert.equal(quote([{...timed,active:false}]).reason,'no_rule')
 assert.throws(()=>validateTariffRule({...rule,validFrom:'2027-02-30T00:00:00.000Z'}))
})

test('les doubles règles au niveau effectif bloquent le prix sans revenir au bureau',()=>{
 assert.equal(quote([rule,{...rule,id:'same-rank',currency:'MAD'}]).reason,'ambiguous_rules')
 assert.equal(quote([rule,{...rule,id:'same-rank'},{...rule,id:'city',city:'Tanger'}]).snapshot.ruleId,'city')
 assert.equal(quote([rule,rule]).reason,'invalid_rules')
 assert.equal(quote([{...rule,rateMinorPerKg:2.983}]).reason,'invalid_rules')
})

test('instantané sérialisable et indépendant de l’évolution ultérieure de la grille',()=>{
 const input={...rule}
 const prior=snapshot([input])
 input.rateMinorPerKg=500
 assert.notEqual(snapshot([input]).totalMinor,prior.totalMinor)
 assert.equal(prior.rateMinorPerKg,201)
 assert.equal(prior.kind,'tariff_estimate')
 assert.equal(prior.calculatedAt,shipment.at)
 assert.equal(prior.version,1)
 assert.deepEqual(JSON.parse(JSON.stringify(prior)),prior)
 assert.equal(Object.isFrozen(prior),true)
})

test('identification ville avec accents, casse et espaces, sans déduire le pays',()=>{
 assert.equal(tariffCityKey('  Saint-Étienne  '),'saint-etienne')
 assert.equal(tariffCityKey('Tétouan'),'tetouan')
 assert.equal(tariffCityKey('  '),null)
})

test('minimum par dépôt ou par colis sans mode implicite',()=>{
 const rules=[{...rule,rateMinorPerKg:210,minimumMinor:400}]
 const context={...shipment,rules,parcelWeights:[1000,1500]}
 assert.equal(quoteDepositPrice(context).reason,'minimum_mode_required')
 const perParcel=quoteDepositPrice({...context,minimumMode:'per_parcel'}).snapshot
 const perDeposit=quoteDepositPrice({...context,minimumMode:'per_deposit'}).snapshot
 assert.equal(perParcel.totalMinor,800)
 assert.equal(perDeposit.totalMinor,525)
 assert.equal(perDeposit.parcelCount,2)
 assert.equal(perDeposit.kind,'deposit_tariff_estimate')
 assert.equal(quoteDepositPrice({...context,minimumMode:'per_deposit',parcelWeights:[0]}).reason,'invalid_input')
 assert.equal(quoteDepositPrice({...context,minimumMode:'per_deposit',rules:[]}).reason,'no_rule')
})
