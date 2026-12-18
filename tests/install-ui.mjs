import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const scenarios=[
 ['iPhone',devices['iPhone 13']],
 ['iPad mode bureau',{...devices['iPad Mini'],userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'}],
 ['Android',devices['Pixel 7']],
 ['Samsung Internet',{...devices['Pixel 7'],userAgent:devices['Pixel 7'].userAgent.replace('Chrome/','SamsungBrowser/27.0 Chrome/')}],
 ['Safari sur Mac',{userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'}],
 ['Edge',{userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0'}],
 ['Firefox',{userAgent:'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'}]
];
try{
 for(const [name,settings] of scenarios){
  const context=await browser.newContext({...settings,locale:'fr-FR'});
  const p=await context.newPage();
  await p.addInitScript((name)=>{
   Object.defineProperty(navigator,'install',{value:undefined,configurable:true});
   const platform=name==='iPad mode bureau'?'MacIntel':name==='Safari sur Mac'?'MacIntel':'';
   if(platform)Object.defineProperty(navigator,'platform',{get:()=>platform});
   if(name==='iPad mode bureau')Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});
   // Simulate headless engines that don't offer their own install dialog.
   addEventListener('beforeinstallprompt',event=>event.stopImmediatePropagation(),true);
  },name);
  await p.goto(base);
  await p.getByRole('link',{name:'Connexion',exact:true}).waitFor();
  assert.equal(await p.locator('.tg-install-hint').count(),0);
  assert.equal((await p.locator('.tg-footer-actions').textContent()).trim(),'');
  assert.equal(await p.getByText('Sur Android, ouvrez ce site dans Chrome pour l’installer.').count(),0);
  assert.equal(await p.getByRole('button',{name:'Installer l’application',exact:true}).count(),0);
  assert.equal(await p.getByRole('dialog').count(),0);
  assert.equal(await p.locator('a[download], a[href$=".apk"], a[href$=".dmg"]').count(),0);
  assert(await p.evaluate(()=>document.body.scrollWidth<=document.body.clientWidth+1));
  await p.getByRole('link',{name:'Connexion',exact:true}).click();
  await p.getByRole('button',{name:'Se connecter',exact:true}).waitFor();
  await context.close();
  console.log(name+': pas de faux bouton, aucun binaire, accès équipe');
 }
 const early=await browser.newContext({...devices['Pixel 7'],locale:'fr-FR'});
 const beforeBundle=await early.newPage();
 await beforeBundle.addInitScript(()=>Object.defineProperty(navigator,'install',{value:undefined}));
 await beforeBundle.route('**/assets/index-*.js',async route=>{
  await beforeBundle.waitForFunction(()=>!!window.colispretInstallPrompt);
  const captured=await beforeBundle.evaluate(()=>{
   if(!window.colispretInstallPrompt)return false;
   window.earlyClicks=0;
   const event=new Event('beforeinstallprompt',{cancelable:true});
   event.prompt=async()=>{window.earlyClicks++;return {outcome:'accepted'};};
   dispatchEvent(event);
   return event.defaultPrevented&&window.colispretInstallPrompt.current()===event;
  });
  assert(captured,'L’invite est captée avant le chargement du bundle React');
  await route.continue();
 });
 await beforeBundle.goto(base);
 await beforeBundle.getByRole('button',{name:'Installer l’application',exact:true}).click();
 await beforeBundle.getByText('Demande d’installation acceptée.').waitFor();
 assert.equal(await beforeBundle.evaluate(()=>window.earlyClicks),1);
 await early.close();
 console.log('Invite précoce : conservée avant React et ouverte au clic');
 const context=await browser.newContext({viewport:{width:320,height:680}});
 const p=await context.newPage();
 await p.addInitScript(()=>Object.defineProperty(navigator,'install',{value:undefined,configurable:true}));
 await p.goto(base);
 const cta=p.getByRole('button',{name:'Installer l’application',exact:true});
 async function prepare(outcome){
  return p.evaluate(outcome=>{
   const event=new Event('beforeinstallprompt',{cancelable:true});
   window.promptClicks=0;
   event.prompt=async()=>{window.promptClicks++;return {outcome}};
   window.dispatchEvent(event);
   return event.defaultPrevented;
  },outcome);
 }
 assert(await prepare('dismissed'));await cta.waitFor();
 const box=await cta.boundingBox();
 assert(Math.abs(box.x+box.width/2-160)<2);
 await cta.click();
 assert.equal(await p.evaluate(()=>window.promptClicks),1);
 assert.equal(await p.getByRole('dialog').count(),0);
 assert(await prepare('accepted'));await cta.click();
 await p.getByText('Demande d’installation acceptée.').waitFor();
 await p.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
 await p.getByText('Application déjà installée').waitFor();
 assert.equal(await cta.count(),0);
 console.log('Demande native: interception, annulation, acceptation et confirmation');
 await context.close();
 const enhanced=await browser.newContext({...devices['Pixel 7'],locale:'fr-FR'});
 const q=await enhanced.newPage();
 await q.addInitScript(()=>{
  addEventListener('beforeinstallprompt',event=>event.stopImmediatePropagation(),true);
  Object.defineProperty(navigator,'install',{value:async()=>{
   window.installCalls=(window.installCalls||0)+1;
   if(window.installCalls===1)throw new DOMException('Cancel test','AbortError');
   return {manifestId:location.origin+'/colispret/'};
  }});
 });
 await q.goto(base);
 const direct=q.getByRole('button',{name:'Installer l’application',exact:true});
 await direct.click();
 assert.equal(await q.evaluate(()=>window.installCalls),1);
 await direct.click();
 await q.getByText('Demande d’installation acceptée.').waitFor();
 assert.equal(await q.evaluate(()=>window.installCalls),2);
 assert.equal(await q.getByRole('dialog').count(),0);
 await enhanced.close();
 console.log('API directe : annulation puis installation, sans fenêtre maison');
}finally{await browser.close();}
