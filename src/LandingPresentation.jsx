import {useCallback,useEffect,useRef,useState} from 'react';
import {Pause,Play,Square,Volume2,VolumeX} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';
import signature from './tata-golden-signature.mp3';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const version='?v=raccord-20261218';
const filmVersion='?v=destinations-v1-20261219';
const poster=base+'kangourou-entree.webp'+version;
const mediaFor=language=>{
 const stem=base+'presentation-destinations'+(language==='ary'?'-ary':'');
 return {film:stem+'.mp4'+filmVersion,fallback:stem+'.webm'+filmVersion};
};

function clearMedia(media){
 media.pause();
 for(const child of media.querySelectorAll('source'))child.remove();
 media.load();
}

function PresentationPlayer({t,film,fallback,code,takeArrival}){
 const player=useRef(null),replay=useRef(null),restoreFocus=useRef(false),focusPlayer=useRef(false);
 const attempt=useRef(null), jingle=useRef(null), soundToggle=useRef(null);
 const [phase,setPhase]=useState('poster'),[unavailable,setUnavailable]=useState(false),[muted,setMuted]=useState(false),[paused,setPaused]=useState(false),[progress,setProgress]=useState(0);
 const active=phase==='active',busy=phase==='loading';
 const label=code==='ary'?'فيديو ديال طاطا گولدن بالدارجة':'Vidéo de présentation de Tata Golden en français';
 const sound=code==='ary'?{on:'شعّل الصوت',off:'قطع الصوت',stop:'حبس الفيديو',pause:'وقّف الفيديو شوية',resume:'كمّل الفيديو'}:
  {on:'Activer le son',off:'Couper le son',stop:'Arrêter la vidéo',pause:'Mettre en pause',resume:'Reprendre la vidéo'};

 useEffect(()=>{
  if(active&&focusPlayer.current){
   focusPlayer.current=false;soundToggle.current?.focus({preventScroll:true});
  }else if(!active&&!busy&&restoreFocus.current){
   restoreFocus.current=false;replay.current?.focus({preventScroll:true});
  }
 },[active,busy]);

 const returnToPoster=useCallback((media,withFocus=false,error=false)=>{
  attempt.current=null;
  focusPlayer.current=false;
  restoreFocus.current=withFocus;
  clearMedia(media);
  setProgress(0);setPhase('poster');setUnavailable(error);
 },[]);

 const start=useCallback((media,automatic)=>{
  if(attempt.current)return;
  if(jingle.current){jingle.current.pause();jingle.current.currentTime=0;}
  const request={automatic,silentFallback:false};
  attempt.current=request;
  setUnavailable(false);setPhase('loading');
  // No source in the DOM before this call, even on browsers ignoring preload.
  media.defaultMuted=false;media.muted=false;setMuted(false);
  const last=document.createElement('source'),first=document.createElement('source');
  first.src=film;first.type='video/mp4';
  last.src=fallback;last.type='video/webm';
  last.addEventListener('error',()=>{
   if(attempt.current===request)returnToPoster(media,request.focus,true);
  },{once:true});
  request.focus=!automatic;
  media.append(first,last);
  media.load();
  const failed=error=>{
   if(attempt.current!==request||player.current!==media)return;
   if(automatic&&!request.silentFallback&&error?.name==='NotAllowedError'){
    request.silentFallback=true;
    media.defaultMuted=true;media.muted=true;setMuted(true);
    media.play().catch(failed);
    return;
   }
   returnToPoster(media,request.focus,error?.name!=='NotAllowedError'&&error?.name!=='AbortError');
  };
  media.play().catch(failed);
 },[film,fallback,returnToPoster]);

 useEffect(()=>{
  const media=player.current;
  const jingleMedia=jingle.current;
  const reduce=matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)');
  const bandwidth=navigator.connection;
  const restricted=()=>reduce.matches||bandwidth?.saveData;
  const sync=()=>{
   if(restricted()&&attempt.current?.automatic)returnToPoster(media,media===document.activeElement);
  };
  let ready=true;
  // StrictMode probes effect teardown; don't spend the arrival token on that probe.
  queueMicrotask(()=>{
   if(!ready)return;
   if(takeArrival()&&!attempt.current&&!restricted()&&!document.hidden)start(media,true);
  });
  reduce.addEventListener?.('change',sync);
  bandwidth?.addEventListener?.('change',sync);
  return ()=>{
   ready=false;
   reduce.removeEventListener?.('change',sync);
   bandwidth?.removeEventListener?.('change',sync);
   const started=attempt.current;attempt.current=null;
   if(started)clearMedia(media);
   jingleMedia?.pause();
  };
 },[returnToPoster,start,takeArrival]);

 function stop(event){
  const media=player.current;
  returnToPoster(media,Boolean(event?.currentTarget===document.activeElement||media.parentElement.contains(document.activeElement)));
 }
 function playing(event){
  const media=event.currentTarget;
  if(!attempt.current||media.paused||media.readyState<2)return;
  focusPlayer.current=attempt.current.focus;
  attempt.current.focus=false;
  setPaused(false);setPhase('active');
 }
 function toggleSound(){
  const media=player.current,request=attempt.current;
  if(!request)return;
  request.automatic=false;
  const enable=media.muted;
  media.defaultMuted=false;media.muted=!enable;setMuted(!enable);
  // Start the narration from the beginning once the visitor chooses sound.
  if(enable&&request.silentFallback){
   request.silentFallback=false;media.currentTime=0;
   media.play().catch(()=>{media.muted=true;setMuted(true);});
  }
 }
 function togglePause(){
  const media=player.current;
  if(!media.paused)media.pause();
  else media.play().catch(()=>{});
 }
 function ended(event){
  const media=event.currentTarget;
  if(!attempt.current||!media.ended)return;
  if(!media.muted&&media.volume>0&&!document.hidden&&jingle.current){
   jingle.current.currentTime=0;
   jingle.current.play().catch(()=>{});
  }
  returnToPoster(media,media.parentElement.contains(document.activeElement));
 }
 return <div className={'tg-fondu-player'+(active?' is-playing':'')}>
  <audio ref={jingle} src={signature} preload="none" aria-hidden="true"/>
  <video ref={player} playsInline preload="none" poster={poster} width="1280" height="720"
   lang={code==='ary'?'ary-MA':'fr'} aria-label={label} aria-hidden={!active||undefined} tabIndex={-1}
   onPlaying={playing} onPause={()=>setPaused(true)} onVolumeChange={event=>setMuted(event.currentTarget.muted)}
   onTimeUpdate={({currentTarget:media})=>setProgress(Number.isFinite(media.duration)&&media.duration>0?Math.min(1,media.currentTime/media.duration):0)}
   onEnded={ended}
   onError={event=>{if(attempt.current&&event.currentTarget.error)returnToPoster(event.currentTarget,attempt.current.focus,true);}}/>
  {phase==='poster'&&<button ref={replay} type="button" className="tg-fondu-play" aria-label={t.filmPlay}
   onClick={()=>start(player.current,false)}><Play size={23} fill="currentColor" aria-hidden="true"/></button>}
  {busy&&<button type="button" className="tg-fondu-play" aria-label={sound.stop}
   onClick={stop}><Square size={19} aria-hidden="true"/></button>}
  {active&&<p className="tg-fondu-tracking-note">{code==='ary'
   ?'التتبّع فالإنترنت مازال ما خدامش. سول الوكالة على الكولي ديالك.'
   :'Le suivi en ligne n’est pas encore ouvert. Pour un colis, contactez votre agence.'}</p>}
  {active&&<div className="tg-fondu-controls" role="group" aria-label={label}>
   <div className="tg-fondu-timeline" aria-hidden="true"><i style={{transform:`scaleX(${progress})`}}/></div>
   <div className="tg-fondu-actions">
    <button type="button" onClick={togglePause} aria-label={paused?sound.resume:sound.pause} title={paused?sound.resume:sound.pause}>
     {paused?<Play size={16} fill="currentColor" aria-hidden="true"/>:<Pause size={17} aria-hidden="true"/>}
    </button>
    <button ref={soundToggle} type="button" className={muted?'is-muted':undefined} onClick={toggleSound} aria-label={muted?sound.on:sound.off} title={muted?sound.on:sound.off}>
     {muted?<VolumeX size={17} aria-hidden="true"/>:<Volume2 size={17} aria-hidden="true"/>}
     {muted&&<span>{sound.on}</span>}
    </button>
    <button type="button" onClick={stop} aria-label={sound.stop} title={sound.stop}><Square size={15} aria-hidden="true"/></button>
   </div>
  </div>}
  {unavailable&&<p role="status">{t.filmError} <a href={film}>{t.filmOpen}</a>.</p>}
 </div>;
}

export function LandingPresentation(){
 const {t,language}=usePublicLanguage();
 const arrived=useRef(false);
 const takeArrival=useCallback(()=>{
  if(arrived.current)return false;
  arrived.current=true;return true;
 },[]);
 return <section className="tg-introfilm tg-fondu" aria-label={t.filmRegion}>
  <div className="tg-fondu-ambient" aria-hidden="true">
   <img src={poster} width="1280" height="720" alt="" fetchPriority="high"/>
  </div>
  <PresentationPlayer key={language} t={t} code={language} takeArrival={takeArrival} {...mediaFor(language)}/>
 </section>;
}
