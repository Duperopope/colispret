import {useState} from 'react';
import {CirclePlay} from 'lucide-react';
import {Dialog} from './common';
import {usePublicLanguage} from './PublicLanguage';
import {useTeamText} from './TeamLanguage';
import './TeamTutorial.css';

const topics={
 declarations:'Objets à signaler', parcels:'Colis', create:'Nouveau colis', parcel:'Colis',
 scan:'Scanner', contacts:'Carnet clients', transport:'Transport et véhicules',
 admin:'Comptes et accès', offices:'Coordonnées des bureaux', cities:'Villes et couleurs',
 'admin-sites':'Bureaux', 'admin-access':'Droits administrateur', 'my-access':'Mon compte d’équipe', 'proof-demo':'Essai de remise',
};
export function TeamTutorial({topic,disabled=false,onOpen}){
 const tx=useTeamText();
 const [open,setOpen]=useState(false);
 if(!topics[topic])return null;
 const label=tx('Tutoriel vidéo')+' : '+tx(topics[topic]);
 return <>
  <button type="button" className="cp-tutorial-button" disabled={disabled} aria-label={label}
    aria-haspopup="dialog" title={label} onClick={onOpen||(()=>setOpen(true))}><CirclePlay size={20} aria-hidden="true"/></button>
  {open&&<TeamTutorialDialog topic={topic} close={()=>setOpen(false)}/>}
 </>;
}
export function TeamTutorialDialog({topic,close}){
 const tx=useTeamText();
 const {language}=usePublicLanguage();
 const [unavailable,setUnavailable]=useState(false);
 if(!topics[topic])return null;
 const slug=language==='ary'?'ary':'fr';
 const version=slug==='fr'||['scan','declarations'].includes(topic)?'v4':'v3';
 const mediaTopic=['create','parcel'].includes(topic)?'parcels':topic;
 return <Dialog title={tx('Tutoriel vidéo')+' : '+tx(topics[topic])} close={close} wide>
  <div className="body cp-team-tutorial">
   <video key={topic+'-'+slug} controls playsInline preload="none" width="420" height="728"
    aria-label={tx('Tutoriel vidéo')+' : '+tx(topics[topic])}
    src={import.meta.env.BASE_URL+'guides/'+version+'/'+mediaTopic+'-'+slug+'.mp4'}
    onError={()=>setUnavailable(true)}/>
   {unavailable&&<p role="status">{tx('La vidéo est indisponible. Réessayez en ligne.')}</p>}
  </div>
 </Dialog>;
}
