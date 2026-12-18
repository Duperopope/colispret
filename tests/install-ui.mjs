import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const scenarios=[
 ['iPhone',devices['iPhone 13'],'Sur l’écran d’accueil'],
 ['iPad mode bureau',{...devices['iPad Mini'],userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'},'Sur l’écran d’accueil'],
 ['Android',devices['Pixel 7'],'ouvrez ce site dans Chrome'],
 ['Safari sur Mac',{userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'},'ne propose pas l’installation'],
 ['Edge',{userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0'},'ne propose pas l’installation'],
 ['Firefox',{userAgent:'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'},'ne propose pas l’installation']
];
try{
 for(const [name,settings,keyword] of scenarios){
  const context=await browser.newContext({...settings,locale:'fr-FR'});
  const p=await context.newPage();
  await p.addInitScript((name)=>{
   const platform=name==='iPad mode bureau'?'MacIntel':name==='Safari sur Mac'?'MacIntel':'';
   if(platform)Object.defineProperty(navigator,'platform',{get:()=>platform});
   if(name==='iPad mode bureau')Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});
   // Simulate headless engines that don't offer their own install dialog.
   addEventListener('beforeinstallprompt',event=>event.stopImmediatePropagation(),true);
  },name);
  await p.goto(base);
  const hint=p.locator('.tg-install-hint');await hint.waitFor();
  assert((await hint.innerText()).includes(keyword));
  assert.equal(await p.getByRole('button',{name:'Installer l’application',exact:true}).count(),0);
  assert.equal(await p.getByRole('dialog').count(),0);
  assert.equal(await p.locator('a[download], a[href$=".apk"], a[href$=".dmg"]').count(),0);
  assert(await p.evaluate(()=>document.body.scrollWidth<=document.body.clientWidth+1));
  await p.getByRole('link',{name:'Connexion',exact:true}).click();
  await p.getByRole('button',{name:'Se connecter',exact:true}).waitFor();
  await context.close();
  console.log(name+': pas de faux bouton, aucun binaire, accès équipe');
 }
 const context=await browser.newContext({viewport:{width:320,height:680}});
 const p=await context.newPage();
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
}finally{await browser.close();}
