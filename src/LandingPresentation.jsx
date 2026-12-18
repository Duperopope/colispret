import {useEffect,useState} from 'react';
import {usePublicLanguage} from './PublicLanguage';
import {CountryFlag} from './CountryFlag';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const version='?v=samedi-20261218';
const mediaFor=language=>{
 const stem=base+'presentation-colispret'+(language==='ary'?'-ary':'');
 return {film:stem+'.mp4'+version,fallback:stem+'.webm'+version,poster:stem+'-vitrine.webp?v=20261218'};
};
const filmOptions=[
 {code:'fr',lang:'fr',country:'FR',label:'Français',name:'Vidéo en français'},
 {code:'ary',lang:'ary-MA',country:'MA',label:'الدارجة',name:'الدارجة، لغة الفيديو'}
];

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
 const [chosen,setChosen]=useState(language);
 useEffect(()=>{setChosen(language);},[language]);
 return <section className="tg-introfilm tg-inner" aria-labelledby="tg-introfilm-title">
  <div className="tg-introfilm-head">
   <p className="tg-introfilm-kicker">{t.filmEyebrow}</p>
   <h2 id="tg-introfilm-title">{t.filmTitle}</h2>
   <p className="tg-introfilm-lead">{t.filmIntro}</p>
   <div className="tg-film-language" role="group" aria-label={t.filmLanguage} dir="ltr">
    {filmOptions.map(({code,lang,country,label,name})=><button key={code} type="button" lang={lang}
     aria-label={name} aria-pressed={chosen===code} onClick={()=>setChosen(code)}><CountryFlag country={country}/>{label}</button>)}
   </div>
  </div>
  <PresentationPlayer key={chosen} t={t} code={chosen} {...mediaFor(chosen)}/>
 </section>;
}
