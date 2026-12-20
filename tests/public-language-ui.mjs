import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const [width,height,locale,timezoneId,prefer] of [[320,600,'ar-MA','Africa/Casablanca','ary'],[360,720,'fr-FR','Europe/Paris','fr'],[1440,900,'en-GB','Africa/Casablanca','ary']]){
  const context=await browser.newContext({viewport:{width,height},locale,timezoneId,isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  let calls=0;
  await page.route('https://*/rest/v1/rpc/cp_track_public',async route=>{
   calls++;await route.abort();
  });
  await page.goto(base);
  const select=page.locator('.tg-ess-language select');
  await select.waitFor();
  assert.equal(await select.inputValue(),prefer);
  await select.selectOption('fr');
  await page.getByRole('heading',{name:'France ↔ Maroc',exact:true}).waitFor();
  assert.equal(await page.locator('.tg-site').getAttribute('dir'),'ltr');
  await page.reload();
  await select.waitFor();
  assert.equal(await select.inputValue(),'fr');
  await select.selectOption('ary');
  await page.getByRole('heading',{name:'فرنسا ↔ المغرب',exact:true}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'ary-MA');
  assert.equal(await page.locator('.tg-site').getAttribute('dir'),'rtl');
  await page.goto(base+'#suivi');await page.waitForURL(base);
  assert.equal(await page.locator('#suivi,.tg-track-trigger').count(),0);
  assert.equal(calls,0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  const route=page.getByRole('heading',{name:'فرنسا ↔ المغرب',exact:true});
  assert(await route.isVisible());
  assert.equal(await page.locator('.tg-ess-language .tg-country-flag').count(),1);
  if(process.env.CAPTURES)await page.screenshot({path:process.env.CAPTURES+'/darija-'+width+'.png',fullPage:true});
  await page.getByRole('link',{name:'الدخول',exact:true}).click();
  await page.getByRole('link',{name:'رجع للرئيسية'}).waitFor();
  await page.getByRole('button',{name:'دخل',exact:true}).waitFor();
  assert.equal(await page.locator('#contenu').getAttribute('lang'),'ary-MA');
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(width+'px : suggestion locale, choix persistant, RTL, accueil darija sans suivi public, aucun débordement');
 }
}finally{await browser.close();}
