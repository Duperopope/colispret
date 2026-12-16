import {useRef,useState} from 'react';
import {Download,Upload,LockKeyhole,FileSpreadsheet,Trash2,MapPin,MonitorSmartphone,ShieldCheck,ArrowUpRight} from 'lucide-react';
import {Dialog,AddressText,download,today} from './common';
import {initialState} from './model';
import {encryptBackup,decryptBackup} from './store';
import {exportClients,exportParcels,importClients} from './csv';

export function Data({state,save,open,notify,openLocalContacts}){
 const [modal,setModal]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[erase,setErase]=useState(''),[shown,setShown]=useState(25);
 const csvInput=useRef(null),backupInput=useRef(null),working=useRef(false);
 function show(value){setError('');setPassword('');setRepeat('');setErase('');setShown(25);setModal(value)}
 function close(){if(working.current)return;show(null)}
 async function run(action){
  if(working.current)return;
  working.current=true;setBusy(true);setError('');
  try{await action()}catch(e){setError(e?.message||'Cette opération n’a pas abouti. Vos données sont conservées.')}
  finally{working.current=false;setBusy(false)}
 }
 function done(message){setModal(null);setPassword('');setRepeat('');setErase('');notify(message)}
 async function pick(event,kind){
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  const base=state;
  await run(async()=>{
   const max=kind==='csv'?5*1024*1024:36*1024*1024;
   if(file.size>max)throw Error(kind==='csv'?'Le CSV dépasse 5 Mo.':'La sauvegarde dépasse 36 Mo.');
   const content=await file.text();
   if(kind==='csv'){
    const result=importClients(content,base.clients);
    show({type:'csv',base,result,fileName:file.name});
   }else show({type:'unlock',base,text:content,fileName:file.name});
  });
 }
 async function csvDownload(kind){await run(async()=>{
  const clients=kind==='clients';
  await download(`colispret-${kind}-${today()}.csv`,clients?exportClients(state.clients):exportParcels(state.parcels),'text/csv;charset=utf-8');
  notify('Le téléchargement CSV a été demandé. Ce fichier n’est pas chiffré.');
 })}
 const hasSender=Boolean(state.sender.name||state.sender.company||state.sender.address);
 const subtitle=<p className="hint">{state.clients.length.toLocaleString('fr-FR')} client{state.clients.length===1?'':'s'} · {state.parcels.length.toLocaleString('fr-FR')} envoi{state.parcels.length===1?'':'s'} enregistrés sur cet appareil.</p>;
 const modalTitle=modal?.type==='licenses'?'Crédits et licences':modal?.type==='export'?'Créer une sauvegarde chiffrée':modal?.type==='unlock'?'Ouvrir une sauvegarde':modal?.type==='restore'?'Vérifier la restauration':modal?.type==='csv'?'Vérifier les clients à importer':'Effacer les données locales';
 return <>
  <div className="settings">
   <section className="box flow" aria-labelledby="data-shared"><h2 id="data-shared"><MapPin aria-hidden="true"/>Réglages partagés TATA GOLDEN</h2>
   <p>Les couleurs par ville, les carnets clients partagés et les accès se gèrent dans l’espace équipe.</p>
   <a className="btn secondary" href="#equipe">Ouvrir les réglages de l’équipe</a></section>
   <section className="box flow" aria-labelledby="data-sender"><h2 id="data-sender"><MapPin aria-hidden="true"/>Adresse du client expéditeur par défaut</h2>
    <p>Enregistrez l’adresse d’un client régulier pour la réutiliser. TATA GOLDEN reste le prestataire, pas l’expéditeur.</p>
    {hasSender?<AddressText a={state.sender}/>:<p className="hint">Aucune adresse d’expéditeur renseignée.</p>}
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>open({type:'sender'})}>{hasSender?'Modifier l’expéditeur':'Ajouter un expéditeur'}</button></div>
   </section>
   <section className="box flow" aria-labelledby="data-local-contacts">
    <h2 id="data-local-contacts">Carnet client de cet appareil</h2>
    <p>Consultez et modifiez les destinataires enregistrés en mode local. Ce carnet n’est pas partagé avec l’équipe.</p>
    <div className="row"><button className="btn secondary" onClick={openLocalContacts}>Ouvrir le carnet local</button></div>
   </section>
   <section className="box flow" aria-labelledby="data-backup"><h2 id="data-backup"><LockKeyhole aria-hidden="true"/>Sauvegarde et restauration</h2>
    {subtitle}<p>Conservez une copie chiffrée de vos clients, envois et paramètres. Elle permet aussi de les transférer vers un autre appareil.</p>
    <div className="row"><button className="btn primary" disabled={busy} onClick={()=>show({type:'export',base:state})}><Download aria-hidden="true"/>Créer une sauvegarde chiffrée</button><button className="btn secondary" disabled={busy} onClick={()=>backupInput.current?.click()}><Upload aria-hidden="true"/>Restaurer une sauvegarde</button></div>
    <input ref={backupInput} type="file" accept=".json,application/json" hidden aria-label="Fichier de sauvegarde chiffrée" onChange={event=>pick(event,'backup')}/>
    <p className="hint">Le mot de passe n’est pas enregistré et ne peut pas être récupéré. Une restauration remplace les données locales seulement après votre confirmation.</p>
   </section>
   <section className="box flow" aria-labelledby="data-csv"><h2 id="data-csv"><FileSpreadsheet aria-hidden="true"/>Fichiers CSV</h2>
    <p>Exportez vos listes pour un tableur ou importez des adresses clients depuis un CSV UTF-8. Les envois se restaurent avec une sauvegarde chiffrée.</p>
    <p className="hint">Les CSV ne sont pas chiffrés : ils contiennent des coordonnées personnelles. Conservez-les dans un emplacement protégé et partagez-les seulement avec les personnes concernées.</p>
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>csvDownload('clients')}><Download aria-hidden="true"/>Exporter les clients en CSV</button><button className="btn secondary" disabled={busy} onClick={()=>csvDownload('envois')}><Download aria-hidden="true"/>Exporter les envois en CSV</button></div>
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>csvInput.current?.click()}><Upload aria-hidden="true"/>Importer des clients CSV</button><button className="btn secondary" disabled={busy} onClick={()=>run(async()=>{await download('colispret-modele-clients.csv',exportClients([]),'text/csv;charset=utf-8');notify('Le téléchargement du modèle CSV vide a été demandé.')})}>Télécharger le modèle CSV vide</button></div>
    <input ref={csvInput} type="file" accept=".csv,text/csv,text/plain" hidden aria-label="Fichier CSV de clients" onChange={event=>pick(event,'csv')}/>
    <p className="hint">Nom ou entreprise, adresse et ville sont requis. Le pays est France par défaut et nécessite un code postal à 5 chiffres. Vous pourrez vérifier les erreurs et doublons avant tout ajout.</p>
   </section>
   <section className="box flow" aria-labelledby="data-privacy"><h2 id="data-privacy"><ShieldCheck aria-hidden="true"/>Vos données, sur votre appareil</h2>
    <p>Les clients et les envois restent dans le stockage local de cette installation, sans compte ni synchronisation automatique.</p>
    <p>La base locale n’est pas chiffrée par ColisPrêt. Une personne ayant accès à votre session peut consulter les données. Verrouillez votre appareil. Sur le Web, les applications hébergées sur le même domaine peuvent aussi accéder à ce stockage.</p>
    <p className="hint">Effacer les données du navigateur, désinstaller l’application ou utiliser la navigation privée peut entraîner leur perte. Exportez régulièrement une sauvegarde chiffrée et vérifiez que vous connaissez son mot de passe.</p>
   </section>
   <section className="box flow" aria-labelledby="data-share"><h2 id="data-share"><MonitorSmartphone aria-hidden="true"/>Installer et partager</h2>
    <p>Installez l’espace TATA GOLDEN sur ordinateur, tablette ou téléphone.</p>
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>open({type:'install'})}>Installer ou partager l’application</button></div>
    <p>TATA GOLDEN · Application ColisPrêt conçue par <strong>Samir Medjaher</strong>.</p>
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>run(async()=>{
      const {default:notices}=await import('../THIRD_PARTY_NOTICES.md?raw');
      show({type:'licenses',notices});
    })}>Crédits et licences</button></div>
    <p className="hint">Vous souhaitez proposer un partenariat ou contribuer au projet ? Le soutien est facultatif. Aucune publicité ne s’affiche sur vos documents.</p>
    <a className="btn secondary" href="https://duperopope.github.io/SamirMedjaher/contact.html" target="_blank" rel="noopener noreferrer">Contacter Samir pour un partenariat <ArrowUpRight aria-hidden="true"/><span className="sr-only"> (nouvel onglet)</span></a>
   </section>
   <section className="box flow" aria-labelledby="data-delete"><h2 id="data-delete"><Trash2 aria-hidden="true"/>Effacer les données locales</h2>
    <p>Supprimez les clients, les envois et l’adresse d’expéditeur de cette installation. Le compteur des envois sera réinitialisé.</p>
    <p className="hint">Cette action ne supprime pas les fichiers que vous avez déjà téléchargés. Une sauvegarde chiffrée permet de conserver une copie avant l’effacement.</p>
    <div className="row"><button className="btn danger" disabled={busy} onClick={()=>show({type:'erase',base:state})}><Trash2 aria-hidden="true"/>Effacer toutes les données</button></div>
   </section>
  </div>
  {busy&&!modal&&<p role="status">Traitement du fichier en cours…</p>}
  {error&&!modal&&<p role="alert">{error}</p>}
  {modal&&<Dialog title={modalTitle} close={close}>
   <div className="body flow" aria-busy={busy}>
    {modal.type==='licenses'&&<><p>Conception et développement · Samir Medjaher</p><pre className="licenses">{modal.notices}</pre></>}
    {modal.type==='export'&&<form className="flow" onSubmit={event=>{event.preventDefault();run(async()=>{
     if(password!==repeat)throw Error('Les deux mots de passe ne correspondent pas.');
     const protectedText=await encryptBackup(modal.base,password);
     await download(`colispret-sauvegarde-${today()}.json`,protectedText);
     done('Le téléchargement de votre sauvegarde chiffrée a été demandé. Conservez son mot de passe séparément.');
    })}}>
     <p>La copie contiendra {modal.base.clients.length} client(s), {modal.base.parcels.length} envoi(s) et vos paramètres. Gardez le mot de passe séparément : il ne pourra pas être réinitialisé.</p>
     <label className="field"><span>Mot de passe de la sauvegarde</span><input type="password" autoComplete="new-password" minLength={12} maxLength={1024} required disabled={busy} value={password} onChange={event=>setPassword(event.target.value)} aria-describedby="backup-password-help"/></label>
     <p className="hint" id="backup-password-help">12 caractères minimum. Une phrase longue et unique est préférable.</p>
     <label className="field"><span>Confirmer le mot de passe</span><input type="password" autoComplete="new-password" minLength={12} maxLength={1024} required disabled={busy} value={repeat} onChange={event=>setRepeat(event.target.value)}/></label>
     <div className="row"><button type="button" className="btn secondary" disabled={busy} onClick={close}>Annuler</button><button type="submit" className="btn primary" disabled={busy}><Download aria-hidden="true"/>{busy?'Chiffrement en cours…':'Télécharger la sauvegarde chiffrée'}</button></div>
    </form>}
    {modal.type==='unlock'&&<form className="flow" onSubmit={event=>{event.preventDefault();run(async()=>{
     const restored=await decryptBackup(modal.text,password);
     setPassword('');setModal({type:'restore',base:modal.base,restored,fileName:modal.fileName});
    })}}>
     <p>Fichier sélectionné : {modal.fileName}. Le contenu sera déchiffré et vérifié sur cet appareil avant de proposer une restauration.</p>
     <label className="field"><span>Mot de passe de la sauvegarde</span><input type="password" autoComplete="off" required minLength={12} maxLength={1024} disabled={busy} value={password} onChange={event=>setPassword(event.target.value)}/></label>
     <div className="row"><button type="button" className="btn secondary" disabled={busy} onClick={close}>Annuler</button><button type="submit" className="btn primary" disabled={busy}>{busy?'Vérification en cours…':'Déchiffrer et vérifier'}</button></div>
    </form>}
    {modal.type==='restore'&&<>
     <p>Fichier vérifié : {modal.fileName}.</p>
     <dl><dt>Actuellement sur cet appareil</dt><dd>{modal.base.clients.length} client(s), {modal.base.parcels.length} envoi(s).</dd><dt>Dans la sauvegarde</dt><dd>{modal.restored.clients.length} client(s), {modal.restored.parcels.length} envoi(s).</dd><dt>Prochain numéro d’envoi</dt><dd>{modal.restored.sequence}</dd></dl>
     <h3>Expéditeur de la sauvegarde</h3>
     {modal.restored.sender.name||modal.restored.sender.company?<AddressText a={modal.restored.sender}/>:<p>Aucun expéditeur renseigné.</p>}
     <p><strong>La restauration remplacera entièrement les clients, les envois et les paramètres actuels.</strong> Les deux listes ne seront pas fusionnées.</p>
     <div className="row"><button className="btn secondary" disabled={busy} onClick={close}>Annuler</button><button className="btn danger" disabled={busy} onClick={()=>run(async()=>{await save({...modal.restored,revision:modal.base.revision});done('Sauvegarde restaurée. Les données locales ont été remplacées.')})}>{busy?'Restauration en cours…':'Remplacer les données par cette sauvegarde'}</button></div>
    </>}
    {modal.type==='csv'&&<>
     <p>Fichier analysé : {modal.fileName}.</p>
     <dl><dt>Clients valides à ajouter</dt><dd>{modal.result.clients.length}</dd><dt>Doublons ignorés</dt><dd>{modal.result.duplicates}</dd><dt>Erreurs</dt><dd>{modal.result.errors.length}</dd></dl>
     <p>Les clients existants restent inchangés. Les doublons sont reconnus lorsque tous les champs d’adresse correspondent après nettoyage.</p>
     {modal.result.clients.length>0&&<><h3>Aperçu des nouveaux clients</h3><ul>{modal.result.clients.slice(0,5).map(client=><li key={client.id}>{client.name||client.company} — {client.postalCode} {client.city}, {client.country}</li>)}</ul>{modal.result.clients.length>5&&<p className="hint">Et {modal.result.clients.length-5} autre(s) client(s) valide(s).</p>}</>}
     {modal.result.errors.length>0&&<><h3>Enregistrements non importés</h3><p>Ces erreurs ne seront pas corrigées automatiquement. Vous pouvez annuler pour corriger le CSV, ou importer uniquement les clients valides.</p><ul>{modal.result.errors.slice(0,shown).map((message,index)=><li key={index}>{message}</li>)}</ul>{shown<modal.result.errors.length&&<button className="btn secondary" disabled={busy} onClick={()=>setShown(value=>value+25)}>Voir les erreurs suivantes</button>}</>}
     {!modal.result.clients.length&&<p>Aucun nouveau client valide à ajouter. Vous pouvez fermer cet aperçu et choisir un autre fichier.</p>}
     <div className="row"><button className="btn secondary" disabled={busy} onClick={close}>Annuler</button><button className="btn primary" disabled={busy||!modal.result.clients.length} onClick={()=>run(async()=>{await save({...modal.base,clients:[...modal.base.clients,...modal.result.clients]});done(`${modal.result.clients.length} client(s) importé(s). ${modal.result.duplicates} doublon(s) ignoré(s).`)})}>{busy?'Import en cours…':`Importer ${modal.result.clients.length} client(s) valide(s)`}</button></div>
    </>}
    {modal.type==='erase'&&<form className="flow" onSubmit={event=>{event.preventDefault();run(async()=>{
     if(erase!=='EFFACER')throw Error('Saisissez EFFACER pour confirmer.');
     await save({...initialState(),revision:modal.base.revision});done('Toutes les données locales ont été effacées.');
    })}}>
     <p><strong>{modal.base.clients.length} client(s), {modal.base.parcels.length} envoi(s) et l’adresse d’expéditeur seront supprimés.</strong> Le compteur sera réinitialisé. Cette action est irréversible sans une sauvegarde existante.</p>
     <label className="field"><span>Saisissez EFFACER pour confirmer</span><input value={erase} onChange={event=>setErase(event.target.value)} autoComplete="off" spellCheck={false} required pattern="EFFACER" disabled={busy}/></label>
     <div className="row"><button type="button" className="btn secondary" disabled={busy} onClick={close}>Annuler</button><button type="submit" className="btn danger" disabled={busy||erase!=='EFFACER'}>{busy?'Effacement en cours…':'Confirmer l’effacement définitif'}</button></div>
    </form>}
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Veuillez patienter pendant le traitement. Ne fermez pas l’application.</p>}
   </div>
  </Dialog>}
 </>;
}
