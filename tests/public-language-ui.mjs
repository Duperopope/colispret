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
  let sent;
  await page.route('https://*/rest/v1/rpc/cp_track_public',async route=>{
   sent=route.request().postDataJSON();
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},json:{status:'transit',updated_at:'2026-12-16'}});
  });
  await page.goto(base);
  const french=page.getByRole('button',{name:'Français',exact:true});
  const darija=page.getByRole('button',{name:'الدارجة المغربية',exact:true});
  await (prefer==='ary'?darija:french).waitFor();
  assert.equal(await (prefer==='ary'?darija:french).getAttribute('aria-pressed'),'true');
  await french.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:'France ↔ Maroc',exact:true}).waitFor();
  assert.equal(await page.locator('.tg-site').getAttribute('dir'),'ltr');
  await page.reload();
  await french.waitFor();
  assert.equal(await french.getAttribute('aria-pressed'),'true');
  await darija.click();
  await page.getByRole('button',{name:'تبّع الكولي ديالي',exact:true}).click();
  await page.getByRole('dialog',{name:'تبّع الكولي ديالي'}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'ary-MA');
  assert.equal(await page.locator('.tg-site').getAttribute('dir'),'rtl');
  const field=page.getByLabel('نمرة التتبّع');
  assert.equal(await field.getAttribute('dir'),'ltr');
  await field.fill('mauvais');
  await field.press('Enter');
  await page.getByText('كتب نمرة التتبّع اللي فالوصل ديالك.').waitFor();
  await field.fill('tg c002 abcd e012 4567 face');
  await field.press('Enter');
  await page.getByText('الكولي فالطريق',{exact:true}).waitFor();
  assert.deepEqual(sent,{p_tracking_number:'TG-C002-ABCD-E012-4567-FACE'});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  await page.getByRole('button',{name:'سدّ التتبّع'}).click();
  await page.waitForURL(base);
  const route=page.getByRole('heading',{name:'فرنسا ↔ المغرب',exact:true});
  assert(await route.isVisible());
  assert.equal(await page.locator('.tg-art-route .tg-country-flag').count(),2);
  if(process.env.CAPTURES)await page.screenshot({path:process.env.CAPTURES+'/darija-'+width+'.png',fullPage:true});
  await page.getByRole('link',{name:'الدخول',exact:true}).click();
  await page.getByRole('link',{name:'رجع للتتبّع'}).waitFor();
  await page.getByRole('button',{name:'دخل',exact:true}).waitFor();
  assert.equal(await page.locator('#contenu').getAttribute('lang'),'ary-MA');
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(width+'px : suggestion locale, choix persistant, RTL, saisie et suivi darija, aucun débordement');
 }
}finally{await browser.close();}
