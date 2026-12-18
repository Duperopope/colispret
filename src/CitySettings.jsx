import {useTeamText} from './TeamLanguage';
import {useId,useMemo,useState} from 'react';
import {cityColor,cityKey,inkFor,validateCityColors} from './labels';
import './labels.css';

function cityTitle(key){
 return key.replace(/(^|\s)\p{L}/gu,letter=>letter.toLocaleUpperCase('fr'));
}

export function CitySettings({colors={},destinations=[],onSave}){
 const tx=useTeamText();
 const id=useId();
 const [city,setCity]=useState(''),[selection,setSelection]=useState(null),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[limit,setLimit]=useState(12);
 const known=useMemo(()=>{
  const values=new Map(Object.keys(colors).map(key=>[key,cityTitle(key)]));
  for(const name of destinations)if(typeof name==='string'&&cityKey(name))values.set(cityKey(name),name);
  return [...values].sort((a,b)=>a[1].localeCompare(b[1],'fr'));
 },[colors,destinations]);
 const key=cityKey(city), override=Object.hasOwn(colors,key)?colors[key]:null;
 const color=selection?.key===key?selection.color:cityColor(city,colors);
 const filtered=known.filter(([name])=>name.includes(key));
 function choose(name){setCity(name);setSelection(null);setNotice('');setError('');setLimit(12)}
 async function save(next){
  if(!key||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   validateCityColors({[city]:next??color});
   await onSave({city:key,color:next,expectedColor:selection?.key===key?selection.expectedColor:override});
   setSelection(null);
   setNotice(next?'Couleur enregistrée pour '+city+'.':'Couleur automatique rétablie pour '+city+'.');
  }catch(e){setError(e.message||'La couleur n’a pas pu être enregistrée.');setSelection(null)}
  finally{setBusy(false)}
 }
 return <section className="cp-city-settings" aria-labelledby={id+'-heading'}>
  <h2 id={id+'-heading'}>{tx("Couleurs de tri par ville")}</h2>
  <p>{tx("Cette couleur apparaît sur la bande verticale des étiquettes. Elle s’applique aussi aux réimpressions. Sans réglage, la ville garde une couleur automatique.")}</p>
  <form onSubmit={event=>{event.preventDefault();void save(color)}}>
   <fieldset disabled={busy}>
    <label htmlFor={id+'-city'}>{tx("Chercher ou ajouter une ville")}</label>
    <input id={id+'-city'} value={city} placeholder={tx("Ex. Fès")} maxLength={40} onChange={event=>choose(event.target.value)} />
    {key&&<div className="cp-city-edit">
     <strong className="cp-city-swatch" dir="auto" style={{backgroundColor:color,color:inkFor(color)}}>{city}</strong>
     <label>{tx("Couleur de la bande")+' '}<input type="color" value={color}
      onChange={event=>setSelection({key,color:event.target.value,expectedColor:selection?.key===key?selection.expectedColor:override})}/></label>
     <button className="btn primary" disabled={color===override}>{tx("Enregistrer la couleur")}</button>
     {override&&<button type="button" className="btn secondary" onClick={()=>void save(null)}>{tx("Rétablir la couleur automatique")}</button>}
    </div>}
    {!!filtered.length&&<div className="cp-city-list">
     <ul aria-label={tx("Villes connues")}>{filtered.slice(0,limit).map(([k,name])=>{
      const selected=Object.hasOwn(colors,k);
      return <li key={k}><button type="button" className="btn secondary" onClick={()=>choose(name)}>
       <span className="cp-city-dot" style={{backgroundColor:cityColor(name,colors)}} aria-hidden="true"/><span dir="auto">{name}</span><small>{selected?tx("Personnalisée"):tx("Automatique")}</small>
      </button></li>;
     })}</ul>
     {filtered.length>limit&&<button type="button" className="btn secondary" onClick={()=>setLimit(limit+12)}>{tx("Voir plus de villes (")}{filtered.length-limit})</button>}
    </div>}
   </fieldset>
  </form>
  {notice&&<p role="status">{tx(notice)}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
 </section>;
}
