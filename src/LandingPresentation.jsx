import {useState} from 'react';
import {FileText} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const release='?v=fr-ma-20261218';
const film=base+'presentation-colispret.mp4'+release;
const fallback=base+'presentation-colispret.webm'+release;
const poster=base+'presentation-colispret.webp'+release;
const transcriptFor=language=>base+(language==='ary'?'presentation-colispret-ary.txt':'presentation-colispret.txt');

export function LandingPresentation(){
 const {t,language}=usePublicLanguage();
 const transcript=transcriptFor(language);
 const [unavailable,setUnavailable]=useState(false);
 return <section className="tg-introfilm tg-inner" aria-labelledby="tg-introfilm-title">
  <div className="tg-introfilm-card">
   <div className="tg-introfilm-copy">
    <p className="tg-introfilm-kicker">{t.discover}</p>
    <h2 id="tg-introfilm-title">{t.filmTitle}</h2>
    <p>{t.filmLead}</p>
    <a className="tg-introfilm-transcript" href={transcript} type="text/plain"><FileText size={17} aria-hidden="true"/> {t.transcript}</a>
   </div>
   <div className="tg-introfilm-media">
    <video controls playsInline preload="none" poster={poster} width="1280" height="720"
     aria-label={t.filmAlt} onError={()=>setUnavailable(true)}>
     <source src={film} type="video/mp4"/>
     <source src={fallback} type="video/webm" onError={()=>setUnavailable(true)}/>
    </video>
    {unavailable&&<p role="status">{t.filmError} <a href={film}>{t.filmOpen}</a> {t.filmOr} <a href={transcript}>{t.filmRead}</a>.</p>}
   </div>
  </div>
 </section>;
}
