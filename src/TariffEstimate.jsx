import {useEffect,useRef,useState} from 'react';
import {Calculator, Printer} from 'lucide-react';
import {openTariffPrint} from './TariffPrint.js';
import {usePublicLanguage} from './PublicLanguage.jsx';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';
import {kilogramsToGrams,quoteDepositPrice,tariffCityKey} from './pricing.js';

export function TariffEstimate({form,count,busy}) {
 const tx=useTeamText(),[loading,setLoading]=useState(false),[result,setResult]=useState(null);
 const language=usePublicLanguage()?.language;
 const [printError,setPrintError]=useState(false);
 const active=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 async function estimate(){
  setPrintError(false);
  const fields=new FormData(form.current);
  const city=fields.get('recipient.city');
  const from=tariffCityKey(fields.get('sender.country')),to=tariffCityKey(fields.get('recipient.country'));
  const direction=from==='france'&&to==='maroc'?'FR-MA':from==='maroc'&&to==='france'?'MA-FR':null;
  const parcelWeights=Array.from({length:count},(_,i)=>kilogramsToGrams(fields.get(i===0?'weight':'weight-'+i)));
  if(!tariffCityKey(city)||parcelWeights.some(w=>w===null))return setResult({message:'Indiquez la ville d’arrivée et le poids de chaque colis.'});
  const unavailable='Estimation indisponible. Le dépôt peut toujours être enregistré.';
  if(!direction)return setResult({message:unavailable});
  setLoading(true);setResult(null);
  try{
   const context=await cloudRPC('cp_pricing_my_rules');
   const quote=quoteDepositPrice({...context,city,direction,parcelWeights,at:new Date().toISOString()});
   if(active.current)setResult(quote.ok?{quote:quote.snapshot,city:city.trim()}:{message:quote.reason==='no_rule'?'Aucun tarif ne correspond à ce trajet.':unavailable});
  }catch{if(active.current)setResult({message:unavailable});}
  finally{if(active.current)setLoading(false);}
 }
 const amount=result?.quote&&new Intl.NumberFormat('fr-FR',{style:'currency',currency:result.quote.currency}).format(result.quote.totalMinor/100);
 return <section className="cp-create-section flow" aria-label={tx('Estimation du transport')}>
  <button type="button" className="btn secondary" onClick={estimate} disabled={busy||loading}>
   <Calculator size={17} aria-hidden="true"/>{tx('Estimer le prix du transport')}
  </button>
  <div aria-live="polite">
   {result?.message&&<p className="hint">{tx(result.message)}</p>}
   {amount&&<><strong>{tx('Estimation du transport')} : <bdi>{amount}</bdi></strong>
    <p className="hint">{tx('Montant indicatif. Ce n’est ni une facture ni un montant encaissé.')}</p></>}
  </div>
  {amount&&<button type="button" className="btn secondary" disabled={busy||loading} onClick={()=>setPrintError(!openTariffPrint({quote:result.quote,city:result.city,amount,tx,language}))}>
   <Printer size={17} aria-hidden="true"/>{tx('Voir l’estimation imprimable')}
  </button>}
  {printError&&<p role="alert">{tx('L’aperçu n’a pas pu s’ouvrir. Autorisez les fenêtres de ce site, puis réessayez.')}</p>}
 </section>;
}
