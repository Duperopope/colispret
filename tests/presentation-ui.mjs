import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const expected=JSON.parse(readFileSync(new URL('../public/presentation-agence-20261221.json',import.meta.url)));
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--autoplay-policy=no-user-gesture-required','--disable-gpu']});
const dock='.tg-fondu-controls';
try{
 for(const [profile,fallback,arabic] of [[devices['Pixel 7'],false,false],[{viewport:{width:1440,height:920}},false,false],[{viewport:{width:1440,height:920}},true,false],[devices['Pixel 7'],false,true],[{viewport:{width:320,height:600},isMobile:true,hasTouch:true},false,true],[{viewport:{width:1440,height:920}},true,true]]){
  const context=await browser.newContext({...profile,locale:arabic?'ar-MA':'fr-FR',reducedMotion:'reduce'});
  const page=await context.newPage();
  const requests=[];
  page.on('request',req=>{if(/\/presentation-agence-20261221(?:-ary)?\.(mp4|webm)(?:\?|$)/.test(req.url()))requests.push(req.url());});
  if(fallback)await page.route(/\/presentation-agence-20261221(?:-ary)?\.mp4(?:\?|$)/,route=>route.abort());
  await page.goto(base);
  const section=page.getByRole('region',{name:arabic?'الفيديو التعريفي ديال طاطا گولدن':'Présentation vidéo de Tata Golden'});
  await section.scrollIntoViewIfNeeded();
  const player=section.locator('.tg-fondu-player video');
  const box=await player.boundingBox();
  assert(box.width>250&&box.height>=140);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
  const play=section.getByRole('button',{name:arabic?'شغّل الفيديو التعريفي':'Lire la vidéo de présentation'});
  assert.notEqual(await play.evaluate(el=>getComputedStyle(el).boxShadow),'none','Le halo doit aussi être visible sur écran tactile');
  assert.equal(await play.evaluate(el=>getComputedStyle(el).animationName),'none','Le halo ne clignote pas');
  assert.equal(await section.getByRole('button').count(),1);
  assert.equal(await section.locator('select').count(),0);
  assert.equal(await section.locator('video').count(),1);
  assert.equal(await section.locator('source').count(),0);
  assert.equal(await page.locator('.tg-hero .tg-introfilm').count(),1);
  assert.equal(await page.locator('.tg-site .tg-introfilm').count(),1);
  const language=page.locator('.tg-header select');
  assert.equal(await language.inputValue(),arabic?'ary':'fr');
  assert.deepEqual(await player.evaluate(v=>[v.controls,v.playsInline,v.preload,v.paused,v.muted,v.autoplay]),[false,true,'none',true,false,false]);
  assert.equal(requests.length,0);
  assert.equal(await section.getByRole('link',{name:/transcription|crédits/i}).count(),0);
  assert.equal(await player.getAttribute('lang'),arabic?'ary-MA':'fr');
  if(process.env.CP_FILM_CAPTURE&&!arabic&&!fallback)
   await section.screenshot({path:process.env.CP_FILM_CAPTURE+'/accueil-'+(profile.isMobile?'mobile':'ordinateur')+'.png'});
  await play.focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('.tg-fondu-player video')?.currentTime>.2);
  await play.waitFor({state:'detached'});
  await section.locator(dock).waitFor();
  assert.equal(await section.locator('.tg-fondu-tracking-note').count(),0,'Aucune ancienne annonce de suivi');
  assert.deepEqual(await player.evaluate(v=>[v.controls,v.muted]),[false,false]);
  assert(await section.locator(dock).evaluate(v=>v.contains(document.activeElement)));
  assert(requests.length>0);
  assert.equal((await player.evaluate(v=>v.currentSrc)).includes('-ary.'),arabic);
  if(fallback)assert.match(await player.evaluate(v=>v.currentSrc),/\.webm(?:\?|$)/);
  assert(await player.evaluate(v=>v.webkitAudioDecodedByteCount>0));
  assert(Math.abs(await player.evaluate(v=>v.duration)-expected.seconds)<.08,'Film révisé avec les horaires');
  await player.evaluate(v=>{v.pause();v.currentTime=32;});
  await page.waitForFunction(()=>{const v=document.querySelector('.tg-fondu-player video');return v&&!v.seeking&&v.readyState>=2;});
  if(process.env.CP_FILM_CAPTURE)await section.screenshot({path:process.env.CP_FILM_CAPTURE+'/destinations-'+(arabic?'ary':'fr')+'-'+(profile.viewport?.width||1440)+(fallback?'-webm':'')+'.png'});
  await player.evaluate((v,t)=>{v.currentTime=t+1;},expected.hoursAt);
  await page.waitForFunction(()=>{const v=document.querySelector('.tg-fondu-player video');return v&&!v.seeking&&v.readyState>=2;});
  assert(Math.abs(await player.evaluate(v=>v.currentTime)-expected.hoursAt-1)<.25);
  if(process.env.CP_FILM_CAPTURE)await section.screenshot({path:process.env.CP_FILM_CAPTURE+'/horaires-'+(arabic?'ary':'fr')+'-'+(profile.viewport?.width||1440)+(fallback?'-webm':'')+'.png'});
  await player.evaluate(v=>v.play());

  if(profile.isMobile&&!arabic){
   await language.selectOption('ary');
   const localized=page.locator('.tg-fondu-player video');
   assert.equal(await localized.locator('source').count(),0);
   assert.equal(await localized.evaluate(v=>v.paused),true);
   assert(!requests.some(url=>url.includes('-ary.')),'Selecting Darija does not preload the video');
   assert.equal(await page.locator('html').getAttribute('lang'),'ary-MA','Le même choix change la page et la vidéo');
   await language.selectOption('fr');
   assert.equal(await localized.locator('source').count(),0);
   assert.equal(await page.locator('html').getAttribute('lang'),'fr');
  }
  if(!profile.isMobile||arabic){
   const jingle=page.waitForRequest(/tata-golden-signature.*\.mp3/,{timeout:8000});
   await player.evaluate(v=>{v.currentTime=v.duration-.4;});
   await play.waitFor({state:'visible'});
   assert(await player.evaluate(v=>v.paused&&!v.controls&&v.readyState===0&&!v.querySelector("source")));
   assert(await play.evaluate(el=>document.activeElement===el));
   await jingle;
   assert.equal(await section.locator('.tg-fondu-ambient img').isVisible(),true);
   await play.click();
   await page.waitForFunction(()=>{const v=document.querySelector('.tg-fondu-player video');return !v.paused&&v.currentTime>0&&v.currentTime<5;});
  }
  if(process.env.CP_FILM_CAPTURE&&arabic)await section.screenshot({path:process.env.CP_FILM_CAPTURE+'/film-'+(profile.isMobile?'mobile-'+profile.viewport.width:'desktop')+'.png'});
  await context.close();
 }
 // A normal arrival opts in once. A preference or blocked autoplay leaves the same manual entry.
 const videos=/\/presentation-agence-20261221(?:-ary)?\.(mp4|webm)(?:\?|$)/;
 const visual='.tg-fondu-player video';
 for(const [profile,mode] of [[devices['Pixel 7'],'muted'],[{viewport:{width:1440,height:920},locale:'ar-MA'},'with-sound'],
                             [{viewport:{width:1440,height:920}},'saveData'],[devices['Pixel 7'],'blocked'],
                             [devices['Pixel 7'],'cancel'],[devices['Pixel 7'],'broken']]){
  const context=await browser.newContext({...profile,serviceWorkers:'block'});
  const page=await context.newPage();
  const events=[];
  page.on('request',req=>{if(videos.test(req.url()))events.push(req.url());});
  if(mode==='saveData')await page.addInitScript(()=>Object.defineProperty(navigator,'connection',{
   configurable:true,value:{saveData:true,addEventListener(){},removeEventListener(){}}
  }));
  if(['blocked','muted','with-sound'].includes(mode))await page.addInitScript(mode=>{
   const play=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(){
    if(this instanceof HTMLVideoElement && !navigator.userActivation.isActive && (mode==='blocked'||(mode==='muted'&&!this.muted)))return Promise.reject(new DOMException('Autoplay off','NotAllowedError'));
    return play.call(this);
   };
  },mode);
  let releaseRoute;
  const gate=new Promise(resolve=>{releaseRoute=resolve;});
  if(mode==='cancel')await page.route(videos,async route=>{await gate;await route.continue().catch(()=>{});});
  if(mode==='broken')await page.route(videos,route=>route.abort());
  await page.goto(base,{waitUntil:'domcontentloaded'});
  const player=page.locator(visual);
  const french=profile.locale!=='ar-MA';
  const play=page.getByRole('button',{name:french?'Lire la vidéo de présentation':'شغّل الفيديو التعريفي',exact:true});
  const stop=page.getByRole('button',{name:french?'Arrêter la vidéo':'حبس الفيديو',exact:true});
  if(mode==='muted'||mode==='with-sound'){
   await page.waitForFunction(selector=>{const v=document.querySelector(selector);return v&&!v.paused&&v.currentTime>.2;},visual);
   assert.deepEqual(await player.evaluate(v=>[v.muted,v.playsInline,v.loop,document.activeElement===v]),[mode==='muted',true,false,false]);
   assert.equal((await player.evaluate(v=>v.currentSrc)).includes('-ary.'),!french);
   if(mode==='muted'){
    const sound=page.getByRole('button',{name:french?'Activer le son':'شعّل الصوت',exact:true});
    await player.evaluate(v=>{v.currentTime=5});
    await sound.click();
    assert(await player.evaluate(v=>v.currentTime<2),'Activer le son reprend la narration depuis le début');
   }
   assert.equal(await player.evaluate(v=>v.muted),false);
   const bar=page.locator(dock);await bar.waitFor();
   const frame=await player.boundingBox(),control=await bar.boundingBox();
   assert(Math.abs(frame.y+frame.height-control.y)<2 && Math.abs(frame.width-control.width)<2,'Les commandes partagent les bords du film et ne le recouvrent pas');
   for(const button of await bar.getByRole('button').all()){const b=await button.boundingBox();assert(b.width>=44&&b.height>=44);}
   await bar.getByRole('button',{name:french?'Mettre en pause':'وقّف الفيديو شوية',exact:true}).click();
   await page.waitForTimeout(420);
   assert(await player.evaluate(v=>v.paused&&!v.controls),'Pause ne redémarre pas');
   await stop.click();
   await play.waitFor();
   await page.waitForTimeout(250);
   assert(await player.evaluate(v=>v.paused&&!v.controls&&v.readyState===0&&!v.querySelector("source")),'L’arrêt revient à l’aperçu sans redémarrage');
   const fetched=events.length;
   await page.locator('.tg-header select').selectOption(french?'ary':'fr');
   await page.getByRole('button',{name:french?'شغّل الفيديو التعريفي':'Lire la vidéo de présentation',exact:true}).waitFor();
   await page.waitForTimeout(200);
   assert.equal(events.length,fetched,'Changer de langue ne lance pas un deuxième film');
  }else if(mode==='cancel'){
   await stop.waitFor();
   await stop.click();
   releaseRoute();
   await play.waitFor();
   await page.waitForTimeout(320);
   assert(await player.evaluate(v=>v.paused&&v.readyState===0&&!v.querySelector("source")),'Annulation pendant le téléchargement');
  }else if(mode==='broken'){
   await play.waitFor();
   await page.getByRole('link',{name:'Ouvrir le fichier vidéo',exact:true}).waitFor();
   assert(await player.evaluate(v=>v.paused&&v.readyState===0&&!v.querySelector("source")));
  }else{
   await play.waitFor();
   if(mode==='saveData')assert.equal(events.length,0);
   assert.equal(await player.locator('source').count(),0);
   await play.click();
   await page.waitForFunction(selector=>{const v=document.querySelector(selector);return !v.paused&&v.currentTime>.2;},visual);
   assert.equal(await player.evaluate(v=>v.muted),false);
  }
  releaseRoute();
  await context.close();
 }
 console.log('Présentation FR/darija : démarrage avec son si permis et repli silencieux, opt-outs, retour au poster, annulation et secours WebM vérifiés.');
}finally{await browser.close();}
