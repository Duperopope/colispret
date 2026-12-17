import {useState} from 'react';
import {FileText} from 'lucide-react';
import './landing-presentation.css';

const base=import.meta.env.BASE_URL;
const film=base+'presentation-colispret.mp4';
const fallback=base+'presentation-colispret.webm';
const poster=base+'presentation-colispret.webp';
const transcript=base+'presentation-colispret.txt';

export function LandingPresentation(){
 const [unavailable,setUnavailable]=useState(false);
 return <section className="tg-introfilm tg-inner" aria-labelledby="tg-introfilm-title">
  <div className="tg-introfilm-card">
   <div className="tg-introfilm-copy">
    <p className="tg-introfilm-kicker">DÉCOUVRIR COLISPRÊT</p>
    <h2 id="tg-introfilm-title">Du premier scan à la remise.</h2>
    <p>En 40 secondes, découvrez comment TATA GOLDEN suit votre colis de la France au Maroc.</p>
    <a className="tg-introfilm-transcript" href={transcript} type="text/plain"><FileText size={17} aria-hidden="true"/> Transcription et crédits</a>
   </div>
   <div className="tg-introfilm-media">
    <video controls playsInline preload="none" poster={poster} width="1280" height="720"
     aria-label="Présentation de TATA GOLDEN, vidéo sonore sous-titrée" onError={()=>setUnavailable(true)}>
     <source src={film} type="video/mp4"/>
     <source src={fallback} type="video/webm" onError={()=>setUnavailable(true)}/>
    </video>
    {unavailable&&<p role="status">La vidéo n’a pas pu être lue. <a href={film}>Ouvrir le fichier vidéo</a> ou <a href={transcript}>lire la transcription</a>.</p>}
   </div>
  </div>
 </section>;
}
