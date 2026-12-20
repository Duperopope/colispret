import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import vm from 'node:vm';
const exec=promisify(execFile);
const root=resolve(import.meta.dirname,'..');
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'colispret-pwa-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await mkdir(join(dir,'assets'));
 for(const name of ['logo.svg','logo-mascotte.svg','icon-192.png','icon-512.png','parcel.svg','manifest.webmanifest','install-ready.js'])await writeFile(join(dir,name),await readFile(join(root,'public',name)));
 await writeFile(join(dir,'index.html'),'<!doctype html><html lang="fr"><title>Fixture</title><body>ColisPrêt</body></html>');
 await writeFile(join(dir,'assets','app.js'),'console.log("fixture");');
 await writeFile(join(dir,'private.json'),'{"recipient":"Never cached"}');
 const generate=async()=>{await exec(process.execPath,[join(root,'tools/pwa.mjs'),dir]);return readFile(join(dir,'sw.js'),'utf8');};
 return {dir,generate};
}
test('shell version deterministic, content-sensitive, no data/export discovery',async t=>{
 const {dir,generate}=await fixture(t);const first=await generate();assert.equal(await generate(),first);
 await writeFile(join(dir,'private.json'),'{"recipient":"Changed"}');assert.equal(await generate(),first);
 await writeFile(join(dir,'assets','app.js'),'console.log("updated");');assert.notEqual(await generate(),first);
 assert(!first.includes('private.json'));assert(!first.includes('Never cached'));
});
test('rejects symlink assets and wrong manifest scope',async t=>{
 const {dir,generate}=await fixture(t);
 await symlink(join(dir,'private.json'),join(dir,'assets','leak.js'));await assert.rejects(generate);
 await rm(join(dir,'assets','leak.js'));
 await writeFile(join(dir,'manifest.webmanifest'),JSON.stringify({id:'/',scope:'/',start_url:'/'}));await assert.rejects(generate);
});
test('worker only handles exact public GETs, no queries/ranges/external requests; cleans its own caches only',async t=>{
 const {generate}=await fixture(t);const source=await generate();const handlers={},cacheNames=new Map([['neighbor-cache',new Map()],['colispret-shell-v1-old',new Map()]]);
 const precached=[];let claimed=0,skipped=0,network=0,down=false;
 const origin='https://example.test';
 const normalize=value=>new URL(typeof value==='string'?value:value.url,origin).href;
 const caches={keys:async()=>[...cacheNames.keys()],delete:async key=>cacheNames.delete(key),open:async name=>{
  if(!cacheNames.has(name))cacheNames.set(name,new Map());const entries=cacheNames.get(name);
  return {addAll:async requests=>{for(const request of requests){precached.push(request);entries.set(normalize(request),new Response('cached'));}},match:async key=>entries.get(normalize(key))?.clone(),put:async(key,value)=>{entries.set(normalize(key),value.clone());},delete:async key=>entries.delete(normalize(key))};
 }};
 class LocalRequest extends Request{constructor(url,options){super(normalize(url),options);}}
 vm.runInNewContext(source,{URL,Request:LocalRequest,caches,Response,fetch:async(url,options)=>{
  network++;assert.match(url,/\/colispret\/index\.html\?shell=[0-9a-z]+$/);
  assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');
  if(down)throw new TypeError('offline');
  return new Response('network');
 },self:{location:{origin},clients:{claim:async()=>{claimed++;}},addEventListener:(type,handler)=>{handlers[type]=handler;},skipWaiting:()=>{skipped++;}}});
 let pending;handlers.install({waitUntil:value=>{pending=value;}});await pending;
 assert(cacheNames.has('colispret-shell-v1-old'),'Installation must not delete active cache');
 assert.equal(skipped,1);
 assert(precached.every(request=>request.credentials==='omit'&&request.url.startsWith(origin+'/colispret/')&&new URL(request.url).searchParams.has('build')));
 assert(![...cacheNames.values()].flatMap(cache=>[...cache.keys()]).some(url=>url.includes('?')));
 handlers.activate({waitUntil:value=>{pending=value;}});await pending;
 assert(cacheNames.has('neighbor-cache'));assert(!cacheNames.has('colispret-shell-v1-old'));assert.equal(claimed,1);
 function fetchEvent(path,{method='GET',mode='cors',headers=new Headers()}={}){
  let response;handlers.fetch({request:{url:new URL(path,origin).href,method,mode,headers},respondWith:value=>{response=value;}});return response;
 }
 for(const [path,options] of [['/colispret/private.json',{}],['/colispret/?recipient=PRIVATE',{mode:'navigate'}],['/colispret/index.html?recipient=PRIVATE',{}],['/neighbor/',{mode:'navigate'}],['https://external.test/colispret/index.html',{}],['/colispret/index.html',{method:'POST'}],['/colispret/index.html',{headers:new Headers({Range:'bytes=0-4'})}]])assert.equal(fetchEvent(path,options),undefined,path);
 assert.equal(await (await fetchEvent('/colispret/',{mode:'navigate'})).text(),'network');
 assert.equal(await (await fetchEvent('/colispret/assets/app.js')).text(),'cached');assert.equal(network,1);
 down=true;
 assert.equal(await (await fetchEvent('/colispret/',{mode:'navigate'})).text(),'cached');assert.equal(network,2);
});
test('public metadata and CSP are explicit; no invented ratings',async()=>{
 const html=await readFile(join(root,'index.html'),'utf8');
 const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
 assert.equal(data.name,'ColisPrêt');assert.equal(data.url,'https://duperopope.github.io/colispret/');assert.equal(data.author.name,'Samir Medjaher');assert(!data.aggregateRating&&!data.review);
 assert(html.includes("script-src 'self'"));assert(html.includes("form-action 'none'"));assert(html.includes("connect-src 'self'"));assert(!html.includes("script-src 'self' 'unsafe-inline'"));
 assert.doesNotMatch(html,/Suivre un colis|Consultez le suivi de votre colis|votre numéro de suivi/i);
 assert(html.includes('<noscript>'));assert(html.includes('bon de dépôt'));assert(html.includes('/src/main.jsx'));
 const manifest=JSON.parse(await readFile(join(root,'public/manifest.webmanifest')));assert.doesNotMatch(manifest.description,/suivi public/i);assert.equal(manifest.id,'/colispret/');assert.equal(manifest.shortcuts[0].url,'/colispret/#equipe');
});
