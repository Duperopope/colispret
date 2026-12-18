import {useCallback,useEffect,useRef,useState} from 'react';
import {Play,Square,Volume2,VolumeX} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const version='?v=raccord-20261218';
const filmVersion='?v=trajet-mascotte-v1-20261218';
const poster=base+'kangourou-entree.webp'+version;
const mediaFor=language=>{
 const stem=base+'presentation-trajet-mascotte'+(language==='ary'?'-ary':'');
 return {film:stem+'.mp4'+filmVersion,fallback:stem+'.webm'+filmVersion};
};

function clearMedia(media){
 media.pause();
 for(const child of media.querySelectorAll('source'))child.remove();
 media.load();
}

function PresentationPlayer({t,film,fallback,code,takeArrival}){
 const player=useRef(null),replay=useRef(null),restoreFocus=useRef(false),focusPlayer=useRef(false);
 const attempt=useRef(null);
 const [phase,setPhase]=useState('poster'),[unavailable,setUnavailable]=useState(false),[muted,setMuted]=useState(true);
 const active=phase==='active',busy=phase==='loading';
 const label=code==='ary'?'فيديو ديال طاطا گولدن بالدارجة':'Vidéo de présentation de Tata Golden en français';
 const sound=code==='ary'?{on:'شعّل الصوت',off:'قطع الصوت',stop:'حبس الفيديو'}:
  {on:'Activer le son',off:'Couper le son',stop:'Arrêter la vidéo'};

 useEffect(()=>{
  if(active&&focusPlayer.current){
   focusPlayer.current=false;player.current?.focus({preventScroll:true});
  }else if(!active&&!busy&&restoreFocus.current){
   restoreFocus.current=false;replay.current?.focus({preventScroll:true});
  }
 },[active,busy]);

 const returnToPoster=useCallback((media,withFocus=false,error=false)=>{
  attempt.current=null;
  focusPlayer.current=false;
  restoreFocus.current=withFocus;
  clearMedia(media);
  setPhase('poster');setUnavailable(error);
 },[]);

 const start=useCallback((media,automatic)=>{
  if(attempt.current)return;
  const request={automatic};
  attempt.current=request;
  setUnavailable(false);setPhase('loading');
  // No source in the DOM before this call, even on browsers ignoring preload.
  media.defaultMuted=automatic;media.muted=automatic;setMuted(automatic);
  const last=document.createElement('source'),first=document.createElement('source');
  first.src=film;first.type='video/mp4';
  last.src=fallback;last.type='video/webm';
  last.addEventListener('error',()=>{
   if(attempt.current===request)returnToPoster(media,request.focus,true);
  },{once:true});
  request.focus=!automatic;
  media.append(first,last);
  media.load();
  media.play().catch(error=>{
   if(attempt.current===request&&player.current===media)
    returnToPoster(media,request.focus,error?.name!=='NotAllowedError'&&error?.name!=='AbortError');
  });
 },[film,fallback,returnToPoster]);

 useEffect(()=>{
  const media=player.current;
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
  };
 },[returnToPoster,start,takeArrival]);

 function stop(event){
  const media=player.current;
  returnToPoster(media,Boolean(event?.currentTarget===document.activeElement||media===document.activeElement));
 }
 function playing(event){
  const media=event.currentTarget;
  if(!attempt.current||media.paused||media.readyState<2)return;
  focusPlayer.current=attempt.current.focus;
  attempt.current.focus=false;
  setPhase('active');
 }
 function toggleSound(){
  const media=player.current;
  if(!attempt.current)return;
  attempt.current.automatic=false;
  media.muted=!media.muted;setMuted(media.muted);
 }

 return <div className={'tg-fondu-player'+(active?' is-playing':'')}>
  <video ref={player} controls={active} playsInline preload="none" poster={poster} width="1280" height="720"
   lang={code==='ary'?'ary-MA':'fr'} aria-label={label} aria-hidden={!active||undefined} tabIndex={active?0:-1}
   onPlaying={playing} onVolumeChange={event=>{
    const silent=event.currentTarget.muted;
    if(attempt.current&&!silent)attempt.current.automatic=false;
    setMuted(silent);
   }}
   onEnded={event=>{if(attempt.current&&event.currentTarget.ended)returnToPoster(event.currentTarget,event.currentTarget===document.activeElement);}}
   onError={event=>{if(attempt.current&&event.currentTarget.error)returnToPoster(event.currentTarget,attempt.current.focus,true);}}/>
  {phase==='poster'&&<button ref={replay} type="button" className="tg-fondu-play" aria-label={t.filmPlay}
   onClick={()=>start(player.current,false)}><Play size={23} fill="currentColor" aria-hidden="true"/></button>}
  {busy&&<button type="button" className="tg-fondu-play" aria-label={sound.stop}
   onClick={stop}><Square size={19} aria-hidden="true"/></button>}
  {active&&<div className="tg-fondu-controls">
   <button type="button" onClick={toggleSound} aria-label={muted?sound.on:sound.off}>
    {muted?<VolumeX size={17} aria-hidden="true"/>:<Volume2 size={17} aria-hidden="true"/>}
    <span>{muted?sound.on:sound.off}</span>
   </button>
   <button type="button" onClick={stop} aria-label={sound.stop}><Square size={16} aria-hidden="true"/></button>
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
