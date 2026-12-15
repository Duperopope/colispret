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
 for(const name of ['logo.svg','icon-192.png','icon-512.png','parcel.svg','manifest.webmanifest'])await writeFile(join(dir,name),await readFile(join(root,'public',name)));
 // Retain the real CSP and metadata, substituting only a tiny test entrypoint.
 const html=(await readFile(join(root,'index.html'),'utf8')).replace('src="/src/main.jsx"','src="/colispret/assets/app.js"').replaceAll('href="/manifest.webmanifest"','href="/colispret/manifest.webmanifest"').replaceAll('href="/logo.svg"','href="/colispret/logo.svg"').replaceAll('href="/icon-192.png"','href="/colispret/icon-192.png"').replaceAll('src="/logo.svg"','src="/colispret/logo.svg"');
 await writeFile(join(dir,'index.html'),html);
 const entry=version=>`window.fixtureVersion=${version};navigator.serviceWorker.register('/colispret/sw.js',{scope:'/colispret/'});`;
 await writeFile(join(dir,'assets/app.js'),entry(1));
 await writeFile(join(dir,'private.json'),'not a public shell asset');
 await exec(process.execPath,[join(root,'tools/pwa.mjs'),dir]);
 const mime={'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  if(!url.pathname.startsWith('/colispret/')){res.writeHead(404).end();return;}
  const relative=decodeURIComponent(url.pathname.slice('/colispret/'.length))||'index.html';
  if(relative.split('/').includes('..')){res.writeHead(400).end();return;}
  try{const content=await readFile(join(dir,relative));res.writeHead(200,{'content-type':mime[extname(relative)]||'application/octet-stream','cache-control':'no-store'}).end(content);}catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch();const context=await browser.newContext({locale:'fr-FR'});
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
 await writeFile(join(dir,'assets/app.js'),entry(2));
 await exec(process.execPath,[join(root,'tools/pwa.mjs'),dir]);
 await page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update();});
 await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 assert.equal(await page.evaluate(()=>window.fixtureVersion),1,'Open app stays on its version');
 assert((await page.evaluate(()=>caches.keys())).includes('neighbor-app-cache'));
 await page.reload({waitUntil:'load'});assert.equal(await page.evaluate(()=>window.fixtureVersion),1,'Waiting update does not replace active shell');
 assert.deepEqual(errors,[]);
 console.log('PASS Chromium: CSP, offline shell, personal/query URLs excluded, update waits, neighbor cache preserved');
 await context.close();
}finally{
 if(browser)await browser.close();
 if(server)await new Promise(resolve=>server.close(resolve));
 await rm(dir,{recursive:true,force:true});
}
