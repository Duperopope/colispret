import './print.css';
import {qrDataUrl} from './qr.js';
const limits={name:64,company:64,address:64,address2:64,postalCode:16,city:40,region:40,country:40,phone:32,email:100,ref:64,order:64,carrier:40,tracking:64,sku:40};
function text(value,key,max=limits[key]){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw new TypeError(`Champ ${key} invalide : ${max} caractères maximum, sur une seule ligne.`);
  return value;
}
function address(value={}){const result={};for(const key of ['name','company','address','address2','postalCode','city','region','country','phone','email'])result[key]=text(value[key],key);return result;}
function parcel(value){
  if(!value||typeof value!=='object')throw new TypeError('Colis invalide.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id))throw new TypeError('Identifiant de colis invalide.');
  const result={id:value.id,recipient:address(value.recipient)};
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
function logo(){const image=el('img','cp-logo');image.src='/colispret/logo.svg';image.alt='ColisPrêt';return image;}
function header(title,sub){return append(el('header','cp-heading'),logo(),append(el('div'),el('h1',null,title),el('p',null,sub)));}
function addressLines(person){return [person.name,person.company,person.address,person.address2,[person.postalCode,person.city].filter(Boolean).join(' '),person.region,person.country,person.phone].filter(Boolean);}
function lineEstimate(person,columns){return addressLines(person).reduce((sum,line)=>sum+Math.ceil(line.length/columns),0);}
function addressBlock(person,title,compact=false){
  const block=el('section','cp-address'+(compact?' cp-address-small':'')+(lineEstimate(person,35)<=7?' cp-address-readable':''));block.append(el('h2',null,title));
  for(const line of [person.name,person.company,person.address,person.address2,[person.postalCode,person.city].filter(Boolean).join(' '),person.region,person.country])if(line)block.append(el('div',null,line));
  if(person.phone)block.append(el('div','cp-phone',person.phone));
  if(!Object.values(person).some(Boolean))block.append(el('div',null,'Non renseigné'));
  return block;
}
function field(label,value){return append(el('div','cp-field'),el('span',null,label),el('strong',null,value||'—'));}
function fields(p){return append(el('div','cp-fields'),field('Référence',p.ref),field('Commande',p.order),field('Date',p.date),field('Poids',p.weight==null?'Non renseigné':p.weight.toLocaleString('fr-FR')+' kg'));}
function qr(url){const image=el('img','cp-qr');image.src=url;image.alt='QR d’identification locale du colis';return image;}
function footer(page){return el('footer','cp-footer',`Document interne · Ne constitue pas un affranchissement${page?' · '+page:''}`);}
function sheet(format){const page=el('section','cp-sheet cp-'+format);page.setAttribute('aria-label',format==='thermal'?'Étiquette 100 × 150 mm':'Page A4');return page;}
function label(p,sender,url){
  const roomy=lineEstimate(p.recipient,18)*22+Math.max(1,lineEstimate(sender,32))*12<=170 && [p.ref,p.order,p.carrier,p.tracking].every(value=>value.length<=32);
  const label=el('article','cp-label'+(roomy?' cp-label-roomy':''));
  label.append(header('COLIS',p.date),addressBlock(sender,'Expéditeur',true),addressBlock(p.recipient,'Destinataire'),fields(p));
  const bottom=el('div','cp-label-bottom');
  bottom.append(qr(url),append(el('div','cp-carrier'),field('Transporteur',p.carrier),field('Suivi',p.tracking),el('p','cp-id',p.id)));
  label.append(bottom,footer());return label;
}
function table(headers,rows,widths){
  const table=el('table','cp-table');
  if(widths){const cols=el('colgroup');for(const width of widths){const col=el('col');col.style.width=width;cols.append(col);}table.append(cols);}
  const head=el('thead'),hr=el('tr');for(const title of headers){const th=el('th',null,title);th.scope='col';hr.append(th);}head.append(hr);table.append(head);
  const body=el('tbody');for(const row of rows){const tr=el('tr');for(const value of row)tr.append(el('td',null,value));body.append(tr);}table.append(body);return table;
}
function slip(p,sender,url){
  const pages=[],count=Math.max(1,Math.ceil(p.items.length/10));
  for(let i=0;i<count;i++){
    const page=sheet('slip');page.append(header('Bon de livraison',`Colis ${p.id}`),fields(p));
    page.append(append(el('div','cp-addresses'),addressBlock(sender,'Expéditeur'),addressBlock(p.recipient,'Destinataire')));
    page.append(table(['Référence article','Désignation','Quantité'],p.items.slice(i*10,(i+1)*10).map(item=>[item.sku,item.name,item.quantity]),['24%','62%','14%']));
    if(!p.items.length)page.append(el('p','cp-empty','Aucun contenu renseigné.'));
    page.append(el('p','cp-total',`${p.items.length} ligne(s) · ${p.items.reduce((n,item)=>n+item.quantity,0).toLocaleString('fr-FR')} unité(s) au total`));
    page.append(append(el('div','cp-slip-bottom'),qr(url),append(el('div','cp-signatures'),el('section',null,'Remis par · Nom, date et signature'),el('section',null,'Reçu par · Nom, date et signature'))));
    page.append(footer(`Page ${i+1}/${count}`));pages.push(page);
  }
  return pages;
}
/** Creates detached printable pages. The caller owns preview, insertion and print(). */
export async function preparePrint({parcels,sender,format,offset=0}){
  if(!['a4','thermal','slip','manifest'].includes(format))throw new TypeError('Format d’impression inconnu.');
  if(!Number.isInteger(offset)||offset<0||offset>3)throw new TypeError('Le décalage A4 doit être compris entre 0 et 3.');
  if(!Array.isArray(parcels)||!parcels.length||parcels.length>500)throw new TypeError('Sélectionnez de 1 à 500 colis.');
  const shipments=parcels.map(parcel),from=address(sender);
  const root=el('div','cp-print-root');root.dataset.format=format;
  if(format==='manifest'){
    const count=Math.ceil(shipments.length/6);
    for(let i=0;i<count;i++){
      const page=sheet('manifest');page.append(header('Liste de remise',`${shipments.length} colis sélectionné(s)`),addressBlock(from,'Expéditeur',true));
      page.append(table(['Référence / commande','Destinataire','Transporteur / suivi','Poids'],shipments.slice(i*6,(i+1)*6).map(p=>[[p.ref,p.order].filter(Boolean).join(' / ')||p.id,[p.recipient.name,p.recipient.company,p.recipient.postalCode,p.recipient.city].filter(Boolean).join(' · '),[p.carrier,p.tracking].filter(Boolean).join(' / '),p.weight==null?'—':p.weight.toLocaleString('fr-FR')+' kg']),['26%','34%','29%','11%']));
      page.append(el('div','cp-manifest-sign','Remis le : ____________________    Remis par / reçu par : ____________________'),footer(`Page ${i+1}/${count}`));root.append(page);
    }
  }else{
    const urls=await Promise.all(shipments.map(p=>qrDataUrl('CP1:'+p.id)));
    if(format==='a4'){
      let page;
      for(let index=0;index<offset+shipments.length;index++){
        if(index%4===0){page=sheet('a4');root.append(page);}
        const blank=index<offset;
        const slot=el('div','cp-slot'+(blank?' cp-slot-blank':''));
        if(!blank)slot.append(label(shipments[index-offset],from,urls[index-offset]));
        else {slot.setAttribute('role','group');slot.setAttribute('aria-label','Emplacement déjà utilisé, laissé vide');}
        page.append(slot);
      }
    }else shipments.forEach((p,i)=>{if(format==='thermal')root.append(append(sheet('thermal'),label(p,from,urls[i])));else root.append(...slip(p,from,urls[i]));});
  }
  return root;
}
