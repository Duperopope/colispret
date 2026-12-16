import {cityColor,cityKey,handlingLabels,inkFor} from './labels';
import './labels.css';

export function LabelOptions({city='',colors={},setColors,handling=[],setHandling}){
 const key=cityKey(city), color=cityColor(city,colors);
 return <fieldset className="cp-options">
  <legend>Étiquette de tri</legend>
  <div className="cp-markers">
   {Object.entries(handlingLabels).map(([code,title])=>
    <label key={code}><input type="checkbox" checked={handling.includes(code)}
     onChange={event=>setHandling(event.target.checked?[...handling,code]:handling.filter(item=>item!==code))}/>{title}</label>)}
  </div>
  {key?<><div className="cp-sort">
    <strong dir="auto" style={{backgroundColor:color,color:inkFor(color)}}>{city}</strong>
    <label>Couleur de la ville<input type="color" value={color}
      onChange={event=>setColors({...colors,[key]:event.target.value})}/></label>
   </div>
   <small>Cette couleur s’appliquera à tous les colis de cette ville dès l’enregistrement, y compris en réimpression.</small>
  </>:<small>Indiquez la ville du destinataire pour choisir sa couleur de tri.</small>}
 </fieldset>
}
