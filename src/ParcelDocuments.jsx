import {ChevronRight,ClipboardList,FileText,Printer,QrCode,Truck} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import './ParcelDocuments.css';

const parcelDocuments=[
 ['receipt','Bon de dépôt','A4',FileText],
 ['thermal','Étiquette QR','100 × 150 mm',QrCode],
 ['slip','Bon de livraison','A4',Truck]
];
export function ParcelDocuments({id,busy,print,openReceipt}){
 const tx=useTeamText(),grouped=Boolean(openReceipt);
 const rows=grouped?[['receipt','Bon de dépôt groupé','A4',FileText],...parcelDocuments.slice(1),['manifest','Liste de remise groupée','A4',ClipboardList]]:parcelDocuments;
 return <section className="cp-detail-section cp-detail-documents cp-documents" aria-labelledby={id}>
  <h3 id={id}>{tx('Documents du colis')}</h3>
  <div className="cp-documents-pack">
   <button type="button" className="btn primary" disabled={busy} onClick={()=>grouped?openReceipt('dossier'):print('dossier')}>
    <Printer size={18} aria-hidden="true"/>{tx('Tout imprimer')}
   </button>
   <p>{tx(grouped?'Un dossier A4 pour tout le bon groupé.':'Bon de dépôt, étiquette QR et bon de livraison en un dossier A4.')}</p>
  </div>
  <ul className="cp-document-list">
   {rows.map(([format,label,size,Icon])=><li key={format}>
    <button type="button" aria-label={tx(label)} className="cp-document-row" disabled={busy}
     onClick={()=>grouped&&['receipt','manifest'].includes(format)?openReceipt(format):print(format)}>
     <span className="cp-document-icon"><Icon size={18} aria-hidden="true"/></span>
     <span className="cp-document-name">
      <strong>{tx(label)}</strong>{grouped&&['thermal','slip'].includes(format)&&<small>{tx('Ce colis uniquement')}</small>}
     </span>
     <span className="cp-document-size" aria-hidden="true" dir="ltr">{size}</span>
     <ChevronRight className="cp-document-arrow" size={16} aria-hidden="true"/>
    </button>
   </li>)}
  </ul>
 </section>;
}
