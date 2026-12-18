import {readFile,readdir,writeFile,lstat} from 'node:fs/promises';
import {resolve,join,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';

// Only public build artifacts: never discover/cache application records or exports.
const out=resolve(process.argv[2]||'dist');
const base='/colispret/';
async function assets(dir){
  if(!(await lstat(dir)).isDirectory())throw Error('Expected regular assets directory: '+dir);
  const files=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isSymbolicLink())throw Error('Symbolic link in build assets: '+path);
    if(entry.isDirectory())files.push(...await assets(path));
    else if(entry.isFile()&&/\.(?:js|css|woff2?|ttf|otf|png|svg|webp|jpg|jpeg|avif)$/.test(entry.name))files.push(relative(out,path).split(sep).join('/'));
  }
  return files;
}
const files=[...new Set(['index.html','manifest.webmanifest','logo.svg','logo-mascotte.svg','icon-192.png','icon-512.png','parcel.svg','install-ready.js',...await assets(join(out,'assets'))])].sort();
const manifest=JSON.parse(await readFile(join(out,'manifest.webmanifest'),'utf8'));
if(manifest.id!==base||manifest.scope!==base||manifest.start_url!==base)throw Error('Unexpected ColisPrêt manifest scope or identity');
const hash=createHash('sha256').update(await readFile(new URL(import.meta.url)));
for(const file of files){
  if(!(await lstat(join(out,file))).isFile())throw Error('Expected regular public file: '+file);
  hash.update(file).update(await readFile(join(out,file)));
}
const version=hash.digest('hex').slice(0,20);
const source=`// Generated from public build files. No user records, QR payloads or remote services.
const PREFIX='colispret-shell-v1-';
const CACHE=PREFIX+${JSON.stringify(version)};
const URLS=${JSON.stringify(files.map(file=>base+file))};
const HOME=${JSON.stringify(base)};
const ENTRY=HOME+'index.html';
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const requests=URLS.map(path=>{
      const asset=new URL(path,self.location.origin);
      asset.searchParams.set('build',CACHE.slice(PREFIX.length));
      return new Request(asset.href,{cache:'reload',credentials:'omit',mode:'same-origin',redirect:'error'});
    });
    await cache.addAll(requests);
    // Canonicalize only the generated public build requests, never user URLs.
    for(let i=0;i<requests.length;i++){
      const saved=await cache.match(requests[i]);
      if(!saved)throw new Error('Public asset missing from precache');
      await cache.put(URLS[i],saved);
      await cache.delete(requests[i]);
    }
    // Switch routing only once the complete build is cached. Never reload open tabs.
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.search||request.headers.has('range'))return;
  const navigation=request.mode==='navigate'&&(url.pathname===HOME||url.pathname===ENTRY);
  if(!navigation&&!URLS.includes(url.pathname))return;
  // Exact allowlist only: never store requests/responses generated during use.
  if(navigation){
    event.respondWith((async()=>{
      try{
        const entry=new URL(ENTRY,self.location.origin);
        // GitHub Pages can keep the public HTML at a CDN edge for ten minutes.
        // Share a fresh URL across clients each minute without exposing user data.
        entry.searchParams.set('shell',Math.floor(Date.now()/60000).toString(36));
        const latest=await fetch(entry.href,{cache:'no-store',credentials:'omit',mode:'same-origin',redirect:'error'});
        if(latest.ok)return latest;
      }catch{}
      const cache=await caches.open(CACHE);
      return (await cache.match(ENTRY))||Response.error();
    })());
    return;
  }
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(url.pathname)).then(saved=>saved||fetch(request)));
});
`;
await writeFile(join(out,'sw.js'),source);
console.log(`ColisPrêt: ${files.length} public shell files, version ${version}`);
