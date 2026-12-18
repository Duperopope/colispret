import {useTeamText} from './TeamLanguage';
import {useEffect,useRef,useState} from 'react'
import {download} from './common'
import {archiveLimit,sealProof,readProof} from './proof.js'
import {demoShipmentId,fictionalProofMedia} from './identity-fixture.js'
import './DeliveryProof.css'

// Re-encode pixels, omitting the original file name, GPS coordinates and other metadata.
async function photoOf(file){
 if(!file||!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>12*1024*1024)
  throw Error('Choisissez une photo JPEG, PNG ou WebP de 12 Mo maximum.')
 const image=await createImageBitmap(file)
 try{
  if(image.width<64||image.height<64)throw Error('Photo trop petite.')
  const canvas=document.createElement('canvas'),scale=Math.min(1,1440/Math.max(image.width,image.height))
  canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale)
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/jpeg',.82)
 }finally{image.close()}
}

export function DeliveryProof({shipmentId,onChange,mode}){
 if(mode==='identity-demo')return <IdentityProofDemo/>
 return <ParcelDeliveryProof key={shipmentId} shipmentId={shipmentId} onChange={onChange}/>
}

export function IdentityProofDemo(){
 const tx=useTeamText();
 const [media,setMedia]=useState(null),[receipt,setReceipt]=useState(null)
 const [password,setPassword]=useState(''),[again,repeat]=useState('')
 const [checked,check]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const active=useRef(true)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 async function save(){
  if(again!==password){setError('Les mots de passe diffèrent.');return}
  setBusy(true);setError('')
  try{
   const {archive,proof}=await sealProof({shipmentId:demoShipmentId,identityChecked:checked,...media},password)
   if(!active.current)return
   await download('remise-DEMO-CARTE-FICTIVE.json',archive)
   if(active.current){setReceipt(proof);setPassword('');repeat('');setMedia(null);check(false)}
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <section className="cp-proof cp-proof-demo" aria-label={tx("Essai avec une carte fictive")}>
  <h3>{tx("Au dépôt : essai avec une carte fictive")}</h3>
  <p>{tx("Ne photographiez ni n’importez de vraie pièce d’identité. Cette démo génère la carte et la signature factices. Elle ne modifie aucun colis.")}</p>
  {receipt?<><ProofReader key={receipt.archiveSha256} proof={receipt} demo/>
   <button type="button" className="btn secondary" onClick={()=>setReceipt(null)}>{tx("Recommencer l’essai")}</button></>:
   <fieldset className="cp-proof" disabled={busy}>
    {!media?<button type="button" className="btn secondary" onClick={()=>{try{setMedia(fictionalProofMedia())}catch{setError('Impossible de générer la carte fictive.')}}}>{tx("Générer la carte et la signature factices")}</button>:<>
     <img src={media.photo} alt="Spécimen de carte fictive : Démo Exemple, référence TEST-0000"/>
     <img src={media.signature} alt="Tracé de démonstration généré"/>
     <label className="check"><input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/>{tx("J’ai vérifié la carte fictive.")}</label>
     <label>{tx("Mot de passe de l’essai (12 caractères minimum)")}<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <label>{tx("Confirmer le mot de passe de l’essai")}<input type="password" autoComplete="new-password" value={again} onChange={e=>repeat(e.target.value)}/></label>
     <button type="button" className="btn secondary" disabled={!checked||!password||!again||busy} onClick={save}>{tx("Enregistrer la preuve fictive chiffrée")}</button>
    </>}
    {error&&<p role="alert">{tx(error)}</p>}
   </fieldset>}
 </section>
}

function ParcelDeliveryProof({shipmentId,onChange}){
 const tx=useTeamText();
 const pad=useRef(null),stroke=useRef(null),active=useRef(true)
 const [checked,check]=useState(false),[photo,setPhoto]=useState(''),[signed,sign]=useState(false)
 const [password,setPassword]=useState(''),[again,repeat]=useState('')
 const [receipt,setReceipt]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 function draw(e){
  if(busy)return
  const canvas=e.currentTarget,rect=canvas.getBoundingClientRect(),ctx=canvas.getContext('2d')
  const x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height
  if(e.type==='pointerdown'){
   if(!e.isPrimary||e.button!==0)return
   canvas.setPointerCapture(e.pointerId)
   stroke.current={x,y,id:e.pointerId,length:0}
  }else if(stroke.current?.id===e.pointerId){
   const p=stroke.current
   ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(x,y);ctx.lineWidth=4;ctx.lineCap='round';ctx.stroke()
   p.length+=Math.hypot(x-p.x,y-p.y);p.x=x;p.y=y
   if(p.length>=24)sign(true)
  }
 }
 async function pick(event){
  const file=event.target.files?.[0];event.target.value=''
  if(!file)return
  setPhoto('');setError('');setBusy(true)
  try{setPhoto(await photoOf(file))}catch(e){setError(e.message||'Photo illisible.')}finally{setBusy(false)}
 }
 async function save(){
  if(again!==password){setError('Les mots de passe diffèrent.');return}
  setBusy(true);setError('')
  try{
   const {archive,proof}=await sealProof({shipmentId,identityChecked:checked,photo,signature:pad.current.toDataURL()},password)
   if(!active.current)return
   await download('remise-'+shipmentId+'.json',archive)
   setReceipt(proof);setPassword('');repeat('');setPhoto('');sign(false);check(false)
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 if(receipt)return <div className="cp-proof">
  <label className="check"><input type="checkbox" onChange={e=>onChange(e.target.checked?receipt:null)}/>{tx("J’ai vérifié que la preuve chiffrée est enregistrée.")}</label>
  <button type="button" className="btn secondary" onClick={()=>{onChange(null);setReceipt(null)}}>{tx("Refaire la preuve")}</button>
 </div>
 return <fieldset className="cp-proof" disabled={busy}>
  <legend>{tx("Remise au destinataire")}</legend>
  <label className="check"><input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/>{tx("J’ai vérifié le nom et la photo sur la pièce d’identité présentée.")}</label>
  <label>{tx("Photo du colis à la remise")}<small>{tx("Ne photographiez ni pièce d’identité ni visage. Évitez les coordonnées sur l’étiquette.")}</small>
   <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={pick}/>
  </label>
  {photo&&<img src={photo} alt="Colis photographié"/>}
  <div>{tx("Signature du destinataire")}<small>{tx("Je confirme avoir reçu le colis. Je signe dans le cadre.")}</small>
   <canvas width="720" height="220" ref={pad} aria-label={tx("Signature du destinataire au doigt ou à la souris")}
    onPointerDown={draw} onPointerMove={draw} onLostPointerCapture={()=>{stroke.current=null}}/>
   <button type="button" className="btn secondary" onClick={()=>{pad.current.getContext('2d').clearRect(0,0,720,220);sign(false)}}>{tx("Effacer la signature")}</button>
  </div>
  <small>{tx("Seul le fichier chiffré contient les images. Conservez-le en lieu sûr. Le mot de passe est irrécupérable.")}</small>
  <label>{tx("Mot de passe de la preuve (12 caractères minimum)")}<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
  <label>{tx("Confirmer le mot de passe")}<input type="password" autoComplete="new-password" value={again} onChange={e=>repeat(e.target.value)}/></label>
  {error&&<p role="alert">{tx(error)}</p>}
  <button type="button" className="btn secondary" disabled={!checked||!photo||!signed||!again||!password||busy} onClick={save}>{tx("Enregistrer la preuve chiffrée")}</button>
 </fieldset>
}

export function ProofReader({proof,demo=false}){
 const tx=useTeamText();
 const [media,show]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const input=useRef(null),pass=useRef(null)
 async function unlock(){
  const file=input.current.files?.[0];setError('');setBusy(true)
  try{
   if(!file||file.size>archiveLimit)throw Error('Sélectionnez le fichier de remise chiffré (8 Mo maximum).')
   const password=pass.current.value;pass.current.value=''
   show(await readProof(await file.text(),password,proof))
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 if(!proof)return null
 return <div className="cp-proof">
  <strong>{demo?tx("Essai uniquement · Aucune remise validée"):tx("Identité contrôlée · Remise signée")}</strong>
  {media?<><img src={media.photo} alt={demo?'Carte fictive déchiffrée':'Photo du colis remis'}/><img src={media.signature} alt={demo?'Signature fictive déchiffrée':'Signature de réception'}/>
   <button className="btn secondary" type="button" onClick={()=>show(null)}>{tx("Masquer les images")}</button></>:
   <details><summary>{tx("Consulter la preuve chiffrée")}</summary>
    <label>{tx("Fichier de remise")}<input type="file" ref={input} accept=".json,application/json"/></label>
    <label>{tx("Mot de passe de la preuve")}<input type="password" autoComplete="off" ref={pass}/></label>
    {error&&<p role="alert">{tx(error)}</p>}
    <button className="btn secondary" type="button" disabled={busy} onClick={unlock}>{tx("Afficher la preuve")}</button>
   </details>}
 </div>
}
