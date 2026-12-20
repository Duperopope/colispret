import {cityColor,inkFor,handlingLabels,validateHandling,validateCityColors} from './labels.js';
import './print.css';
import './receipt.css';
import {agency,company,registeredOffice,labelLegal,receiptDetails,LEGACY_RECEIPT_VERSION,CUSTOMS_RECEIPT_VERSION,RECEIPT_VERSION} from './receipt.js';
import {qrDataUrl} from './qr.js';
import {connectedParcelQR} from './parcel-qr.js';
import {handlingMarks} from './handling-marks.js';
const limits={name:64,company:64,address:64,address2:64,postalCode:16,city:40,region:40,country:40,phone:32,email:100,ref:64,order:64,carrier:40,tracking:64,sku:40};
function text(value,key,max=limits[key]){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw new TypeError(`Champ ${key} invalide : ${max} caractères maximum, sur une seule ligne.`);
  return value;
}
function address(value={}){const result={};for(const key of ['name','company','address','address2','postalCode','city','region','country','phone','email'])result[key]=text(value[key],key);return result;}
function parcel(value,colors,connected){
  if(!value||typeof value!=='object')throw new TypeError('Colis invalide.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id))throw new TypeError('Identifiant de colis invalide.');
  const result={id:value.id,recipient:address(value.recipient),sender:value.sender?address(value.sender):null,handling:validateHandling(value.handling)};
  result.connected=connected;
  result.draft=value.status==='draft';
  result.trackingNumber=connected&&typeof value.trackingNumber==='string' && /^TG(?:-[A-F0-9]{4}){5}$/.test(value.trackingNumber)?value.trackingNumber:'';
  if(result.recipient.city.trim())result.color=cityColor(result.recipient.city,colors);
  for(const key of ['ref','order','carrier','tracking'])result[key]=text(value[key],key);
  if(value.weight!==null&&value.weight!==undefined&&(!Number.isFinite(value.weight)||value.weight<0||value.weight>100000))throw new TypeError('Poids invalide.');
  result.weight=value.weight;
  const day=value.date||String(value.createdAt||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T12:00:00Z'))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day)throw new TypeError('Date du colis invalide.');
  result.date=day.split('-').reverse().join('/');
  if(!Array.isArray(value.items)||value.items.length>1000)throw new TypeError('Le contenu doit comprendre au maximum 1 000 lignes.');
  result.items=value.items.map(item=>{
    if(!item||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>999999)throw new TypeError('Quantité invalide : entier de 1 à 999 999 attendu.');
    return {name:text(item.name,'nom de l’article',80),sku:text(item.sku,'sku'),quantity:item.quantity};
  });
  return result;
}
function el(tag,className,content){const node=document.createElement(tag);if(className)node.className=className;if(content!==undefined)node.textContent=String(content);return node;}
function append(parent,...children){parent.append(...children);return parent;}
function logo(){const image=el('img','cp-logo');image.src='/colispret/logo.svg';image.alt='TATA GOLDEN';return image;}
function header(title,sub){return append(el('header','cp-heading'),logo(),append(el('div'),el('h1',null,title),...(sub?[el('p',null,sub)]:[])));}
function addressLines(person){return [person.name,person.company,person.address,person.address2,[person.postalCode,person.city].filter(Boolean).join(' '),person.region,person.country,person.phone].filter(Boolean);}
function lineEstimate(person,columns){return addressLines(person).reduce((sum,line)=>sum+Math.ceil(line.length/columns),0);}
function addressBlock(person,title,compact=false,autoDirection=false){
  const block=el('section','cp-address'+(compact?' cp-address-small':'')+(lineEstimate(person,35)<=7?' cp-address-readable':''));block.append(el('h2',null,title));
  for(const line of [person.name,person.company,person.address,person.address2,[person.postalCode,person.city].filter(Boolean).join(' '),person.region,person.country])if(line){
    const row=el('div',null,line);
    if(autoDirection)row.dir='auto';
    block.append(row);
  }
  if(person.phone)block.append(el('div','cp-phone',person.phone));
  if(!Object.values(person).some(Boolean))block.append(el('div',null,'Non renseigné'));
  return block;
}
function field(label,value){return append(el('div','cp-field'),el('span',null,label),el('strong',null,value||'—'));}
function parcelNumberBlock(p){
  return append(el('section','cp-public-tracking'),el('h2',null,'Numéro de colis'),el('strong',null,p.trackingNumber||'Pas encore disponible'));
}
const connectedRef=p=>p.ref?('Référence : '+p.ref):'TATA GOLDEN';
function fields(p){return append(el('div','cp-fields'),field('Référence',p.ref),field('Commande',p.order),field('Date',p.date),field('Poids',p.weight==null?'Non renseigné':p.weight.toLocaleString('fr-FR')+' kg'));}
function qr(url){const image=el('img','cp-qr');image.src=url;image.alt='Code QR du colis';return image;}
function footer(page,{currentReceipt=false}={}){
  const block=el('footer','cp-footer');
  block.append(el('div',null,'Prestataire : '+company),el('div',null,registeredOffice));
  if(!currentReceipt)block.append(el('div',null,'Agence de dépôt : '+agency));
  block.append(el('div',null,currentReceipt?page:`${page?page+' · ':''}Ne constitue pas un affranchissement`));
  return block;
}
function sheet(format){const page=el('section','cp-sheet cp-'+format);page.setAttribute('aria-label',format==='thermal'?'Étiquette 100 × 150 mm':'Page A4');return page;}
function label(p,defaultSender,url,position,total){
  const sender=p.sender||defaultSender;
  const roomy=lineEstimate(p.recipient,18)*22+Math.max(1,lineEstimate(sender,32))*12<=170 && [p.ref,p.order,p.carrier,p.tracking].every(value=>value.length<=32);
  const label=el('article','cp-label'+(roomy?' cp-label-roomy':''));
  const marks=handlingMarks(p.handling);
  const heading=header('TATA GOLDEN');
  heading.classList.add('cp-label-brand');
  heading.querySelector('.cp-logo').alt='';
  heading.lastElementChild.append(el('p','cp-label-caption','Étiquette colis'));
  heading.append(el('span','cp-label-count',`Colis ${position} / ${total}`));
  if(marks)label.classList.add('cp-label-has-marks');
  if(p.color){
    label.classList.add('cp-sorted');
    label.style.setProperty('--cp-city',p.color);
    label.style.setProperty('--cp-city-ink',inkFor(p.color));
    const city=el('bdi',null,p.recipient.city);
    city.dir='auto';
    city.style.fontSize=Math.min(25,440/Array.from(p.recipient.city.toUpperCase()).length)+'px';
    label.append(append(el('div','cp-city-stripe'),city));
  }
  label.append(heading);
  if(marks)label.append(marks);
  label.append(addressBlock(sender,'Expéditeur',true,true),addressBlock(p.recipient,'Destinataire',false,true),fields(p));
  const bottom=el('div','cp-label-bottom');
  const printedId=p.connected?
    append(el('div','cp-carrier cp-connected-label'),field('Numéro de colis',p.trackingNumber||'Pas encore disponible')):
    append(el('div','cp-carrier'),field('Transporteur',p.carrier),field('Suivi',p.tracking),el('p','cp-id',p.id));
  printedId.append(el('footer','cp-footer',labelLegal));
  bottom.append(qr(url),printedId);
  label.append(bottom);return label;
}
function table(headers,rows,widths){
  const table=el('table','cp-table');
  if(widths){const cols=el('colgroup');for(const width of widths){const col=el('col');col.style.width=width;cols.append(col);}table.append(cols);}
  const head=el('thead'),hr=el('tr');for(const title of headers){const th=el('th',null,title);th.scope='col';hr.append(th);}head.append(hr);table.append(head);
  const body=el('tbody');for(const row of rows){const tr=el('tr');for(const value of row)tr.append(el('td',null,value));body.append(tr);}table.append(body);return table;
}
function slip(p,sender,url){
  const pages=[],perPage=p.connected?8:10,count=Math.max(1,Math.ceil(p.items.length/perPage));
  for(let i=0;i<count;i++){
    const page=sheet('slip');page.append(header('Bon de livraison',p.connected?connectedRef(p):`Colis ${p.id}`));
    if(p.connected){page.classList.add('cp-shared-slip');page.append(parcelNumberBlock(p));}
    page.append(fields(p));
    page.append(append(el('div','cp-addresses'),addressBlock(sender,'Client expéditeur'),addressBlock(p.recipient,'Client destinataire')));
    page.append(table(['Référence article','Désignation','Quantité'],p.items.slice(i*perPage,(i+1)*perPage).map(item=>[item.sku,item.name,item.quantity]),['24%','62%','14%']));
    if(!p.items.length)page.append(el('p','cp-empty','Aucun contenu renseigné.'));
    page.append(el('p','cp-total',`${p.items.length} ligne(s) · ${p.items.reduce((n,item)=>n+item.quantity,0).toLocaleString('fr-FR')} unité(s) au total`));
    page.append(append(el('div','cp-slip-bottom'),...(p.connected?[]:[qr(url)]),append(el('div','cp-signatures'),el('section',null,'Remis par · Nom, date et signature'),el('section',null,'Reçu par · Nom, date et signature'))));
    page.append(footer(`Page ${i+1}/${count}`));pages.push(page);
  }
  return pages;
}
const historicalProject=version=>version===LEGACY_RECEIPT_VERSION;
const receiptTitle=version=>historicalProject(version)?'Conditions générales de dépôt · Projet à valider par TATA GOLDEN':'Consignes de dépôt et de retrait';
const customsLayout=version=>version===RECEIPT_VERSION||version===CUSTOMS_RECEIPT_VERSION;
const receiptFooter=(version,page)=>[historicalProject(version)?'Projet non contractuel':null,'Page '+page].filter(Boolean).join(' · ');
function appendSenderAcknowledgement(conditions,version){
 if(version!==RECEIPT_VERSION)return;
 conditions.append(append(el('p','cp-sender-ack'),el('strong',null,'Déclaration de l’expéditeur avant signature : '),
  el('span',null,'Je reconnais être responsable du contenu de mes colis et de l’exactitude de ma déclaration auprès des douanes et des autorités compétentes, notamment si un produit est illicite ou prohibé. Ce bon ne remplace pas une déclaration en douane. Tata Golden reste tenue de ses propres obligations.')));
}
function appendReceiptTerms(conditions,terms){
 for(const [title,description,tone] of terms){
  const line=el('p',tone==='alert'?'cp-receipt-alert':tone==='ary'?'cp-receipt-ar':null);
  if(tone==='ary'){line.dir='rtl';line.lang='ary';}
  if(title)line.append(el('strong',null,title+' : '));
  line.append(el('span',null,description));
  conditions.append(line);
 }
}
function receipt(p,sender,url,events){
  const {version,terms,received,actor}=receiptDetails(events);
  const roomy=lineEstimate(sender,30)<=7 && lineEstimate(p.recipient,30)<=7 &&
    p.items.slice(0,3).every(x=>x.name.length<=30&&x.sku.length<=16);
  // Keep the terms and the signatures on the signed first page. Move long
  // inventories to the numbered annex, rather than reducing legal font size.
  const denseCustoms=customsLayout(version)&&!roomy;
  const pages=[],first=denseCustoms?1:3,more=denseCustoms?11:10;
  const count=1+Math.ceil(Math.max(0,p.items.length-first)/more);
  for(let i=0;i<count;i++){
    const page=sheet('receipt');
    if(!historicalProject(version))page.classList.add('cp-receipt-updated');
    if(customsLayout(version))page.classList.add('cp-receipt-customs');
    if(!customsLayout(version) && !i && roomy)page.classList.add('cp-receipt-roomy');
    const heading=header(i?'Annexe · Contenu déclaré':'Bon de dépôt',(p.connected?connectedRef(p):`Réf. ${p.ref} · Colis ${p.id}`)+(i?'':' · Total colis : 1'));
    if(!p.connected)heading.append(qr(url));
    page.append(heading);
    if(p.connected){page.classList.add('cp-shared-receipt');page.append(parcelNumberBlock(p));}
    if(!i){
      page.append(append(el('div','cp-fields'),field('Réception',received),field('Agent de dépôt',text(actor,'agent',64)),field('Poids',p.weight==null?'Non renseigné':p.weight.toLocaleString('fr-FR')+' kg'),field('Unités',p.connected&&!p.items.length?'Non renseigné':String(p.items.reduce((n,x)=>n+x.quantity,0)))));
      page.append(append(el('div','cp-addresses'),addressBlock(sender,'Client expéditeur'),addressBlock(p.recipient,'Client destinataire')));
    }
    const start=i?first+(i-1)*more:0;
    const rows=p.items.slice(start,start+(i?more:first)).map(x=>[x.sku,x.name,x.quantity]);
    if(rows.length)page.append(table(['Réf. article','Contenu déclaré','Quantité'],rows,['24%','62%','14%']));
    else page.append(el('strong',null,'Contenu non renseigné · À vérifier avant dépôt.'));
    if(!i){
      if(p.connected&&p.handling.length)page.append(el('p','cp-receipt-handling','Manutention : '+p.handling.map(code=>handlingLabels[code]).join(' · ')));
      if(count>1)page.append(el('p',null,`Suite du contenu en annexe · ${count-1} page(s) à joindre.`));
      const conditions=el('section','cp-receipt-terms');
      conditions.append(el('h2',null,receiptTitle(version)));
      appendReceiptTerms(conditions,terms);
      appendSenderAcknowledgement(conditions,version);
      page.append(conditions,append(el('div','cp-signatures'),el('section',null,'Client expéditeur · Nom, date et signature'),el('section',null,'Agent de dépôt · Identifiant, date et signature')));
    }
    page.append(footer(receiptFooter(version,`${i+1}/${count}`),{currentReceipt:customsLayout(version)}));
    pages.push(page);
  }
  return pages;
}
function groupedReceipt(shipments,inputs,group){
 const page=sheet('receipt');page.classList.add('cp-shared-receipt');
 const head=shipments[0],parts=inputs.map(p=>receiptDetails(p.events));
 const {terms,version}=parts[0];
 const mixed=parts.some(part=>part.version!==version);
 if(mixed||!historicalProject(version))page.classList.add('cp-receipt-updated');
 if(!mixed&&customsLayout(version))page.classList.add('cp-receipt-customs');
 const allReceived=shipments.every(p=>!p.draft);
 const id=typeof group.id==='string'&&/^[0-9a-f-]{36}$/i.test(group.id)?group.id.replaceAll('-','').toUpperCase():'';
 if(!id)throw new TypeError('Bon de dépôt groupé invalide.');
 page.append(header('Bon de dépôt groupé',`BD-${id} · Total colis : ${shipments.length}`));
 if(!allReceived)page.append(el('p',null,'Bon préparé · chaque colis doit être réceptionné séparément.'));
 page.append(append(el('div','cp-addresses'),addressBlock(head.sender||address(),'Client expéditeur',true),addressBlock(head.recipient,'Client destinataire',true)));
 page.append(table(['Colis / Référence','Numéro de colis','Poids','Dépôt'],shipments.map((p,i)=>[
  String(i+1)+(p.ref?' · '+p.ref:''),p.trackingNumber||'Non disponible',
  p.weight==null?'—':p.weight.toLocaleString('fr-FR')+' kg',p.draft?'À réceptionner':parts[i].received
 ]),['26%','35%','12%','27%']));
 const conditions=el('section','cp-receipt-terms');
 conditions.append(el('h2',null,mixed?'Versions des consignes de dépôt':receiptTitle(version)));
 if(mixed){
  conditions.append(el('p',null,'Les colis de ce bon n’ont pas tous la même édition. Consultez le bon individuel de chaque colis.'));
  const groups=new Map();
  parts.forEach((part,index)=>groups.set(part.version,[...(groups.get(part.version)??[]),index+1]));
  for(const [edition,members] of groups)conditions.append(el('p',null,`${edition===RECEIPT_VERSION?'Consignes actuelles':edition} : colis ${members.join(', ')}.`));
 }else {appendReceiptTerms(conditions,terms);appendSenderAcknowledgement(conditions,version);}
 page.append(conditions,append(el('div','cp-signatures'),el('section',null,'Client expéditeur · Nom, date et signature'),el('section',null,'Agent de dépôt · Identifiant, date et signature')));
 page.append(footer(mixed?'Voir les éditions par colis · Page 1/1':receiptFooter(version,'1/1'),{currentReceipt:parts.some(part=>customsLayout(part.version))}));
 return page;
}
/** Creates detached printable pages. The caller owns preview, insertion and print(). */
export async function preparePrint({parcels,sender,format,offset=0,cityColors,connected=false,depositReceipt=null,depositGroups=null}){
  if(!['a4','thermal','slip','receipt','manifest'].includes(format))throw new TypeError('Format d’impression inconnu.');
  if(!Number.isInteger(offset)||offset<0||offset>3)throw new TypeError('Le décalage A4 doit être compris entre 0 et 3.');
  if(!Array.isArray(parcels)||!parcels.length||parcels.length>500)throw new TypeError('Sélectionnez de 1 à 500 colis.');
  const colors=validateCityColors(cityColors);
  const shipments=parcels.map(item=>parcel(item,colors,connected)),from=address(sender);
  const numberOf=new Map();
  if(connected&&['a4','thermal'].includes(format)){
   const groups=new Map((depositGroups??[]).map(group=>[group.id,group]));
   if(depositReceipt)groups.set(depositReceipt.id,depositReceipt);
   for(const p of parcels){
    if(!p.depositReceiptId&&!depositReceipt)continue;
    const group=groups.get(p.depositReceiptId||depositReceipt?.id),members=group?.parcels;
    const index=members?.findIndex?.(member=>member?.id===p.id);
    if(!Array.isArray(members)||members.length<2||members.length>6||!(index>=0)||
      new Set(members.map(member=>member?.id)).size!==members.length||
      (p.receiptPosition!=null&&p.receiptPosition!==index+1))throw new TypeError('Bon de dépôt groupé invalide.');
    numberOf.set(p.id,[index+1,members.length]);
   }
  }
  const parcelLabel=(p,url)=>label(p,from,url,...(numberOf.get(p.id)??[1,1]));
  const root=el('div','cp-print-root');root.dataset.format=format;root.dir='ltr';
  if(format==='manifest'){
    const firstSender=shipments[0].sender;
    const sharedSender=firstSender&&shipments.every(p=>p.sender&&JSON.stringify(p.sender)===JSON.stringify(firstSender))?firstSender:null;
    const multipleSenders=connected&&!sharedSender&&shipments.some(p=>p.sender);
    const count=Math.ceil(shipments.length/6);
    for(let i=0;i<count;i++){
      const page=sheet('manifest');
      page.append(header('Liste de remise',`${shipments.length} colis sélectionné(s)`),
        multipleSenders?el('p',null,'Plusieurs expéditeurs · Voir les bons de dépôt.'):addressBlock(sharedSender||from,'Expéditeur',true));
      page.append(table(['Référence / commande','Destinataire',connected?'Numéro de colis':'Transporteur / suivi','Poids'],shipments.slice(i*6,(i+1)*6).map(p=>[[p.ref,p.order].filter(Boolean).join(' / ')||(connected?'—':p.id),[p.recipient.name,p.recipient.company,p.recipient.postalCode,p.recipient.city].filter(Boolean).join(' · '),connected?(p.trackingNumber||'Pas encore disponible'):[p.carrier,p.tracking].filter(Boolean).join(' / '),p.weight==null?'—':p.weight.toLocaleString('fr-FR')+' kg']),['26%','34%','29%','11%']));
      page.append(el('div','cp-manifest-sign','Remis le : ____________________    Remis par / reçu par : ____________________'),footer(`Page ${i+1}/${count}`));root.append(page);
    }
  }else{
    const urls=connected&&['receipt','slip'].includes(format)?[]:await Promise.all(shipments.map(p=>qrDataUrl(connected?connectedParcelQR(p.id):'CP1:'+p.id)));
    if(format==='receipt'){
      if(connected&&depositReceipt)root.append(groupedReceipt(shipments,parcels,depositReceipt));
      else {
       const groups=new Map((depositGroups??[]).map(group=>[group.id,group]));
       const seen=new Set();
       shipments.forEach((p,i)=>{
        const id=connected?parcels[i].depositReceiptId:null;
        if(!id){root.append(...receipt(p,p.sender||address(),urls[i],parcels[i].events));return;}
        if(seen.has(id))return;
        const group=groups.get(id);
        if(!group||!Array.isArray(group.parcels)||group.parcels.length<2||group.parcels.length>6)throw new TypeError('Bon de dépôt groupé invalide.');
        root.append(groupedReceipt(group.parcels.map(child=>parcel(child,colors,true)),group.parcels,group));
        seen.add(id);
       });
      }
    }else if(format==='a4'){
      let page;
      for(let index=0;index<offset+shipments.length;index++){
        if(index%4===0){page=sheet('a4');root.append(page);}
        const blank=index<offset;
        const slot=el('div','cp-slot'+(blank?' cp-slot-blank':''));
        if(!blank)slot.append(parcelLabel(shipments[index-offset],urls[index-offset]));
        else {slot.setAttribute('role','group');slot.setAttribute('aria-label','Emplacement déjà utilisé, laissé vide');}
        page.append(slot);
      }
    }else shipments.forEach((p,i)=>{if(format==='thermal')root.append(append(sheet('thermal'),parcelLabel(p,urls[i])));else root.append(...slip(p,p.sender||from,urls[i]));});
  }
  return root;
}
