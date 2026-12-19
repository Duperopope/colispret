import {useState} from 'react';
import {Calculator, Printer} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {usePublicLanguage} from './PublicLanguage.jsx';
import {kilogramsToGrams,quoteDepositPrice} from './pricing.js';
import {openTariffPrint} from './TariffPrint.js';
import './TariffQuote.css';

const modes={per_deposit:'Par bon de dépôt',per_parcel:'Par colis'};

// The rules come from the selected office's MFA-protected administration RPC.
// This screen reads the persisted rules, not unsaved tariff form inputs.
export function TariffQuote({office,operators,rules,directions}) {
 const tx=useTeamText(),language=usePublicLanguage()?.language;
 const [direction,setDirection]=useState('FR-MA'),[city,setCity]=useState(''),[agentId,setAgentId]=useState('');
 const [weights,setWeights]=useState(['']),[result,setResult]=useState(null),[printError,setPrintError]=useState(false);
 const allowedAgent=operators.some(a=>a.user_id===agentId);
 const snapshot=result?.quote;
 const price=snapshot&&new Intl.NumberFormat(language==='ary'?'ar-MA':'fr-FR',{style:'currency',currency:snapshot.currency});
 const amount=snapshot&&price.format(snapshot.totalMinor/100);
 function edit(fn,value){fn(value);setResult(null);setPrintError(false);}
 function estimate(event){
  event.preventDefault();
  setPrintError(false);
  const parcelWeights=weights.map(kilogramsToGrams);
  if(!city.trim()||parcelWeights.some(w=>w===null))return setResult({message:'Indiquez la ville d’arrivée et le poids de chaque colis.'});
  const quote=quoteDepositPrice({rules,officeId:office.id,agentId:allowedAgent?agentId:null,city,direction,parcelWeights,at:new Date().toISOString()});
  return setResult(quote.ok?{quote:quote.snapshot,city:city.trim()}:{message:quote.reason==='no_rule'?
   'Aucun tarif ne correspond à ce trajet.':'Impossible de calculer ce devis avec les règles enregistrées.'});
 }
 if(!office.active)return <p className="hint">{tx('Choisissez un bureau actif pour préparer un devis.')}</p>;
 return <section className="cp-tariff-quote flow" aria-label={tx('Devis indicatif')}>
  <div><h3>{tx('Devis indicatif')}</h3><p>{tx('Le devis utilise les tarifs enregistrés pour ce bureau et ne crée ni colis ni facture.')}</p></div>
  <form className="flow" onSubmit={estimate}>
   <div className="cp-tariff-quote-grid">
    <label className="field">{tx('Sens du transport')}<select value={direction} onChange={e=>edit(setDirection,e.target.value)}>
     {Object.entries(directions).map(([v,name])=><option key={v} value={v}>{tx(name)}</option>)}
    </select></label>
    <label className="field">{tx('Ville de destination')}<input value={city} onChange={e=>edit(setCity,e.target.value)} maxLength={100} required/></label>
    <label className="field">{tx('Agent')}<select value={allowedAgent?agentId:''} onChange={e=>edit(setAgentId,e.target.value)}>
     <option value="">{tx('Tarif du bureau')}</option>
     {operators.map(a=><option key={a.user_id} value={a.user_id}>{[a.operator_id,[a.first_name,a.last_name].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</option>)}
    </select></label>
    <label className="field">{tx('Nombre de colis')}<select value={weights.length} onChange={e=>edit(setWeights,Array.from({length:Number(e.target.value)},(_,i)=>weights[i]??''))}>
     {[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}
    </select></label>
    {weights.map((weight,i)=><label className="field" key={i}>{tx('Poids du colis')} {i+1} (kg)
     <input inputMode="decimal" value={weight} maxLength={12} required onChange={e=>edit(setWeights,weights.map((w,j)=>i===j?e.target.value:w))}/>
    </label>)}
   </div>
   <button type="submit" className="btn primary"><Calculator size={17} aria-hidden="true"/>{tx('Calculer le devis')}</button>
  </form>
  <div aria-live="polite">
   {result?.message&&<p className="hint">{tx(result.message)}</p>}
   {snapshot&&<div className="cp-tariff-quote-result">
    <dl>{[
     ['Bureau de départ',office.name],
     ['Montant par kilo',price.format(snapshot.rateMinorPerKg/100)],
     ['Montant minimum',price.format(snapshot.minimumMinor/100)],
     ['Appliquer le minimum',tx(modes[snapshot.minimumMode])],
     ['Total estimé',amount]
    ].map(([label,value])=><div key={label}><dt>{tx(label)}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>
    <p>{tx('Montant indicatif. Ce n’est ni une facture ni un montant encaissé.')}</p>
   </div>}
  </div>
  {snapshot&&<button type="button" className="btn secondary" onClick={()=>setPrintError(!openTariffPrint({
   quote:snapshot,city:result.city,amount,tx,language,title:'Devis indicatif',office:office.name
  }))}><Printer size={17} aria-hidden="true"/>{tx('Voir le devis imprimable')}</button>}
  {printError&&<p role="alert">{tx('L’aperçu n’a pas pu s’ouvrir. Autorisez les fenêtres de ce site, puis réessayez.')}</p>}
 </section>;
}
