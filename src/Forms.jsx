import {useEffect,useRef,useState} from 'react';
import {Check,Copy,Edit3,PackagePlus,Plus,Printer,Trash2,UserRoundPlus} from 'lucide-react';
import {limits,blankAddress,newId,validateAddress} from './model';
import {day,today,person,addressOf,locationOf,Dialog,Field,Address,AddressText} from './common';
import {qrDataUrl} from './qr';
import {Workflow} from './Workflow';
import {LabelOptions} from './LabelOptions';

function newClient(address){
 const now=new Date().toISOString();
 return {...validateAddress(address),id:newId(),createdAt:now,updatedAt:now};
}
function replace(list,item){return list.some(x=>x.id===item.id)?list.map(x=>x.id===item.id?item:x):[item,...list]}
function Editor({title,close,submit,children,button='Enregistrer'}){
 const [err,error]=useState(''),[busy,wait]=useState(false),dirty=useRef(false);
 async function send(e){
  e.preventDefault();if(busy)return;
  wait(true);error('');
  try{await submit()}catch(x){error(x.message)}finally{wait(false)}
 }
 return <Dialog wide title={title} dirty={dirty} close={()=>{if(!busy)close()}}>
  <form autoComplete="off" onSubmit={send} onChange={()=>dirty.current=true}>
   <div className="body flow">{children}</div>
   <div className="formfoot">{err&&<p role="alert">{err}</p>}<button disabled={busy} className="btn primary"><Check/>{button}</button></div>
  </form>
 </Dialog>
}
export function ContactEditor({state,save,open,close,notify,client,sender,initial,link}){
 const [a,set]=useState(()=>sender?state.sender:client?addressOf(client):initial||blankAddress());
 async function submit(){
  if(sender){await save({...state,sender:validateAddress(a)});close();notify('Adresse du client expéditeur enregistrée.');return}
  const item=client?{...client,...validateAddress(a),updatedAt:new Date().toISOString()}:newClient(a);
  await save({...state,clients:replace(state.clients,item),parcels:link?replace(state.parcels,{...link,clientId:item.id}):state.parcels});
  open({type:'contact',id:item.id});
 }
 return <Editor title={sender?'Adresse du client expéditeur par défaut':client?'Modifier le destinataire':'Nouveau destinataire'} submit={submit} close={close}>
  <p className="hint">Les champs marqués d’un astérisque sont obligatoires. Indiquez un nom ou une entreprise.</p>
  <Address value={a} set={set}/>
  {sender&&person(state.sender)&&<button type="button" className="btn danger" onClick={()=>open({type:'confirm',message:'Retirer l’adresse du client expéditeur par défaut ?',action:async()=>{await save({...state,sender:blankAddress()});close()}})}>Retirer l’expéditeur</button>}
 </Editor>
}
export function ParcelEditor({state,save,open,close,parcel,duplicate,client}){
 const edit=parcel&&!duplicate;
 const [p,set]=useState(()=>({
  order:'',carrier:'',items:[],notes:'',weight:'',clientId:client?.id||'',recipient:client?addressOf(client):blankAddress(),
  ...parcel,...(!edit?{date:today(),tracking:'',status:'draft',events:[]}:{ }),...(duplicate?{order:'',notes:''}:{})
 }));
 const [keep,remember]=useState(!parcel&&!client);
 const [cityColors,setCityColors]=useState(()=>state.cityColors||{});
 const [sender,setSender]=useState(()=>parcel?.sender||null);
 const patch=diff=>set(x=>({...x,...diff}));
 const field=(k,label,props={})=><Field k={k} label={label} value={p[k]} set={v=>patch({[k]:v})} {...props}/>;
 function choose(id){
  const c=state.clients.find(x=>x.id===id);
  patch({clientId:id,recipient:c?addressOf(c):blankAddress()});remember(!id);
 }
 function item(i,part){patch({items:p.items.map((row,j)=>j===i?{...row,...part}:row)})}
 async function submit(){
  const recipient=validateAddress(p.recipient);
  let clients=state.clients,clientId=p.clientId,seq=state.sequence;
  if(keep&&!clientId){
   const existing=clients.find(c=>Object.keys(recipient).every(k=>c[k]===recipient[k]));
   const entry=existing||newClient(recipient);
   if(!existing)clients=[entry,...clients];clientId=entry.id;
  }
  if(p.items.some(x=>!x.name.trim()))throw Error('Indiquez un nom pour chaque article.');
  const saved={...p,weight:p.weight?Number(p.weight):null,items:p.items.map(x=>({...x,quantity:Number(x.quantity)})),clientId,recipient};
  if(sender)saved.sender=validateAddress(sender);else delete saved.sender;
  if(!edit){
   const refs=new Set(state.parcels.map(x=>x.ref));
   do{saved.ref='CP-'+String(seq++).padStart(6,'0')}while(refs.has(saved.ref));
   saved.id=newId();saved.createdAt=new Date().toISOString();
  }
  await save({...state,sequence:seq,clients,cityColors,parcels:replace(state.parcels,saved)});
  open({type:'parcel',id:saved.id});
 }
 return <Editor title={edit?'Modifier '+p.ref:duplicate?'Dupliquer le colis':'Nouveau colis'} button={edit?'Enregistrer':'Créer le colis'} submit={submit} close={close}>
  <h3>Client destinataire</h3>
  {!!state.clients.length&&<label className="field"><span>Choisir dans le carnet</span><select value={p.clientId} onChange={e=>choose(e.target.value)}>
   <option value="">Saisir une adresse</option>{state.clients.map(c=><option key={c.id} value={c.id}>{person(c)} · {c.address}, {locationOf(c)}</option>)}
  </select></label>}
  <p className="hint">* Champs obligatoires. Indiquez un nom ou une entreprise.</p>
  <Address value={p.recipient} set={recipient=>patch({recipient})}/>
  {p.clientId?<p className="hint">Toute modification de cette adresse s’applique uniquement à ce colis.</p>:<label className="check"><input type="checkbox" checked={keep} onChange={e=>remember(e.target.checked)}/>Enregistrer dans le carnet</label>}
  <h3 className="section">Client expéditeur</h3>
  <p className="hint">Indiquez les coordonnées de la personne qui confie le colis à TATA GOLDEN.</p>
  <div className="row">
   {!sender&&<button type="button" className="btn secondary" onClick={()=>setSender(blankAddress())}>Renseigner l’expéditeur</button>}
   {person(state.sender)&&<button type="button" className="btn secondary" onClick={()=>setSender(addressOf(state.sender))}>Copier l’expéditeur des réglages</button>}
   {sender&&<button type="button" className="btn secondary" onClick={()=>setSender(null)}>Retirer l’expéditeur</button>}
  </div>
  {sender&&<Address value={sender} set={setSender}/>}
  <h3 className="section">Expédition</h3>
  <div className="grid">
   {field('date','Date d’envoi',{type:'date',required:true})}
   {field('order','N° de commande')}{field('weight','Poids (kg)',{type:'number',inputMode:'decimal',min:'0.001',max:'100000',step:'0.001'})}
   {field('carrier','Transporteur')}{field('tracking','N° de suivi')}
  </div>
  <LabelOptions city={p.recipient.city} colors={cityColors} setColors={setCityColors} handling={p.handling||[]} setHandling={handling=>patch({handling})}/>
  <h3 className="section">Articles du bon de livraison</h3>
  {p.items.map((x,i)=><div className="goods" key={i}>
    <Field k="itemName" label="Article" required value={x.name} set={name=>item(i,{name})}/>
    <Field k="sku" label="Réf. produit" value={x.sku} set={sku=>item(i,{sku})}/>
    <Field k="quantity" label="Quantité" type="number" min="1" max="999999" required value={x.quantity} set={quantity=>item(i,{quantity})}/>
    <button type="button" className="icon" aria-label={'Supprimer l’article '+(i+1)} onClick={()=>patch({items:p.items.filter((_,j)=>i!==j)})}><Trash2/></button>
  </div>)}
  {p.items.length<100&&<button type="button" className="btn secondary" onClick={()=>patch({items:[...p.items,{name:'',sku:'',quantity:1}]})}><Plus/>Ajouter un article</button>}
  <label className="field"><span>Notes privées · non imprimées</span><textarea rows="3" maxLength={limits.notes} value={p.notes} onChange={e=>patch({notes:e.target.value})}/></label>
 </Editor>
}
export function Detail({client,parcel:p,open,close,state,save,preview,scannedId}){
 const [qr,show]=useState(''),[err,error]=useState('');
 const tracked=Boolean(p?.events?.length);
 const addr=client||p.recipient;
 useEffect(()=>{if(p)qrDataUrl('CP1:'+p.id).then(show).catch(e=>error(e.message))},[p?.id]);
 function remove(){
  open({type:'confirm',message:client?'Supprimer cette fiche du carnet ? Les adresses déjà inscrites sur les colis seront conservées.':'Supprimer définitivement le colis '+p.ref+' et ses articles ? Son QR ne permettra plus de le retrouver.',action:async()=>{
   await save(client?{...state,clients:state.clients.filter(c=>c.id!==client.id),parcels:state.parcels.map(x=>x.clientId===client.id?{...x,clientId:''}:x)}:{...state,parcels:state.parcels.filter(x=>x.id!==p.id)});close();
  }})
 }
 return <Dialog title={client?'Fiche destinataire':p.ref} close={close}>
  <div className="body flow">
   <div className="recipient"><AddressText a={addr}/>{qr&&<img src={qr} alt={'QR du colis '+p.ref} width="120" height="120"/>}</div>
   {p&&<>
    <div className="facts">{[day(p.date),p.weight&&p.weight.toLocaleString('fr-FR')+' kg',p.order&&'Commande '+p.order,p.carrier,p.tracking&&'Suivi '+p.tracking].filter(Boolean).map((v,i)=><span key={i}>{v}</span>)}</div>
    <Workflow parcel={p} state={state} save={save} scannedId={scannedId} open={open}/>
    {!!p.items.length&&<ul>{p.items.map((x,i)=><li key={i}>{x.quantity} × {x.name}{x.sku?' · '+x.sku:''}</li>)}</ul>}
    {p.notes&&<p className="notes">{p.notes}</p>}
    <p className="hint">Le QR contient seulement l’identifiant du colis. Scannez-le dans l’espace TATA GOLDEN sur cet appareil ou après restauration de vos données.</p>
   </>}
   {err&&<p role="alert">{err}</p>}
   {client?<button className="btn primary" onClick={()=>open({type:'new',client})}><PackagePlus/>Créer un colis</button>:<div className="row"><button className="btn primary" onClick={()=>preview([p])}><Printer/>Imprimer l’étiquette</button><button className="btn secondary" onClick={()=>preview([p],false,'receipt')}><Printer/>Bon de dépôt · CG en projet</button></div>}
   <div className="row">
    {!tracked&&<button className="btn secondary" onClick={()=>open(client?{type:'editClient',client}:{type:'edit',parcel:p})}><Edit3/>Modifier</button>}
    {tracked&&<button className="btn secondary" onClick={()=>open({type:'handoffExport',id:p.id})}>Exporter le colis</button>}
    {p&&<button className="btn secondary" onClick={()=>open({type:'duplicate',parcel:p})}><Copy/>Dupliquer</button>}
    {p&&!p.clientId&&<button className="btn secondary" onClick={()=>open({type:'newClient',initial:p.recipient,link:p})}><UserRoundPlus/>Ajouter au carnet</button>}
    {!tracked&&<button className="btn danger" onClick={remove}><Trash2/>Supprimer</button>}
   </div>
  </div>
 </Dialog>
}
