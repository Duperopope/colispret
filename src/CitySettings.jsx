import {useTeamText} from './TeamLanguage';
import {useId,useMemo,useState} from 'react';
import {Check,Palette} from 'lucide-react';
import {Dialog} from './common';
import {usePublicLanguage} from './PublicLanguage';
import {cityPalette,customCityColor,paletteFamilies} from './city-palette';
import {cityColor,cityKey,inkFor,validateCityColors} from './labels';
import './labels.css';

function cityTitle(key){
 return key.replace(/(^|\s)\p{L}/gu,letter=>letter.toLocaleUpperCase('fr'));
}

export function CitySettings({colors={},destinations=[],onSave}){
 const tx=useTeamText();
 const id=useId(), language=usePublicLanguage()?.language||'fr';
 const [paletteOpen,setPaletteOpen]=useState(false),[custom,setCustom]=useState(''),[family,setFamily]=useState('all');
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
 const parsed=customCityColor(custom);
 const swatches=family==='all'?cityPalette:cityPalette.filter(item=>item[3]===family);
 function pick(hex){
  setSelection({key,color:hex,expectedColor:selection?.key===key?selection.expectedColor:override});
  setPaletteOpen(false);
  setNotice('');setError('');
 }
 async function save(next){
  if(!key||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   validateCityColors({[city]:next??color});
   await onSave({city:key,color:next,expectedColor:selection?.key===key?selection.expectedColor:override});
   setSelection(null);
   setNotice({key:next?'Couleur enregistrée pour':'Couleur automatique rétablie pour',city});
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
     <button type="button" className="btn secondary cp-open-city-palette" aria-haspopup="dialog"
      onClick={()=>{setCustom(color);setFamily('all');setPaletteOpen(true)}}><Palette size={18} aria-hidden="true"/>{tx("Choisir une couleur")}</button>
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
  {paletteOpen&&<Dialog title={tx("Choisir une couleur")} wide close={()=>setPaletteOpen(false)}>
   <div className="body cp-city-palette">
    <label className="cp-city-family" htmlFor={id+'-family'}>
     <span>{tx("Famille de couleurs")}</span>
     <select id={id+'-family'} value={family} onChange={event=>setFamily(event.target.value)}>
      <option value="all">{tx("Toutes les couleurs")} ({cityPalette.length})</option>
      {paletteFamilies.map(([key,fr,ary])=><option key={key} value={key}>{language==='ary'?ary:fr}</option>)}
     </select>
    </label>
    <div key={family} className="cp-city-palette-grid" role="group" aria-label={tx("Palette de couleurs")} tabIndex={0}>
     {swatches.map(([hex,fr,ary])=>{
      const name=(language==='ary'?ary:fr)+' '+hex;
      return <button type="button" key={hex} data-city-color={hex} title={name} aria-label={name}
       aria-pressed={hex===color} style={{backgroundColor:hex,color:inkFor(hex)}} onClick={()=>pick(hex)}>
        {hex===color&&<Check size={23} strokeWidth={3} aria-hidden="true"/>}
      </button>;
     })}
    </div>
    <div className="cp-city-custom">
     <label htmlFor={id+'-custom'}>{tx("Couleur personnalisée")}</label>
     <div className="cp-city-custom-row">
      <input id={id+'-custom'} dir="ltr" spellCheck={false} autoComplete="off" maxLength={7}
       value={custom} placeholder="#286c59" onChange={event=>setCustom(event.target.value)}
       onKeyDown={event=>{if(event.key==='Enter'&&parsed){event.preventDefault();pick(parsed)}}} />
      <span className="cp-city-dot" style={{backgroundColor:parsed||color}} aria-hidden="true"/>
      <button type="button" className="btn secondary" disabled={!parsed} onClick={()=>pick(parsed)}>{tx("Utiliser cette couleur")}</button>
     </div>
    </div>
   </div>
  </Dialog>}
  {notice&&<p role="status">{tx(notice.key)+' '+notice.city+'.'}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
 </section>;
}
