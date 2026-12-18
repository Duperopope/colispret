import {useTeamText} from './TeamLanguage';
import {useId,useMemo,useState} from 'react';
import {Check,ChevronDown,Palette} from 'lucide-react';
import {Dialog} from './common';
import {usePublicLanguage} from './PublicLanguage';
import {cityPalette,customCityColor,nearestColorFamily,paletteFamilies} from './city-palette';
import {cityColor,cityKey,inkFor,validateCityColors} from './labels';
import './labels.css';

const beadColors=['#ed6379','#ec9460','#f0c23c','#72b369','#529bdf','#ab78d7','#9ba4ae'];
const localeName=(family,language)=>family[language==='ary'?2:1];
function shadeBrightness(hex){
 const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
 const linear=channels.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
}
const shadesByFamily=Object.fromEntries(paletteFamilies.map(([id])=>[id,cityPalette.filter(item=>item[3]===id).sort((a,b)=>shadeBrightness(b[0])-shadeBrightness(a[0]))]));

function cityTitle(key){
 return key.replace(/(^|\s)\p{L}/gu,letter=>letter.toLocaleUpperCase('fr'));
}

export function CitySettings({colors={},destinations=[],onSave}){
 const tx=useTeamText();
 const id=useId(), language=usePublicLanguage()?.language||'fr';
 const [paletteOpen,setPaletteOpen]=useState(false),[custom,setCustom]=useState(''),[family,setFamily]=useState(paletteFamilies[0][0]);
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
 const swatches=shadesByFamily[family], familyIndex=paletteFamilies.findIndex(item=>item[0]===family);
 const familyTitle=localeName(paletteFamilies[familyIndex],language);
 function familyKeyDown(event,index){
  const key=event.key, step=language==='ary'?-1:1, size=paletteFamilies.length;
  const next=key==='Home'?0:key==='End'?size-1:key==='ArrowRight'?(index+step+size)%size:key==='ArrowLeft'?(index-step+size)%size:null;
  if(next===null)return;
  event.preventDefault();
  setFamily(paletteFamilies[next][0]);
  document.getElementById(id+'-family-'+next)?.focus();
 }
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
      onClick={()=>{setCustom(color);setFamily(nearestColorFamily(color));setPaletteOpen(true)}}><Palette size={18} aria-hidden="true"/>{tx("Choisir une couleur")}</button>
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
    <div className="cp-city-families" role="tablist" aria-label={tx("Famille de couleurs")}>
     {paletteFamilies.map((item,index)=>{
      const key=item[0],name=localeName(item,language);
      return <button type="button" key={key} role="tab" data-city-family={key} id={id+'-family-'+index}
       aria-selected={key===family} aria-controls={id+'-shades'} aria-label={name} title={name} tabIndex={key===family?0:-1}
       onKeyDown={event=>familyKeyDown(event,index)} onClick={()=>setFamily(key)}
       style={{'--family-color':beadColors[index]}}>
       <span aria-hidden="true"/>
      </button>;
     })}
    </div>
    <div className="cp-city-shades" role="tabpanel" id={id+'-shades'} aria-labelledby={id+'-family-'+familyIndex}>
     <div className="cp-city-palette-head">
      <strong>{familyTitle}</strong>
      <span className="cp-city-current" style={{backgroundColor:color,color:inkFor(color)}} dir="ltr">{color}</span>
     </div>
     <div className="cp-city-palette-grid" role="group" aria-label={tx("Palette de couleurs")}>
      {swatches.map(([hex,fr,ary])=>{
       const name=(language==='ary'?ary:fr)+' '+hex;
       return <button type="button" key={hex} data-city-color={hex} title={name} aria-label={name}
        aria-pressed={hex===color} style={{'--swatch':hex,color:inkFor(hex)}} onClick={()=>pick(hex)}>
        <span aria-hidden="true">{hex===color&&<Check size={18} strokeWidth={3}/>}</span>
       </button>;
      })}
     </div>
    </div>
    <details className="cp-city-custom">
     <summary><span>{tx("Couleur personnalisée")}</span><ChevronDown size={16} aria-hidden="true"/></summary>
     <label className="sr-only" htmlFor={id+'-custom'}>{tx("Couleur personnalisée")}</label>
     <div className="cp-city-custom-row">
      <input id={id+'-custom'} dir="ltr" spellCheck={false} autoComplete="off" maxLength={7}
       value={custom} placeholder="#286c59" onChange={event=>setCustom(event.target.value)}
       onKeyDown={event=>{if(event.key==='Enter'&&parsed){event.preventDefault();pick(parsed)}}} />
      <span className="cp-city-dot" style={{backgroundColor:parsed||color}} aria-hidden="true"/>
      <button type="button" className="btn secondary" disabled={!parsed} onClick={()=>pick(parsed)}>{tx("Utiliser cette couleur")}</button>
     </div>
    </details>
   </div>
  </Dialog>}
  {notice&&<p role="status">{tx(notice.key)+' '+notice.city+'.'}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
 </section>;
}
