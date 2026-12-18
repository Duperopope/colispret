// Entries for this app in the same tab, not a persistent "remember me" cookie. A different
// page sharing the GitHub Pages origin should not find plain credentials in
// sessionStorage. This cannot protect against scripts running inside this page.
const keyName='cpTeamKey', viewName='cpTeamView', record='colispret:team:1';
export const idleLimit=15*60*1000;
let deadline=0;
let appEntry=null;
export const idleRemaining=()=>Math.max(0,deadline-Date.now());
const keyFor=bytes=>crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);

export function clearTabSession(){
 deadline=0;appEntry=null;
 try{sessionStorage.removeItem(record);}catch{}
 try{
  if(history.state?.[keyName]){
   const state={...history.state};delete state[keyName];delete state[viewName];history.replaceState(state,'');
  }
 }catch{}
}

export function markActivity(){
 deadline=Date.now()+idleLimit;
 try{
  const raw=sessionStorage.getItem(record);
  if(raw)sessionStorage.setItem(record,JSON.stringify({...JSON.parse(raw),deadline}));
 }catch{} // A browser blocking storage can still use a live in-memory session.
}

export async function saveTabSession(session,isCurrent){
 try{
  const raw=history.state?.[keyName]??crypto.getRandomValues(new Uint8Array(32));
  const key=await keyFor(raw);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const {token,refresh,until,user:{id}}=session;
  const data=new TextEncoder().encode(JSON.stringify({token,refresh,until,id}));
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);
  if(!isCurrent()||!idleRemaining()||location.hash!=='#equipe')return;
  if(!history.state?.[keyName])history.replaceState({...history.state,[keyName]:raw},'');
  appEntry={[keyName]:raw,...(history.state?.[viewName]?{[viewName]:history.state[viewName]}:{})};
  sessionStorage.setItem(record,JSON.stringify({iv:[...iv],body:btoa(String.fromCharCode(...new Uint8Array(sealed))),deadline}));
 }catch{
  if(isCurrent())try{sessionStorage.removeItem(record);}catch{}
 }
}

export async function readTabSession(){
 try{
  const raw=history.state?.[keyName], stored=sessionStorage.getItem(record);
  if(!stored||!raw)return null;
  const {iv,body,deadline:expires}=JSON.parse(stored);
  if(!Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+idleLimit)throw Error();
  const key=await keyFor(raw),bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0));
  const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(iv)},key,bytes);
  const value=JSON.parse(new TextDecoder().decode(plaintext));
  if(![value.id,value.token,value.refresh].every(s=>typeof s==='string'&&s.length)||!Number.isFinite(value.until))throw Error();
  deadline=expires;
  appEntry={[keyName]:raw,...(history.state?.[viewName]?{[viewName]:history.state[viewName]}:{})};
  return {token:value.token,refresh:value.refresh,until:value.until,user:{id:value.id}};
 }catch{clearTabSession();return null;}
}

// A navigation hint in the same history entry as the session key. Never persist
// forms, names, tracking codes, photos, scan evidence or privileged workflow state.
export function readTabView(){
 try{
  const state=history.state;
  if(state?.[keyName]&&location.hash==='#equipe')return state[viewName]??null;
 }catch{}
 return null;
}
export function saveTabView(view){
 try{
  const state=history.state;
  if(!state?.[keyName]||location.hash!=='#equipe'||!idleRemaining()||state[viewName]===view)return;
  const next={...state};
  if(view)next[viewName]=view;else delete next[viewName];
  history.replaceState(next,'');
  appEntry={[keyName]:state[keyName],...(view?{[viewName]:view}:{})};
 }catch{} // No history access: normal navigation still works.
}

// Called only by the ColisPrêt shell on same-document navigation. Never copy
// the key from a different URL path or extend the idle deadline.
export function syncAppHistory(){
 try{
  if(!appEntry||!idleRemaining())return;
  const state={...history.state,...appEntry};
  if(!Object.hasOwn(appEntry,viewName))delete state[viewName];
  history.replaceState(state,'');
 }catch{}
}
