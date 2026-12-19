// Display only pricing totals and logistics context. No customer data, invoice
// identifiers, tax, payment records or persistence enter the print document.
export function openTariffPrint({quote,city,amount,tx,language='fr',title='Estimation non facturée',office}){
 const view=window.open('','_blank');
 if(!view||view.closed)return false;
 view.opener=null;
 const doc=view.document, isDarija=language==='ary';
 doc.documentElement.lang=isDarija?'ary-MA':'fr';
 doc.documentElement.dir=isDarija?'rtl':'ltr';
 doc.title=tx(title);
 const append=(parent,tag,value,attrs={})=>{
  const element=doc.createElement(tag);
  if(value!==undefined)element.textContent=value;
  for(const [key,text] of Object.entries(attrs))element.setAttribute(key,text);
  parent.appendChild(element);
  return element;
 };
 append(doc.head,'meta',undefined,{charset:'utf-8'});
 append(doc.head,'meta',undefined,{name:'viewport',content:'width=device-width, initial-scale=1'});
 append(doc.head,'style',`
  *{box-sizing:border-box}
  body{margin:0;padding:clamp(1rem,5vw,3rem);background:#f7f5ef;color:#21201b;font:1rem/1.5 system-ui,sans-serif}
  main{max-width:37rem;margin:auto;padding:clamp(1rem,5vw,2.4rem);background:white;border:1px solid #ded9c8;border-top:4px solid #aa7927;border-radius:.9rem}
  h1{font-size:clamp(1.6rem,6vw,2rem);line-height:1.15;margin:.25rem 0 1rem}
  .brand{margin:0;color:#6b490a;font-weight:700;letter-spacing:.1em}
  dl{margin-block:1.5rem}.line{display:flex;justify-content:space-between;flex-wrap:wrap;gap:.25rem 1rem;border-bottom:1px solid #ded9c8;padding:.6rem 0}
  dd{margin:0;overflow-wrap:anywhere}.total{font-size:1.26rem;font-weight:700}
  .notice{font-size:.92rem;margin-block:1.25rem}
  button{font:inherit;padding:.6rem 1rem;border:1px solid #514001;border-radius:.5rem;background:#fff2c8;color:#302302;cursor:pointer}
  button:focus-visible{outline:2px solid #514001;outline-offset:3px}
  @page{margin:14mm}
  @media print{body{padding:0;background:#fff}.toolbar{display:none!important}main{border-radius:0;max-width:none;break-inside:avoid}}
 `);
 const main=append(doc.body,'main');
 append(main,'p','TATA GOLDEN',{class:'brand'});
 append(main,'h1',tx(title));
 const when=new Intl.DateTimeFormat(isDarija?'ar-MA':'fr-FR',{dateStyle:'long',timeStyle:'short'}).format(new Date(quote.calculatedAt));
 append(main,'time',when,{datetime:quote.calculatedAt});
 const lines=append(main,'dl');
 const price=new Intl.NumberFormat('fr-FR',{style:'currency',currency:quote.currency});
 const kg=new Intl.NumberFormat(isDarija?'ar-MA':'fr-FR',{style:'unit',unit:'kilogram',maximumFractionDigits:3});
 for(const [label,value] of [
  ...(office?[['Bureau de départ',office]]:[]),
  ['Sens du transport',tx(quote.direction==='MA-FR'?'Maroc → France':'France → Maroc')],
  ['Ville de destination',city],
  ['Nombre de colis',String(quote.parcelCount)],
  ['Poids total',kg.format(quote.weightGrams/1000)],
  ['Montant par kilo',price.format(quote.rateMinorPerKg/100)],
  ['Montant minimum',price.format(quote.minimumMinor/100)],
  ['Appliquer le minimum',tx(quote.minimumMode==='per_deposit'?'Par bon de dépôt':'Par colis')],
  ['Total estimé',amount]
 ]){
  const line=append(lines,'div',undefined,{class:label==='Total estimé'?'line total':'line'});
  append(line,'dt',tx(label));
  append(append(line,'dd'),'bdi',value);
 }
 append(main,'p',tx('Montant indicatif. Ce n’est ni une facture ni un montant encaissé.'),{class:'notice'});
 const tools=append(main,'div',undefined,{class:'toolbar'});
 const print=append(tools,'button',tx('Imprimer l’estimation'),{type:'button'});
 print.addEventListener('click',()=>view.print());
 return true;
}
