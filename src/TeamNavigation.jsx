import {useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {useTeamText} from './TeamLanguage';
import {Package, ScanLine, ContactRound, Truck, KeyRound, Settings, LogOut, RefreshCw, ShieldCheck, ShieldAlert, UserRound} from 'lucide-react';
import {TeamTutorial} from './TeamTutorial';
import './TeamNavigation.css';

const phoneWidth=matchMedia('(max-width: 600px)');
const subscribePhone=listener=>{phoneWidth.addEventListener('change',listener);return ()=>phoneWidth.removeEventListener('change',listener);};
const isPhoneWidth=()=>phoneWidth.matches;

const roleTitles = {agency:'Expéditions',carrier:'Colis à transporter',depot:'Réception des colis'};
const roles = {agency:'Agence',carrier:'Conducteur',depot:'Point de dépôt'};
const titles = {
  'office-transfers':'Transferts entre bureaux',
  declarations:'Objets à signaler',
  contacts:'Carnet clients', transport:'Transporteurs et véhicules', admin:'Comptes et accès',
  offices:'Bureaux', tariffs:'Tarifs', cities:'Villes et couleurs', 'proof-demo':'Essai de remise', 'my-access':'Mon compte d’équipe'
};

export function TeamNavigation({mobileDock,actor,admin,elevated,panel,busy,onPanel,onScan,onRefresh,onSignOut,onAccount,helpTopic}) {
 const tx=useTeamText();
  const phone=useSyncExternalStore(subscribePhone,isPhoneWidth);
  const role = actor?.role;
  const scannerOnly=role==='carrier'&&!admin;
  const settings = scannerOnly?[]:['offices'];
  if (admin || role==='agency') settings.push('cities');
  if (admin) settings.push('tariffs');
  if (role==='depot') settings.push('proof-demo');
  const configuring = settings.includes(panel);
  const title = titles[panel] || (scannerOnly?'Scanner':roleTitles[role]) || 'Administration';
  const identity = admin ? (admin.role==='dev_admin'?'Super-administrateur':'Administrateur TATA GOLDEN') : roles[role];
  const security = elevated?'Double authentification active':'Administration à sécuriser';
  const Shield = elevated ? ShieldCheck : ShieldAlert;
  const actions = [
    actor && !scannerOnly && {key:null,label:'Colis',icon:Package},
    actor && {key:'scan',label:'Scanner',name:'Scanner un colis partagé',icon:ScanLine,action:onScan},
    scannerOnly && {key:'office-transfers',label:'Transferts',name:'Transferts entre bureaux',icon:Truck},
    role==='agency' && {key:'contacts',label:'Clients',name:'Carnet clients',icon:ContactRound},
    (admin || role==='agency') && {key:'transport',label:'Transport',icon:Truck},
    admin && {key:'admin',label:'Comptes',name:'Comptes et accès',icon:KeyRound},
    !scannerOnly && {key:'offices',label:settings.length>1?'Réglages':'Bureaux',icon:Settings}
  ].filter(Boolean);
  const menu=<div role="navigation" aria-label={tx("Espace équipe")} className={'cp-work-links count-'+actions.length}>
      {actions.map(({key,label,name,icon:Icon,action})=>
        <button key={key??'parcels'} type="button" aria-label={tx(name)} title={tx(name || titles[key] || label)}
          disabled={busy} aria-current={(key==='offices'?configuring:key===null?(panel===null||panel==='declarations'):panel===key)?'page':undefined}
          onClick={action || (()=>onPanel(key))}>
          <Icon aria-hidden size={20}/><span className="cp-work-link-label">{tx(label)}</span>
        </button>
      )}
    </div>;
  return <div className="cp-work">
    <div className="cp-work-bar">
      <div>
        <h1 tabIndex={-1}>{tx(title)}</h1>
        <div className="cp-work-user" aria-label={tx("Compte connecté")}>
          <span>{tx(identity)}</span>
          {admin && <span className={elevated?'is-secure':'is-pending'} role="img" aria-label={tx(security)} title={tx(security)}><Shield aria-hidden size={16}/></span>}
          {actor?.operator_id && <span className="cp-work-code" dir="ltr">{actor.operator_id}</span>}
        </div>
      </div>
      <TeamTutorial key={helpTopic} topic={helpTopic} disabled={busy}/>
      {!scannerOnly&&<button type="button" aria-label={tx("Actualiser")} title={tx("Actualiser")} disabled={busy} onClick={onRefresh}>
        <RefreshCw aria-hidden size={18}/><span>{tx("Actualiser")}</span>
      </button>}
      {onAccount&&<button type="button" className="cp-account-link" aria-label={tx('Mon compte d’équipe')} title={tx('Mon compte d’équipe')} aria-pressed={panel==='my-access'} disabled={busy} onClick={onAccount}>
       <UserRound aria-hidden size={18}/><span>{tx('Mon compte')}</span>
      </button>}
      <button type="button" className="cp-explicit-logout" aria-label={tx("Se déconnecter")} title={tx("Se déconnecter")} disabled={busy} onClick={onSignOut}><LogOut aria-hidden size={18}/><span>{tx("Se déconnecter")}</span></button>
    </div>
    {phone&&mobileDock?createPortal(menu,mobileDock):menu}
    {configuring && settings.length>1 && <div role="group" aria-label={tx("Réglages")} className="cp-work-settings">
      {settings.map(key=><button type="button" key={key} disabled={busy} aria-pressed={key===panel}
        onClick={()=>onPanel(key)}>{tx(titles[key])}</button>)}
    </div>}

  </div>;
}
