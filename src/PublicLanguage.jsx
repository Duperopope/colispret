import {createContext,useContext,useState,useEffect} from 'react';
import {CountryFlag} from './CountryFlag';
import {readLanguage,saveLanguage,wordsFor} from './public-language.js';

const Context=createContext(null);
export const usePublicLanguage=()=>useContext(Context);
export function PublicLanguage({children}){
 const [{language,suggested},set]=useState(readLanguage);
 const change=value=>{saveLanguage(value);set({language:value,suggested:false});};
 const dir=language==='ary'?'rtl':'ltr';
 useEffect(()=>{document.documentElement.lang=language==='ary'?'ary-MA':'fr';},[language]);
 return <Context.Provider value={{language,dir,suggested,t:wordsFor(language),change}}>{children}</Context.Provider>;
}
export function LanguageSwitch({compact=false}={}){
 const {language,change,t}=usePublicLanguage();
 if(compact)return <label className="tg-ess-language">
  <CountryFlag country={language==='fr'?'FR':'MA'}/>
  <select value={language} aria-label={t.siteLanguage} onChange={event=>change(event.target.value)}>
   <option value="fr" lang="fr">FR</option>
   <option value="ary" lang="ary-MA">الدارجة</option>
  </select>
 </label>;
 return <div className="tg-lang" role="group" aria-label="Langue / اللغة" dir="ltr">
  <button type="button" lang="fr" aria-label="Français" aria-pressed={language==='fr'} onClick={()=>change('fr')}>
   <CountryFlag country="FR"/><span className="tg-lang-name">Français</span>
  </button>
  <button type="button" lang="ary-MA" aria-label="الدارجة المغربية" aria-pressed={language==='ary'} onClick={()=>change('ary')}>
   <CountryFlag country="MA"/><span className="tg-lang-name">الدارجة</span>
  </button>
 </div>;
}
