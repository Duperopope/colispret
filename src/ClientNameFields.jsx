import {useTeamText} from './TeamLanguage';
import {useEffect,useRef} from 'react';
import {clientName} from './client-names.js';

export function ClientNameFields({prefix='customer',value,onChange}) {
 const tx=useTeamText();
 const single=value._single??(!!value.name&&value.firstName===undefined&&value.lastName===undefined);
 const first=useRef(null);
 const full=clientName(value).name;
 const tooLong=full.length>64;
 useEffect(()=>{first.current?.setCustomValidity(tooLong?tx('Le nom et le prénom ensemble ne doivent pas dépasser 64 caractères.'):'');},[tooLong,single,tx]);
 function change(key,text){
  const next={...value,[key]:text};
  onChange({...next,name:clientName(next).name});
 }
 function toggle(){
  if(single){
   onChange({...value,_single:false,_previous:value.name??'',name:'',firstName:'',lastName:''});
  }else{
   const {firstName,lastName,_previous,...rest}=value;
   onChange({...rest,_single:true,name:_previous??full});
  }
 }
 return <div className="cp-client-name">
  {single?<label className="field">{tx("Nom complet ou raison sociale")}<input required name={prefix+'.name'} maxLength={64} pattern=".*\S.*" value={value.name??''} onChange={e=>onChange({...value,name:e.target.value})}/>
  </label>:<>
   {value._previous&&<small>{tx("Nom enregistré :")+' '}{value._previous}</small>}
   <div className="cp-name-pair">
    {['lastName','firstName'].map(key=><label key={key} className="field">{key==='lastName'?tx("Nom"):tx("Prénom")}
     <input ref={key==='firstName'?first:null} required name={prefix+'.'+key} pattern=".*\S.*" maxLength={62}
      autoComplete="off" value={value[key]??''} onChange={e=>change(key,e.target.value)}/>
    </label>)}
   </div>
   <input type="hidden" name={prefix+'.name'} value={full}/>
   {tooLong&&<small role="alert">{tx("Nom et prénom : 64 caractères maximum, espace compris.")}</small>}
  </>}
  <button type="button" className="cp-name-toggle" onClick={toggle}>{single?tx("Séparer nom et prénom"):value._previous?tx("Reprendre le nom enregistré"):tx("Entreprise ou nom unique")}</button>
 </div>;
}
