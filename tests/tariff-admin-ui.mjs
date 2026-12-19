// Isolated administration demo harness; no real user, business rates or backend.
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import path from 'node:path'
import {createServer} from 'vite'
import {chromium} from 'playwright'
const testDir=await mkdtemp(path.resolve('tariff-ui-test-'))
let vite,browser
try{
 await writeFile(path.join(testDir,'index.html'),'<main id="root"></main><script type="module" src="./fixture.jsx"></script>')
 await writeFile(path.join(testDir,'fixture.jsx'),`
  import React from 'react'
  import {createRoot} from 'react-dom/client'
  import {TariffAdmin} from '../src/TariffAdmin.jsx'
  window.calls=[]
  let list=[]
  async function rpc(name,args){
   window.calls.push({name,args})
   if(name==='cp_admin_team')return {sites:[{id:'fr',name:'Bureau France',kind:'both',active:true},{id:'ma',name:'Bureau Maroc',kind:'agency',active:true}],operators:[
    {user_id:'agent-fr',operator_id:'TG-0001',site_id:'fr',role:'agency',active:true,first_name:'Camille'},
    {user_id:'agent-ma',operator_id:'TG-0002',site_id:'ma',role:'agency',active:true}
   ]}
   if(name==='cp_pricing_admin_list')return list.filter(r=>r.officeId===args.p_site_id)
   if(name==='cp_pricing_admin_save'){
    const existing=list.find(r=>r.id===args.p_id)
    if(window.rejectRevision)throw Object.assign(new Error('stale'),{code:'40001'})
    const r={id:existing?.id??'tariff',officeId:args.p_site_id,agentId:args.p_agent_id,city:args.p_city,direction:args.p_direction,
     currency:args.p_currency,rateMinorPerKg:args.p_rate_minor_per_kg,minimumMinor:args.p_minimum_minor,minimumMode:args.p_minimum_mode,active:args.p_active,
     revision:(existing?.revision??0)+1}
    list=[...list.filter(r=>r.id!==existing?.id),r]
    return r
   }
   throw new Error('RPC inattendue: '+name)
  }
  createRoot(document.getElementById('root')).render(<TariffAdmin rpc={rpc}/>)
 `)
 vite=await createServer({server:{host:'127.0.0.1',port:0}})
 await vite.listen()
 const address=vite.httpServer.address()
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
 const page=await browser.newPage({viewport:{width:390,height:820}})
 const errors=[]
 page.on('pageerror',error=>errors.push(String(error)))
 await page.goto(`http://127.0.0.1:${address.port}/colispret/${path.basename(testDir)}/`)
 await page.getByLabel('Bureau de départ').selectOption('fr')
 await page.getByText('Aucun tarif défini pour ce bureau.').waitFor()
 const options=await page.getByLabel('Agent',{exact:true}).locator('option').allTextContents()
 assert.equal(options.some(o=>o.includes('TG-0001')),true)
 assert.equal(options.some(o=>o.includes('TG-0002')),false)
 await page.getByLabel('Agent',{exact:true}).selectOption('agent-fr')
 await page.getByLabel('Ville de destination').fill(' Tétouan ')
 await page.getByLabel('Montant par kilo (EUR)').fill('2,15')
 await page.getByLabel('Montant minimum (EUR)').fill('4')
 await page.getByLabel('Appliquer le minimum').selectOption('per_deposit')
 await page.getByRole('button',{name:'Enregistrer la règle'}).click()
 await page.getByText('Règle enregistrée.').waitFor()
 let saves=await page.evaluate(()=>window.calls.filter(c=>c.name==='cp_pricing_admin_save').map(c=>c.args))
 assert.deepEqual(saves,[{p_site_id:'fr',p_direction:'FR-MA',p_currency:'EUR',p_rate_minor_per_kg:215,p_minimum_minor:400,p_minimum_mode:'per_deposit',
  p_city:'tetouan',p_agent_id:'agent-fr',p_active:true}])
 await page.getByLabel('Règle active').uncheck()
 await page.getByRole('button',{name:'Enregistrer la règle'}).click()
 await page.getByText(/minimum 4,00 EUR · Inactif/).waitFor()
 saves=await page.evaluate(()=>window.calls.filter(c=>c.name==='cp_pricing_admin_save').map(c=>c.args))
 assert.equal(saves.at(-1).p_expected_revision,1)
 assert.equal(saves.at(-1).p_active,false)
 await page.evaluate(()=>{window.rejectRevision=true})
 await page.getByRole('button',{name:'Enregistrer la règle'}).click()
 await page.getByRole('alert').getByText(/Cette règle a changé/).waitFor()
 await page.getByRole('button',{name:'Recharger la grille'}).click()
 await page.getByText(/minimum 4,00 EUR · Inactif/).waitFor()
 await page.getByLabel('Bureau de départ').selectOption('ma')
 await page.getByText('Aucun tarif défini pour ce bureau.').waitFor()
 assert.deepEqual(errors,[])
 console.log('TariffAdmin: empty state, office scoping, minor units, inactive edit, stale revision, refresh verified')
}finally{
 await browser?.close()
 await vite?.close()
 await rm(testDir,{recursive:true,force:true})
}
