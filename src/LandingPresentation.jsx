import {useState} from 'react';
import {usePublicLanguage} from './PublicLanguage';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const version='?v=samedi-20261218';
const mediaFor=language=>{
 const stem=base+'presentation-colispret'+(language==='ary'?'-ary':'');
 return {film:stem+'.mp4'+version,fallback:stem+'.webm'+version,poster:stem+'-vitrine.webp?v=20261218'};
};
function PresentationPlayer({t,film,fallback,poster,code}){
 const [unavailable,setUnavailable]=useState(false);
 const label=code==='ary'?'فيديو ديال طاطا گولدن بالدارجة':'Vidéo de présentation de Tata Golden en français';
 return <div className="tg-introfilm-media">
  <video controls playsInline preload="none" poster={poster} width="1280" height="720"
   lang={code==='ary'?'ary-MA':'fr'} aria-label={label} onError={()=>setUnavailable(true)}>
   <source src={film} type="video/mp4"/>
   <source src={fallback} type="video/webm" onError={()=>setUnavailable(true)}/>
  </video>
  {unavailable&&<p role="status">{t.filmError} <a href={film}>{t.filmOpen}</a>.</p>}
 </div>;
}

export function LandingPresentation(){
 const {t,language}=usePublicLanguage();
 return <section className="tg-introfilm tg-inner" aria-label={t.filmRegion}>
  <PresentationPlayer key={language} t={t} code={language} {...mediaFor(language)}/>
 </section>;
}
