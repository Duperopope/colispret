import {useEffect,useState} from 'react'
import {TariffQuote} from './TariffQuote.jsx';
import {useTeamText} from './TeamLanguage';
import {cloudRPC} from './cloud.js'
import {moneyToMinor,tariffCityKey} from './pricing.js'

const directions={'FR-MA':'France → Maroc','MA-FR':'Maroc → France'}
const empty={agentId:'',direction:'FR-MA',currency:'EUR',city:'',rate:'',minimum:'',minimumMode:'',active:true}
const format=amount=>`${Math.floor(amount/100)},${String(amount%100).padStart(2,'0')}`
const cleanError=e=>e?.code==='40001'?'Cette règle a changé. Rechargez la grille avant de modifier à nouveau.':
 e?.code==='23505'?'Une règle active existe déjà pour ce bureau, cette destination et cet agent.':
 e?.code==='42501'?'Connectez-vous avec un compte administrateur et validez la double authentification.':
 e?.message||'La grille n’a pas pu être chargée.'

export function tariffSaveArgs(officeId,draft){
 const rate=moneyToMinor(draft.rate),min=moneyToMinor(draft.minimum),city=draft.city.trim()?tariffCityKey(draft.city):null
 if(!officeId||rate===null||min===null||(draft.city.trim()&&!city)||!Object.hasOwn(directions,draft.direction)||
  !['EUR','MAD'].includes(draft.currency)||!['per_parcel','per_deposit'].includes(draft.minimumMode)||typeof draft.active!=='boolean'||
  (draft.id&&(!Number.isSafeInteger(draft.revision)||draft.revision<1))||(!draft.id&&!draft.active)){
  throw new Error('Choisissez le bureau et saisissez le montant par kilo et le minimum avec deux décimales au plus.')
 }
 return {
  p_site_id:officeId,p_direction:draft.direction,p_currency:draft.currency,p_rate_minor_per_kg:rate,p_minimum_minor:min,p_minimum_mode:draft.minimumMode,
  p_city:city,p_agent_id:draft.agentId||null,p_active:draft.active,
  ...(draft.id?{p_id:draft.id,p_expected_revision:draft.revision}:{})
 }
}

function fromRule(rule){
 return {id:rule.id,revision:rule.revision,agentId:rule.agentId??'',city:rule.city??'',direction:rule.direction,
  currency:rule.currency,rate:format(rule.rateMinorPerKg),minimum:format(rule.minimumMinor),minimumMode:rule.minimumMode,active:rule.active}
}

// Mount only on the administrator settings page after MFA. The database is
// the permission boundary; this adapter never writes until explicit submit.
export function TariffAdmin({rpc=cloudRPC}){
 const tx=useTeamText();
 const [mode,setMode]=useState('rules');
 const [team,setTeam]=useState(null),[officeId,setOffice]=useState(''),[rules,setRules]=useState(null)
 const [draft,setDraft]=useState(empty),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false)
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[reload,setReload]=useState(0)
 const offices=(team?.sites??[]).filter(s=>['agency','both'].includes(s.kind))
 const selectedOffice=offices.find(s=>s.id===officeId);
 const operators=(team?.operators??[]).filter(a=>a.site_id===officeId&&a.role==='agency'&&a.active)
 const labelAgent=id=>{
  const a=team?.operators?.find(a=>a.user_id===id)
  return [a?.operator_id,[a?.first_name,a?.last_name].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || id
 }
 useEffect(()=>{
  let disposed=false
  setBusy(true);setError('');setTeam(null)
  Promise.resolve().then(()=>rpc('cp_admin_team')).then(result=>{if(!disposed)setTeam(result)})
   .catch(error=>{if(!disposed)setError(cleanError(error))})
   .finally(()=>{if(!disposed)setBusy(false)})
  return ()=>{disposed=true}
 },[rpc])
 useEffect(()=>{
  let disposed=false
  setRules(null)
  if(officeId)Promise.resolve().then(()=>rpc('cp_pricing_admin_list',{p_site_id:officeId})).then(result=>{
   if(!disposed)setRules(Array.isArray(result)?result:[])
  }).catch(error=>{if(!disposed)setError(cleanError(error))})
  return ()=>{disposed=true}
 },[rpc,officeId,reload])
 function selectOffice(id){setOffice(id);setRules(null);setDraft(empty);setError('');setMessage('')}
 function reset(){setDraft(empty);setError('');setMessage('')}
 function patch(key,value){setDraft(previous=>({...previous,[key]:value}));setMessage('')}
 function refresh(){reset();setRules(null);setReload(n=>n+1)}
 async function save(e){
  e.preventDefault()
  if(saving||!officeId||rules===null)return
  setSaving(true);setError('');setMessage('')
  try{
   const next=await rpc('cp_pricing_admin_save',tariffSaveArgs(officeId,draft))
   if(!next?.id||!Number.isSafeInteger(next.revision))throw new Error('Impossible de confirmer la mise à jour. Rechargez la grille.')
   setRules(previous=>[...(previous??[]).filter(r=>r.id!==next.id),next])
   setDraft(fromRule(next));setMessage('Règle enregistrée.')
  }catch(error){setError(cleanError(error))}
  finally{setSaving(false)}
 }
 return <section className="flow" aria-label={tx('Administration des tarifs')}>
  <h2>{tx('Tarifs de transport')}</h2>
  <p>{tx('Les montants sont estimés dans la devise de la règle, sans conversion. La grille sert aux estimations : elle ne crée pas de facture.')}</p>
  {busy&&<p role="status">{tx('Chargement des bureaux…')}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
  {message&&<p role="status">{tx(message)}</p>}
  {offices.length>0&&<div className="row" role="group" aria-label={tx('Tarifs et devis')}>
   <button type="button" className={'btn '+(mode==='rules'?'primary':'secondary')} aria-pressed={mode==='rules'} disabled={saving} onClick={()=>setMode('rules')}>{tx('Grille de tarifs')}</button>
   <button type="button" className={'btn '+(mode==='quote'?'primary':'secondary')} aria-pressed={mode==='quote'} disabled={saving} onClick={()=>setMode('quote')}>{tx('Préparer un devis')}</button>
  </div>}
  {team&&<>
   <label className="field"><span>{tx('Bureau de départ')}</span><select value={officeId} disabled={saving} onChange={e=>selectOffice(e.target.value)}>
    <option value="">{tx('Choisir un bureau')}</option>
    {offices.map(s=><option key={s.id} value={s.id}>{s.name}{!s.active?' (archivé)':''}</option>)}
   </select></label>
   {!offices.length&&<p>{tx('Aucun bureau de départ configuré.')}</p>}
  </>}
  {officeId&&<button type="button" className="btn secondary" onClick={refresh} disabled={saving}>{tx('Recharger la grille')}</button>}
  {officeId&&rules===null&&!error&&<p role="status">{tx('Chargement des tarifs…')}</p>}
  {mode==='quote'&&!officeId&&offices.length>0&&<p className="hint">{tx('Choisissez un bureau actif pour préparer un devis.')}</p>}
  {mode==='quote'&&rules!==null&&selectedOffice&&<TariffQuote key={officeId} office={selectedOffice} operators={operators} rules={rules} directions={directions}/>}
  {mode==='rules'&&rules!==null&&<>
   {rules.length?<ul className="records">{rules.map(rule=><li className="record" key={rule.id}>
    <span>{tx(directions[rule.direction])} · {rule.city??tx('Toutes les villes')} · {rule.agentId?labelAgent(rule.agentId):tx('Tarif du bureau')} · {format(rule.rateMinorPerKg)} {rule.currency}/kg · {tx('minimum')} {format(rule.minimumMinor)} {rule.currency} · {rule.active?tx('Actif'):tx('Inactif')} · {tx(rule.minimumMode==='per_deposit'?'Par bon de dépôt':'Par colis')}</span>
    <button className="btn secondary" type="button" disabled={saving} onClick={()=>{setDraft(fromRule(rule));setError('');setMessage('')}}>{tx('Modifier')}</button>
   </li>)}</ul>:<p>{tx('Aucun tarif défini pour ce bureau.')}</p>}
   {draft.id&&<button type="button" className="btn secondary" onClick={reset} disabled={saving}>{tx('Nouvelle règle')}</button>}
   {(draft.id||offices.find(s=>s.id===officeId)?.active)&&<form onSubmit={save} className="flow">
    <h3>{draft.id?tx('Modifier la règle'):tx('Ajouter une règle')}</h3>
    <fieldset className="flow" disabled={saving}>
     <label className="field"><span>{tx('Sens du transport')}</span><select value={draft.direction} onChange={e=>patch('direction',e.target.value)}>
      {Object.entries(directions).map(([v,name])=><option key={v} value={v}>{tx(name)}</option>)}
     </select></label>
     <label className="field"><span>{tx('Ville de destination')}</span><input value={draft.city} maxLength={100} onChange={e=>patch('city',e.target.value)} placeholder={tx('Vide : toutes les villes')}/></label>
     <label className="field"><span>{tx('Agent')}</span><select aria-label={tx('Agent')} value={draft.agentId} onChange={e=>patch('agentId',e.target.value)}>
      <option value="">{tx('Tarif du bureau')}</option>
      {draft.agentId&&!operators.some(a=>a.user_id===draft.agentId)&&<option value={draft.agentId}>{labelAgent(draft.agentId)} (ancienne affectation)</option>}
      {operators.map(a=><option key={a.user_id} value={a.user_id}>{labelAgent(a.user_id)}</option>)}
     </select></label>
     <label className="field"><span>{tx('Devise')}</span><select value={draft.currency} onChange={e=>patch('currency',e.target.value)}><option value="EUR">EUR</option><option value="MAD">MAD</option></select></label>
     <label className="field"><span>{tx('Montant par kilo')} ({draft.currency})</span><input value={draft.rate} onChange={e=>patch('rate',e.target.value)} inputMode="decimal" maxLength={12} required/></label>
     <label className="field"><span>{tx('Montant minimum')} ({draft.currency})</span><input value={draft.minimum} onChange={e=>patch('minimum',e.target.value)} inputMode="decimal" maxLength={12} required/></label>
     <label className="field"><span>{tx("Appliquer le minimum")}</span><select value={draft.minimumMode} required onChange={e=>patch('minimumMode',e.target.value)}>
      <option value="">{tx("Choisir le calcul du minimum")}</option><option value="per_parcel">{tx("Par colis")}</option><option value="per_deposit">{tx("Par bon de dépôt")}</option></select></label>
     {draft.id&&<label><input type="checkbox" checked={draft.active} onChange={e=>patch('active',e.target.checked)}/> {tx('Règle active')}</label>}
     {draft.id&&!draft.active&&<p>{tx('Cette règle ne sera plus utilisée pour les nouvelles estimations après enregistrement.')}</p>}
     <button className="btn primary" disabled={saving}>{saving?tx('Enregistrement…'):tx('Enregistrer la règle')}</button>
    </fieldset>
   </form>}
  </>}
 </section>
}
