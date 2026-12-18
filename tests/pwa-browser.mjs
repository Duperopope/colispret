// Real Chromium lifecycle using a disposable static fixture, never the shared dist.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {chromium} from 'playwright';
const root=resolve(import.meta.dirname,'..');
const dir=await mkdtemp(join(tmpdir(),'colispret-browser-pwa-'));
const exec=promisify(execFile);
let browser,server;
try{
 await mkdir(join(dir,'assets'));
 for(const name of ['logo.svg','logo-mascotte.svg','icon-192.png','icon-512.png','parcel.svg','manifest.webmanifest','install-ready.js'])await writeFile(join(dir,name),await readFile(join(root,'public',name)));
 // Retain the real CSP and metadata, substituting only a tiny test entrypoint.
 const html=(await readFile(join(root,'index.html'),'utf8')).replace('%BASE_URL%','/colispret/').replace('src="/src/main.jsx"','src="/colispret/assets/app.js"').replaceAll('href="/manifest.webmanifest"','href="/colispret/manifest.webmanifest"').replaceAll('href="/logo.svg"','href="/colispret/logo.svg"').replaceAll('href="/icon-192.png"','href="/colispret/icon-192.png"').replaceAll('src="/logo-mascotte.svg"','src="/colispret/logo-mascotte.svg"');
 const pathFor=version=>`/colispret/assets/app-${version}.js`;
 const installShell=async(version)=>{
  await writeFile(join(dir,'index.html'),html.replace('/colispret/assets/app.js',pathFor(version)));
  await writeFile(join(dir,'assets',`app-${version}.js`),
   `window.fixtureVersion=${version};navigator.serviceWorker.register('/colispret/sw.js',{scope:'/colispret/',updateViaCache:'none'});`);
 };
 await installShell(1);
 await writeFile(join(dir,'private.json'),'not a public shell asset');
 // Start with a worker matching the deployed legacy behavior: cache-first and
 // no early activation. Keep it in control while publishing the fixed worker.
 const oldAssets=['/colispret/index.html',pathFor(1)];
 await writeFile(join(dir,'sw.js'),`const c='colispret-shell-v1-legacy';
 self.addEventListener('install',e=>e.waitUntil(caches.open(c).then(cache=>cache.addAll(${JSON.stringify(oldAssets)}))));
 self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
 self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.origin!==self.location.origin||u.search)return;
  if(e.request.mode==='navigate'&&u.pathname==='/colispret/')e.respondWith(caches.open(c).then(cache=>cache.match('/colispret/index.html')));
  else if(${JSON.stringify(oldAssets)}.includes(u.pathname))e.respondWith(caches.open(c).then(cache=>cache.match(u.pathname)));
 });`);
 let serveOldHtml=false, freshRequests=0;
 const mime={'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  if(!url.pathname.startsWith('/colispret/')){res.writeHead(404).end();return;}
  if(url.searchParams.has('shell'))freshRequests++;
  const relative=decodeURIComponent(url.pathname.slice('/colispret/'.length))||'index.html';
  if(relative.split('/').includes('..')){res.writeHead(400).end();return;}
  try{const content=serveOldHtml&&relative==='index.html'&&!url.search?html.replace('/colispret/assets/app.js',pathFor(1)):await readFile(join(dir,relative));res.writeHead(200,{'content-type':mime[extname(relative)]||'application/octet-stream','cache-control':'no-store'}).end(content);}catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch();const context=await browser.newContext({locale:'fr-FR',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{window.cspIssues=[];document.addEventListener('securitypolicyviolation',event=>window.cspIssues.push(event.violatedDirective));});
 await page.goto(origin+'/colispret/');
 await page.waitForFunction(()=>navigator.serviceWorker.controller);
 assert.equal(await page.evaluate(()=>window.fixtureVersion),1);
 assert.deepEqual(await page.evaluate(()=>window.cspIssues),[],'CSP permits local modules and JSON-LD');
 await page.evaluate(async()=>{await caches.open('neighbor-app-cache');await fetch('/colispret/private.json');await fetch('/colispret/?recipient=PRIVATE');});
 const keys=await page.evaluate(async()=>{const cache=await caches.open((await caches.keys()).find(key=>key.startsWith('colispret-shell-v1-')));return (await cache.keys()).map(request=>request.url);});
 assert(!keys.some(key=>key.includes('private.json')||key.includes('?')));
 await context.setOffline(true);
 await page.reload({waitUntil:'load'});await page.waitForFunction(()=>window.fixtureVersion===1);
 assert.equal(await page.evaluate(async()=>{try{await fetch('/colispret/private.json');return 'unexpected cache';}catch{return 'offline';}}),'offline');
 await context.setOffline(false);
 await page.evaluate(()=>{window.unsavedForm='colis en cours';localStorage.setItem('test-keep','fiche locale');});
 const second=await context.newPage();await second.goto(origin+'/colispret/');
 assert.equal(await second.evaluate(()=>window.fixtureVersion),1);
 await installShell(2);
 await exec(process.execPath,[join(root,'tools/pwa.mjs'),dir]);
 await page.evaluate(async()=>{
  const ready=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  const registration=await navigator.serviceWorker.getRegistration();
  await registration.update();
  await ready;
 });
 await page.waitForFunction(async()=>navigator.serviceWorker.controller?.state==='activated'&&!(await caches.keys()).includes('colispret-shell-v1-legacy'));
 assert.equal(await page.evaluate(()=>window.fixtureVersion),1,'Open tab is not refreshed automatically');
 assert.equal(await page.evaluate(()=>window.unsavedForm),'colis en cours');
 assert.equal(await second.evaluate(()=>window.fixtureVersion),1,'Second open tab stays intact');
 assert((await page.evaluate(()=>caches.keys())).includes('neighbor-app-cache'));
 assert.equal(await page.evaluate(()=>localStorage.getItem('test-keep')),'fiche locale');
 serveOldHtml=true;
 await page.reload({waitUntil:'load'});assert.equal(await page.evaluate(()=>window.fixtureVersion),2,`Fresh requests: ${freshRequests}. Refresh prefers the live release, not the legacy cache`);
 assert(freshRequests>0);
 assert.equal(page.url(),origin+'/colispret/','Internal cache buster is not shown in the address bar');
 // A new HTML release can be seen even before its next service worker is active.
 await installShell(3);
 await page.reload({waitUntil:'load'});assert.equal(await page.evaluate(()=>window.fixtureVersion),3);
 await context.setOffline(true);
 await page.reload({waitUntil:'load'});assert.equal(await page.evaluate(()=>window.fixtureVersion),2,'Offline fallback keeps matching HTML and assets from release 2');
 assert.deepEqual(errors,[]);
 console.log('PASS Chromium mobile: legacy worker upgraded with two tabs open; online reload prefers new release; offline fallback and local data preserved');
 await context.close();
}finally{
 if(browser)await browser.close();
 if(server)await new Promise(resolve=>server.close(resolve));
 await rm(dir,{recursive:true,force:true});
}
