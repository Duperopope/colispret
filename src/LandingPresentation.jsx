import {useEffect,useRef,useState} from 'react';
import {Play} from 'lucide-react';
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

function Ambient({active,stop}){
 const ref=useRef(null),[motion,setMotion]=useState(false);
 const [finished,setFinished]=useState(false);
 useEffect(()=>{
  const reduce=matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)');
  const bandwidth=navigator.connection;
  const sync=()=>setMotion(!reduce.matches&&!bandwidth?.saveData);
  sync();
  reduce.addEventListener?.('change',sync);
  bandwidth?.addEventListener?.('change',sync);
  return ()=>{reduce.removeEventListener?.('change',sync);bandwidth?.removeEventListener?.('change',sync);};
 },[]);
 useEffect(()=>{if(stop)setFinished(true);},[stop]);
 useEffect(()=>{
  const media=ref.current;
  if(!media)return;
  // A single short motion cue, not an indefinitely running background.
  if(!active||!motion||finished){media.pause();return;}
  media.play().catch(()=>{});
 },[active,motion,finished]);
 return <div className="tg-fondu-ambient" aria-hidden="true">
  <img src={poster} width="1280" height="720" alt="" fetchPriority="high"/>
  {motion&&!finished&&<video ref={ref} muted playsInline preload="none" width="1280" height="720" tabIndex={-1}
   onEnded={()=>setFinished(true)} poster={poster} src={base+'kangourou-entree.mp4'+version}/>}
 </div>;
}

function PresentationPlayer({t,film,fallback,code,onStart,onEnd}){
 const player=useRef(null), replay=useRef(null), restoreFocus=useRef(false), live=useRef(true);
 const [started,setStarted]=useState(false),[pending,setPending]=useState(false),[unavailable,setUnavailable]=useState(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{if(started)player.current?.focus({preventScroll:true});else if(restoreFocus.current){restoreFocus.current=false;replay.current?.focus({preventScroll:true});}},[started]);
 const label=code==='ary'?'فيديو ديال طاطا گولدن بالدارجة':'Vidéo de présentation de Tata Golden en français';
 function tryPlay(){
  if(pending)return;
  setUnavailable(false);setPending(true);
  if(player.current.ended)player.current.currentTime=0;
  player.current.play().catch(()=>{if(live.current){setUnavailable(true);setPending(false);}});
 }
 function fail(){setPending(false);setUnavailable(true);}
 function ended(){
  restoreFocus.current=document.activeElement===player.current;
  setPending(false);setStarted(false);onEnd();
 }
 function playing(){setPending(false);setStarted(true);onStart();}
 return <div className={'tg-fondu-player'+(started?' is-playing':'')}>
  <video ref={player} controls={started} playsInline preload="none" poster={poster} width="1280" height="720"
   lang={code==='ary'?'ary-MA':'fr'} aria-label={label} aria-hidden={!started||undefined}
   tabIndex={started?0:-1} onPlaying={playing} onEnded={ended} onError={fail}>
   <source src={film} type="video/mp4"/>
   <source src={fallback} type="video/webm" onError={fail}/>
  </video>
  {!started&&<button ref={replay} type="button" className="tg-fondu-play" aria-label={t.filmPlay}
   aria-busy={pending||undefined} onClick={tryPlay}><Play size={23} fill="currentColor" aria-hidden="true"/></button>}
  {unavailable&&<p role="status">{t.filmError} <a href={film}>{t.filmOpen}</a>.</p>}
 </div>;
}

export function LandingPresentation(){
 const {t,language}=usePublicLanguage();
 const [startedLanguage,setStartedLanguage]=useState(null);
 useEffect(()=>{setStartedLanguage(null);},[language]);
 return <section className="tg-introfilm tg-fondu" aria-label={t.filmRegion}>
  <Ambient active={startedLanguage!==language} stop={startedLanguage===language}/>
  <PresentationPlayer key={language} t={t} code={language} onStart={()=>setStartedLanguage(language)} onEnd={()=>setStartedLanguage(null)} {...mediaFor(language)}/>
 </section>;
}
