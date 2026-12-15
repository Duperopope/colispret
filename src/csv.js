import {validateAddress,newId,blankAddress} from './model.js';

const columns = [
 ['name','Nom'],['company','Entreprise'],['address','Adresse'],['address2','Complément'],
 ['postalCode','Code postal'],['city','Ville'],['region','Région'],['country','Pays'],
 ['phone','Téléphone'],['email','E-mail'],
];
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases = {
 name:['name','nom','nomcomplet','fullname','destinataire','recipient'],
 company:['company','entreprise','societe','organisation','organization'],
 address:['address','adresse','address1','adresse1','addressline1','street','rue'],
 address2:['address2','adresse2','complement','complementadresse','addressline2'],
 postalCode:['postalcode','codepostal','cp','zip','zipcode','postcode'],
 city:['city','ville','localite','town'],region:['region','state','province'],
 country:['country','pays','countrycode','codepays'],phone:['phone','telephone','tel','mobile'],
 email:['email','courriel','mail'],
};
const headerKeys = new Map(Object.entries(aliases).flatMap(([key,names]) => names.map(name => [name,key])));
// Quote every cell. Quoting alone does not stop spreadsheet formula evaluation.
function cell(value) {
 let text=String(value ?? '');
 if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
function csv(rows) { return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n'; }
export function exportClients(clients) {
 return csv([columns.map(([,label])=>label),...clients.map(client=>columns.map(([key])=>client[key]??''))]);
}
export function exportParcels(parcels) {
 const headers=['Identifiant','Référence','Commande','Créé le','Date','Statut','Transporteur','Suivi','Poids (kg)',...columns.map(([,label])=>label),'Articles (JSON)','Notes'];
 return csv([headers,...parcels.map(p=>[p.id,p.ref,p.order,p.createdAt,p.date,p.status,p.carrier,p.tracking,p.weight??'',...columns.map(([key])=>p.recipient?.[key]??''),JSON.stringify((p.items||[]).map(i=>({name:i.name??'',sku:i.sku??'',quantity:i.quantity}))),p.notes])]);
}
function delimiter(text) {
 const counts={';':0,',':0,'\t':0};let quoted=false;
 for(let i=0;i<text.length;i++) {
  const c=text[i];
  if(c==='"') { if(quoted && text[i+1]==='"')i++;else quoted=!quoted; }
  else if(!quoted && (c==='\n'||c==='\r'))break;
  else if(!quoted && c in counts)counts[c]++;
 }
 return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
}
function parse(text) {
 const sep=delimiter(text),rows=[];let row=[],value='',quoted=false,closed=false;
 const finishCell=()=>{row.push(value);value='';closed=false;};
 const finishRow=()=>{finishCell();rows.push(row);row=[];if(rows.length>10001)throw new Error('Le fichier dépasse 10 000 clients.');};
 for(let i=0;i<text.length;i++) {
  const c=text[i];
  if(quoted) {
   if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}
   else value+=c;
  } else if(c===sep)finishCell();
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;finishRow();}
  else if(c==='"'){if(value || closed)throw new Error('Guillemet inattendu dans le CSV.');quoted=true;}
  else if(closed){if(c!==' ' && c!=='\t')throw new Error('Texte inattendu après un champ entre guillemets.');}
  else value+=c;
 }
 if(quoted)throw new Error('Un champ entre guillemets n’est pas fermé.');
 if(value || row.length || closed)finishRow();
 return rows;
}
function unprotect(value) { return /^'[\s\u0000-\u001f]*[=+@-]/.test(value)||/^'[\t\r\n]/.test(value) ? value.slice(1) : value; }
const signature = address => JSON.stringify(columns.map(([key])=>String(address[key]??'').trim()));
export function importClients(text, existingClients=[]) {
 const result={clients:[],duplicates:0,errors:[]};
 if(typeof text!=='string'){result.errors.push('Le fichier CSV doit être du texte UTF-8.');return result;}
 if(text.length>5*1024*1024){result.errors.push('Le fichier dépasse 5 Mo.');return result;}
 if(text.includes('\uFFFD')||text.includes('\0')){result.errors.push('Encodage invalide. Enregistrez le fichier en UTF-8.');return result;}
 let rows;
 try {rows=parse(text.replace(/^\uFEFF/,'').replace(/^(?:[\r\n])+/,''));}
 catch(error){result.errors.push(error.message);return result;}
 if(!rows.length){result.errors.push('Le fichier ne contient pas d’en-têtes.');return result;}
 const headers=rows.shift().map(header=>headerKeys.get(normalize(header)));
 const present=headers.filter(Boolean);
 if(new Set(present).size!==present.length){result.errors.push('Plusieurs colonnes correspondent au même champ d’adresse.');return result;}
 if(!(present.includes('name') || present.includes('company')) || !['address','city'].every(key=>present.includes(key))){result.errors.push('Les colonnes Nom ou Entreprise, Adresse et Ville sont nécessaires.');return result;}
 const seen=new Set(existingClients.map(signature));
 rows.forEach((row,index)=>{
  if(row.every(value=>!value.trim()))return;
  try {
   if(row.length!==headers.length)throw new Error('Le nombre de champs ne correspond pas aux en-têtes.');
   const address=typeof blankAddress==='function' ? blankAddress() : {...blankAddress};
   headers.forEach((key,i)=>{if(key)address[key]=unprotect(row[i]).replace(/\r\n|[\r\n\t]/g,' ');});
   const clean=validateAddress(address),key=signature(clean);
   if(seen.has(key)){result.duplicates++;return;}
   const now=new Date().toISOString();
   result.clients.push({...clean,id:newId(),createdAt:now,updatedAt:now});seen.add(key);
  }catch(error){result.errors.push('Enregistrement '+(index+2)+' · '+error.message);}
 });
 return result;
}
