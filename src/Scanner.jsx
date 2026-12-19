import {useTeamText} from './TeamLanguage';
import React,{useEffect,useRef,useState} from 'react';
import {Camera,ImagePlus,Keyboard,Square} from 'lucide-react';
import {decodeParcelQR,imageSize,MAX_IMAGE_BYTES} from './qrReader.js';
import './Scanner.css';

export function Scanner({onRead,connected=false,cameraOnly=false}){
 const tx=useTeamText();
 const video=useRef(null),stream=useRef(null),timer=useRef(null),expiry=useRef(null),alive=useRef(true),generation=useRef(0),accepted=useRef(false),fileInput=useRef(null);
 const [active,setActive]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[reference,setReference]=useState('');
 const native=typeof window!=='undefined'&&!!window.ColisPretNative;
 const cameraSupported=!native&&typeof navigator!=='undefined'&&!!navigator.mediaDevices?.getUserMedia;
 function stop(){generation.current++;clearTimeout(timer.current);clearTimeout(expiry.current);stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;if(video.current)video.current.srcObject=null;if(alive.current)setActive(false);}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop();};},[]);
 function finish(value,scannedId=''){if(!alive.current||accepted.current)return;accepted.current=true;stop();setMessage(connected?'Code lu. Vérification du colis partagé…':'Code lu. Recherche du colis dans cet appareil…');onRead(value,scannedId);}
 function pixels(source,max){const size=imageSize(source.videoWidth||source.width,source.videoHeight||source.height,max);const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)throw Error('La lecture des images est indisponible sur cet appareil.');context.drawImage(source,0,0,size.width,size.height);return context.getImageData(0,0,size.width,size.height);}
 async function startCamera(){
  stop();accepted.current=false;const request=generation.current;setBusy(true);setMessage('Autorisez la caméra pour lire le QR du colis.');
  try{
   const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
   if(!alive.current||request!==generation.current){media.getTracks().forEach(track=>track.stop());return;}
   stream.current=media;video.current.srcObject=media;await video.current.play();
   if(!alive.current||request!==generation.current)return;
   setActive(true);setMessage('Placez le QR ColisPrêt dans le cadre.');
   const scan=()=>{if(!alive.current||request!==generation.current)return;try{if(video.current?.readyState>=2){const result=decodeParcelQR(pixels(video.current,960));if(result.id){finish(result.id,result.id);return;}if(result.status==='foreign')setMessage('Ce QR ne correspond pas à un colis ColisPrêt.');}}catch{setMessage(cameraOnly?'Lecture difficile. Éclairez le QR de l’étiquette.':'Lecture difficile. Éclairez le QR ou importez une photo.');}timer.current=setTimeout(scan,150);};scan();
   if(request!==generation.current)return;
   expiry.current=setTimeout(()=>{stop();setMessage(cameraOnly?'Caméra arrêtée après 90 secondes. Réessayez.':'Caméra arrêtée après 90 secondes. Vous pouvez réessayer ou importer une photo.');},90_000);
  }catch(error){if(alive.current&&request===generation.current){stop();setMessage(cameraOnly?'Impossible d’utiliser la caméra. Vérifiez l’autorisation puis réessayez.':error?.name==='NotAllowedError'?'Accès caméra refusé. Autorisez-le dans votre navigateur ou importez une photo.':error?.name==='NotFoundError'?(connected?'Aucune caméra disponible. Importez une photo du QR.':'Aucune caméra disponible. Importez une photo ou saisissez la référence.'):(connected?'Impossible de démarrer la caméra. Importez une photo du QR.':'Impossible de démarrer la caméra. Importez une photo ou saisissez la référence.'));}}
  finally{if(alive.current)setBusy(false);}
 }
 async function readPhoto(event){
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  stop();accepted.current=false;const request=generation.current;setBusy(true);setMessage('Lecture de la photo sur cet appareil…');let bitmap;
  try{
   if(file.size>MAX_IMAGE_BYTES)throw Error('Photo trop lourde : choisissez une image de moins de 12 Mo.');
   if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error('Choisissez une photo JPEG, PNG ou WebP.');
   bitmap=await createImageBitmap(file);if(!alive.current||request!==generation.current)return;
   const result=decodeParcelQR(pixels(bitmap,1600));
   if(result.id)finish(result.id,result.id);else setMessage(result.status==='foreign'?'Ce QR ne correspond pas à un colis ColisPrêt.':'Aucun QR ColisPrêt lisible. Recadrez la photo autour du code, sans couper ses bords.');
  }catch(error){if(alive.current&&request===generation.current)setMessage(error?.message?.startsWith('Photo ')||error?.message?.startsWith('Choisissez ')||error?.message?.startsWith('Cette image ')?error.message:(connected?'Impossible de lire cette image. Essayez une autre photo du QR.':'Impossible de lire cette image. Essayez une photo JPEG ou saisissez la référence.'));}
  finally{bitmap?.close();if(alive.current)setBusy(false);}
 }
 function submit(event){event.preventDefault();const value=reference.trim();if(!value){setMessage('Saisissez la référence inscrite sur le colis.');return;}accepted.current=false;finish(value);}
 return <div className="cp-scan">
  <p className="cp-scan-intro">{connected?tx(cameraOnly?"Scannez l’étiquette avec la caméra. Le scan seul ne valide pas le transfert.":"Utilisez la caméra ou une photo du QR de l’étiquette. Aucun statut ne change sans confirmation."):tx("Retrouvez un colis enregistré sur cet appareil.")}{' '+tx("La caméra et les photos sont traitées localement.")}</p>
  <div className={'cp-scan-view'+(active?' cp-scan-view-active':'')}>
   <video ref={video} muted playsInline aria-label={tx("Aperçu de la caméra")} hidden={!active}/>
   {!active&&<div className="cp-scan-placeholder"><Camera size={30} aria-hidden="true"/><strong>{tx("Le QR de votre colis")}</strong><span>{tx("Placez le code bien à plat et dans la lumière.")}</span></div>}
   {active&&<span className="cp-scan-frame" aria-hidden="true"/>}
  </div>
  <div className="cp-scan-actions">
   {active?<button type="button" className="btn secondary" onClick={()=>{stop();setMessage('Caméra arrêtée.');}}><Square size={18} aria-hidden="true"/>{tx("Arrêter la caméra")}</button>:cameraSupported&&<button type="button" className="btn primary" onClick={startCamera} disabled={busy}><Camera size={18} aria-hidden="true"/>{tx("Activer la caméra")}</button>}
   {!cameraOnly&&<>
    <button type="button" className={'btn '+(cameraSupported?'secondary':'primary')} onClick={()=>fileInput.current?.click()} disabled={busy}><ImagePlus size={18} aria-hidden="true"/>{tx("Importer une photo")}</button>
    <input ref={fileInput} className="cp-scan-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={readPhoto} tabIndex={-1} aria-label={tx("Photo du QR du colis")}/>
   </>}
  </div>
  {!cameraSupported&&<p className="cp-scan-help">{cameraOnly?tx("Ce transfert exige une caméra. Ouvrez ColisPrêt dans un navigateur avec accès à la caméra."):connected?tx("Importez une photo du QR."):tx("Importez une photo du QR ou utilisez la référence du colis.")}</p>}
  {!cameraOnly&&<p className="cp-scan-help">{tx("JPEG, PNG ou WebP · 12 Mo maximum. Seuls les QR ColisPrêt sont acceptés.")}</p>}
  <p className="cp-scan-status" role="status" aria-live="polite">{tx(message)}</p>
  {!connected&&!cameraOnly&&<form className="cp-scan-manual" onSubmit={submit}>
   <label htmlFor="cp-scan-reference"><Keyboard size={18} aria-hidden="true"/>{tx("Ou saisir une référence")}</label>
   <div><input id="cp-scan-reference" value={reference} onChange={e=>setReference(e.target.value)} maxLength={100} placeholder={tx("Référence du colis")} autoComplete="off" spellCheck={false}/><button type="submit" className="btn secondary" disabled={!reference.trim()||busy}>{tx("Retrouver")}</button></div>
  </form>}
 </div>;
}
