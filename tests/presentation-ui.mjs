import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const [profile,fallback] of [[devices['Pixel 7'],false],[{viewport:{width:1440,height:920}},false],[{viewport:{width:1440,height:920}},true]]){
  const context=await browser.newContext({...profile,reducedMotion:'reduce'});
  const page=await context.newPage();
  const requests=[];
  page.on('request',req=>{if(/\/presentation-colispret\.(mp4|webm)(?:\?|$)/.test(req.url()))requests.push(req.url());});
  if(fallback)await page.route(/\/presentation-colispret\.mp4(?:\?|$)/,route=>route.abort());
  await page.goto(base);
  const section=page.getByRole('region',{name:'Du premier scan à la remise.'});
  await section.scrollIntoViewIfNeeded();
  const player=section.locator('video');
  const box=await player.boundingBox();
  assert(box.width>250&&box.height>=140);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
  assert.equal(await section.getByRole('button').count(),0);
  assert.deepEqual(await player.evaluate(v=>[v.controls,v.playsInline,v.preload,v.paused,v.muted,v.autoplay]),[true,true,'none',true,false,false]);
  assert.equal(requests.length,0);
  assert.equal(await section.getByRole('link',{name:'Transcription et crédits'}).getAttribute('href'),'/colispret/presentation-colispret.txt');
  await player.focus();
  await page.keyboard.press('Space');
  if(await player.evaluate(v=>v.paused)){
   await player.click({position:{x:box.width/2,y:box.height/2}});
  }
  await page.waitForFunction(()=>document.querySelector('.tg-introfilm video')?.currentTime>.2);
  assert(requests.length>0);
  if(fallback)assert.match(await player.evaluate(v=>v.currentSrc),/\.webm(?:\?|$)/);
  assert(await player.evaluate(v=>v.webkitAudioDecodedByteCount>0));
  if(!profile.isMobile)await page.screenshot({path:'/tmp/colispret-presentation-desktop.png'});
  await context.close();
 }
 console.log('Présentation : lecteur natif seul, aucun chargement initial, lecture volontaire et piste audio décodée sur mobile/ordinateur et secours WebM.');
}finally{await browser.close();}
