import {useState} from 'react';
import {Captions,Clock3,FileText,Volume2} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const version='?v=film-20261218';
const mediaFor=language=>{
 const stem=base+'presentation-colispret'+(language==='ary'?'-ary':'');
 return {film:stem+'.mp4'+version,fallback:stem+'.webm'+version,poster:stem+'.webp'+version,transcript:stem+'.txt'};
};

function PresentationPlayer({t,film,fallback,poster,transcript,arabic}){
 const [unavailable,setUnavailable]=useState(false);
 const label=arabic?'فيديو ديال طاطا گولدن: الصوت بالفرنسية والترجمة بالدارجة':t.filmAlt;
 return <div className="tg-introfilm-media">
  <video controls playsInline preload="none" poster={poster} width="1280" height="720"
   aria-label={label} onError={()=>setUnavailable(true)}>
   <source src={film} type="video/mp4"/>
   <source src={fallback} type="video/webm" onError={()=>setUnavailable(true)}/>
  </video>
  {unavailable&&<p role="status">{t.filmError} <a href={film}>{t.filmOpen}</a> {t.filmOr} <a href={transcript}>{t.filmRead}</a>.</p>}
 </div>;
}

export function LandingPresentation(){
 const {t,language}=usePublicLanguage();
 const arabic=language==='ary';
 const source=mediaFor(language);
 return <section className="tg-introfilm tg-inner" aria-labelledby="tg-introfilm-title">
  <div className="tg-introfilm-card">
   <div className="tg-introfilm-copy">
    <p className="tg-introfilm-kicker">{t.discover}</p>
    <h2 id="tg-introfilm-title">{t.filmTitle}</h2>
    <p>{arabic?'كيفاش كيتتبّع الكولي بين فرنسا والمغرب، منين كتحطّو حتى كيتسلّم.':'Suivez les étapes d’un colis entre la France et le Maroc, du dépôt à la remise.'}</p>
    <ul className="tg-introfilm-facts">
     <li><Clock3 size={15} aria-hidden="true"/><bdi dir="ltr">0:40</bdi></li>
     <li><Volume2 size={15} aria-hidden="true"/>{arabic?'الصوت بالفرنسية':'Audio français'}</li>
     <li><Captions size={15} aria-hidden="true"/>{arabic?'الترجمة مكتوبة بالدارجة':'Sous-titres français'}</li>
    </ul>
   </div>
   <PresentationPlayer key={language} t={t} {...source} arabic={arabic}/>
   <div className="tg-introfilm-footer">
    <a className="tg-introfilm-transcript" href={source.transcript} type="text/plain"><FileText size={17} aria-hidden="true"/> {t.transcript}</a>
   </div>
  </div>
 </section>;
}
