import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const [profile,fallback,arabic] of [[devices['Pixel 7'],false,false],[{viewport:{width:1440,height:920}},false,false],[{viewport:{width:1440,height:920}},true,false],[devices['Pixel 7'],false,true],[{viewport:{width:320,height:600},isMobile:true,hasTouch:true},false,true],[{viewport:{width:1440,height:920}},true,true]]){
  const context=await browser.newContext({...profile,locale:arabic?'ar-MA':'fr-FR',reducedMotion:'reduce'});
  const page=await context.newPage();
  const requests=[];
  page.on('request',req=>{if(/\/presentation-trajet-mascotte(?:-ary)?\.(mp4|webm)(?:\?|$)/.test(req.url()))requests.push(req.url());});
  if(fallback)await page.route(/\/presentation-trajet-mascotte(?:-ary)?\.mp4(?:\?|$)/,route=>route.abort());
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
  assert(await player.evaluate(v=>v.controls));
  assert(await player.evaluate(v=>document.activeElement===v));
  assert(requests.length>0);
  assert.equal((await player.evaluate(v=>v.currentSrc)).includes('-ary.'),arabic);
  if(fallback)assert.match(await player.evaluate(v=>v.currentSrc),/\.webm(?:\?|$)/);
  assert(await player.evaluate(v=>v.webkitAudioDecodedByteCount>0));
  if(profile.isMobile&&!arabic){
   await language.selectOption('ary');
   const localized=page.locator('.tg-fondu-player video');
   assert.match(await localized.locator('source').first().getAttribute('src'),/presentation-trajet-mascotte-ary\.mp4\?/);
   assert.equal(await localized.evaluate(v=>v.paused),true);
   assert(!requests.some(url=>url.includes('-ary.')),'Selecting Darija does not preload the video');
   assert.equal(await page.locator('html').getAttribute('lang'),'ary-MA','Le même choix change la page et la vidéo');
   await language.selectOption('fr');
   assert.match(await localized.locator('source').first().getAttribute('src'),/presentation-trajet-mascotte\.mp4\?/);
   assert.equal(await page.locator('html').getAttribute('lang'),'fr');
  }
  if(!profile.isMobile||arabic){
   await player.evaluate(v=>{v.currentTime=v.duration-.4;});
   await play.waitFor({state:'visible'});
   assert(await player.evaluate(v=>v.ended&&!v.controls));
   assert(await play.evaluate(el=>document.activeElement===el));
   assert.equal(await section.locator('.tg-fondu-ambient img').isVisible(),true);
   await play.click();
   await page.waitForFunction(()=>{const v=document.querySelector('.tg-fondu-player video');return v.controls&&v.currentTime>0&&v.currentTime<5;});
  }
  if(process.env.CP_FILM_CAPTURE&&arabic)await section.screenshot({path:process.env.CP_FILM_CAPTURE+'/film-'+(profile.isMobile?'mobile-'+profile.viewport.width:'desktop')+'.png'});
  await context.close();
 }
 console.log('Présentation FR et darija : sélection du bon film, lecteur natif, chargement volontaire, audio et secours WebM vérifiés.');
}finally{await browser.close();}
