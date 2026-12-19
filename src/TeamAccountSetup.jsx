import {useState} from 'react';
import {Check,Copy} from 'lucide-react';
import {useTeamText} from './TeamLanguage';

export function TeamAccountSetupMode({value,onChange}){
 const tx=useTeamText();
 return <fieldset className="cp-account-onboarding-modes">
  <legend>{tx('Situation de la personne')}</legend>
  <div className="cp-account-onboarding-choices">
   {[
    ['new','Nouvel utilisateur','La personne choisira son mot de passe et confirmera son adresse.'],
    ['existing','Compte déjà inscrit','La personne gardera sa connexion actuelle.']
   ].map(([mode,label,help])=><label key={mode} className="cp-account-onboarding-choice">
    <input type="radio" name="cp-account-setup" value={mode} checked={value===mode} onChange={()=>onChange(mode)}/>
    <span><strong>{tx(label)}</strong><small>{tx(help)}</small></span>
   </label>)}
  </div>
  <p>{tx('Ce formulaire prépare les droits d’équipe. Il ne crée pas de mot de passe et n’envoie pas de courriel.')}</p>
 </fieldset>;
}

export function TeamAccountPending({access,teamLink,expiry}){
 const tx=useTeamText(),[copied,setCopied]=useState(false),[copyFailed,setCopyFailed]=useState(false);
 const steps=access.setup==='existing'
  ? ['Ouvrir l’espace équipe et se connecter avec cette adresse confirmée.','Si la session est déjà ouverte, choisir « Vérifier mon accès ».']
  : ['Ouvrir l’espace équipe et cliquer sur « Première connexion ».','Créer son compte avec cette adresse et confirmer le courriel demandé à l’inscription.','Se connecter pour activer les droits d’équipe.'];
 const instructions=[tx('Accès équipe Tata Golden'),teamLink,...steps.map(line=>tx(line)),access.email].join('\n');
 async function copy(){
  setCopyFailed(false);
  try{
   await navigator.clipboard.writeText(instructions);
   setCopied(true);
  }catch{setCopied(false);setCopyFailed(true);}
 }
 return <div className="flow cp-account-onboarding-pending">
  <strong>{tx("Accès préparé pour")+' '}<bdi dir="ltr">{access.email}</bdi></strong>
  <p className="cp-person-state">{tx('En attente d’activation')}</p>
  <ol>{steps.map(step=><li key={step}>{tx(step)}</li>)}</ol>
  <p>{tx('Activation possible avant le')+' '}<time dateTime={access.expires_at}>{expiry}</time>.</p>
  <p>{tx("Pas de courriel d’invitation automatique. La confirmation d’adresse fait partie de l’inscription.")}</p>
  <div className="cp-account-actions">
   <a className="btn secondary cp-account-team-link" href={teamLink} target="_blank" rel="noopener noreferrer">{tx('Ouvrir le lien à partager')}</a>
   <button className="btn secondary" type="button" onClick={copy}>{copied?<Check size={17} aria-hidden="true"/>:<Copy size={17} aria-hidden="true"/>}{tx(copied?'Instructions copiées':'Copier les instructions')}</button>
  </div>
  {copyFailed&&<label className="field">{tx('Instructions à copier')}<textarea readOnly value={instructions} onFocus={e=>e.target.select()} rows={6}/></label>}
 </div>;
}
