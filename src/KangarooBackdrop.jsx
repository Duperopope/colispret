import {useEffect,useRef,useState} from 'react';
import {Pause,Play} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';
import './kangaroo.css';

const media=import.meta.env.BASE_URL+'traversee.';
export function KangarooBackdrop(){
 const {t}=usePublicLanguage();
 const video=useRef(null);
 const [active,setActive]=useState(false),[available,setAvailable]=useState(true);
 const [paused,setPaused]=useState(false), [playing,setPlaying]=useState(false);
 const [inView,setInView]=useState(true);
 useEffect(()=>{
  const reduce=matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)');
  const bandwidth=navigator.connection;
  function preference(){setActive(!reduce.matches&&!bandwidth?.saveData);}
  preference();
  reduce.addEventListener?.('change',preference);
  bandwidth?.addEventListener?.('change',preference);
  return ()=>{
   reduce.removeEventListener?.('change',preference);
   bandwidth?.removeEventListener?.('change',preference);
  };
 },[]);
 useEffect(()=>{
  const element=video.current;
  let visible=true;
  const sync=()=>setInView(visible&&!document.hidden);
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}):null;
  if(element)observer?.observe(element);
  document.addEventListener('visibilitychange',sync);sync();
  return ()=>{observer?.disconnect();document.removeEventListener('visibilitychange',sync);};
 },[]);
 useEffect(()=>{
  const el=video.current;
  if(!el)return;
  if(!active||!available||!inView||paused){el.pause();return;}
  let live=true;
  el.muted=true;
  el.play().catch(e=>{if(live&&e.name!=='AbortError')setPaused(true);});
  return ()=>{live=false;};
 },[active,available,inView,paused]);
 return <>
  <div className="tg-scene" aria-hidden="true" style={{"--tg-scene-poster":"url("+media+"webp)"}}>
   <video ref={video} width="1280" height="352" muted loop playsInline disablePictureInPicture
    poster={media+'webp'} preload="none" tabIndex={-1}
    onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
    onError={()=>setAvailable(false)} style={{visibility:active&&available?'visible':'hidden'}}>
    {active&&available&&<>
     <source src={media+'webm'} type="video/webm"/>
     <source src={media+'mp4'} type="video/mp4"/>
    </>}
   </video>
  </div>
  {active&&available&&<button type="button" className="tg-scene-toggle"
   aria-label={playing?t.scenePause:t.scenePlay}
   onClick={()=>{if(playing){video.current.pause();setPaused(true);}else{setPaused(false);video.current.play().catch(()=>setPaused(true));}}}>
   {playing?<Pause size={15} aria-hidden="true"/>:<Play size={15} aria-hidden="true"/>}
  </button>}
 </>;
}
