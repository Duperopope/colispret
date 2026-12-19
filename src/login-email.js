// A form preference, NOT a trusted-device credential or an authentication session.
// It contains only the address the user explicitly chose to prefill on this browser.
export const emailPreferenceLimit=30*24*60*60*1000;
const key='colispret:team:login-email:1';
const isEmail=value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export function forgetLoginEmail(){
 try{localStorage.removeItem(key);}catch{}
}

export function readLoginEmail(){
 try{
  const raw=localStorage.getItem(key);
  if(!raw)return '';
  const value=JSON.parse(raw),now=Date.now();
  if(!isEmail(value?.email)||!Number.isSafeInteger(value.expires)||value.expires<=now||
   value.expires>now+emailPreferenceLimit)throw Error();
  return value.email;
 }catch{forgetLoginEmail();return '';}
}

export function saveLoginEmail(value,remember){
 const email=typeof value==='string'?value.trim():'';
 if(!remember||!isEmail(email)){forgetLoginEmail();return;}
 try{localStorage.setItem(key,JSON.stringify({email,expires:Date.now()+emailPreferenceLimit}));}
 catch{forgetLoginEmail();}
}
