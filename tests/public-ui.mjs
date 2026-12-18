import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const sample='TG-C002-ABCD-E012-4567-FACE';
try{
 for(const [width,height] of [[320,560],[360,600],[390,720],[412,780],[820,390],[980,1750],[980,1751],[1107,820],[1440,820]]){
  const mobile=width<=820||width===980&&height===1750;
  const context=await browser.newContext({viewport:{width,height},locale:'fr-FR',isMobile:mobile,hasTouch:mobile,deviceScaleFactor:width===1107?1.3:1,...(width===980&&mobile?{userAgent:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'}:{})});
  const page=await context.newPage();
  const got=[],exceptions=[];
  page.on('pageerror',err=>exceptions.push(err.message));
  let response={status:'transit',updated_at:'2026-12-16',history:[{status:'received',at:'2026-12-14'},{status:'transit',at:'2026-12-16'}],destination:'private-test-data'};
  let responseStatus=200;
  await page.route('https://*/rest/v1/rpc/cp_track_public',async route=>{
   got.push({body:route.request().postDataJSON(),headers:route.request().headers()});
   await route.fulfill({status:responseStatus,headers:{'Access-Control-Allow-Origin':'*'},json:response});
  });
  await page.goto(base);
  const title=page.getByRole('heading',{name:'Suivre mon colis'});
  await title.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>document.body.scrollWidth<=document.body.clientWidth+1));
  assert.equal(await page.getByText('Mode local',{exact:true}).count(),0);
  assert.equal(await page.getByText('Essai guidé',{exact:true}).count(),0);
  const departure=page.getByText('Départ tous les samedis',{exact:true});
  await departure.waitFor();
  assert((await departure.boundingBox()).y<height,'Le jour du départ est visible dès l’accueil');
  const journey=page.locator('details.tg-journey');
  assert.equal(await journey.evaluate(d=>d.open),false,'Le parcours détaillé ne surcharge pas l’accueil');
  await journey.locator('summary').click();
  assert.equal(await journey.locator('li:visible').count(),3,'Toutes les étapes restent accessibles');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  const field=page.getByLabel('Numéro de suivi'), submit=page.getByRole('button',{name:'Rechercher mon colis'});
  const layout=await page.evaluate(()=>{
   const metrics=selector=>getComputedStyle(document.querySelector(selector)).gridTemplateColumns.split(' ').length;
   const box=selector=>document.querySelector(selector).getBoundingClientRect();
   const site=box('.tg-site'),foot=box('.tg-footer');
   return {hero:metrics('.tg-hero-grid'),journey:metrics('.tg-journey ol'),
    bodyHeight:document.documentElement.scrollHeight,footerBottom:foot.bottom,
    siteBottom:site.bottom,actualViewport:innerHeight,font:parseFloat(getComputedStyle(document.querySelector('#tg-number')).fontSize),
    helperFont:parseFloat(getComputedStyle(document.querySelector('#tg-number-tip')).fontSize),
    touch:matchMedia('(hover:none) and (any-pointer:coarse)').matches,maxTouch:navigator.maxTouchPoints,hover:matchMedia('(hover:none)').matches,pointer:matchMedia('(any-pointer:coarse)').matches};
  });
  assert(layout.footerBottom>=layout.actualViewport-1&&Math.abs(layout.footerBottom-layout.siteBottom)<=1&&layout.bodyHeight-layout.footerBottom<=1,'No blank margin after footer');
  if(width===980&&mobile){
   assert(layout.touch&&layout.hero===1&&layout.journey===1,'Portrait touch in desktop-site mode must use phone layout: '+JSON.stringify(layout));
   const [action,number]=await Promise.all([submit.boundingBox(),field.boundingBox()]);
   const visualScale=390/width;
   assert(action.y+action.height<=height,'Tracking action fits above the fold');
   assert(action.height*visualScale>=44&&number.height*visualScale>=44,'Targets remain finger-sized at physical phone scale');
   assert(layout.font*visualScale>=14&&layout.helperFont*visualScale>=12,'Field and helper text remain legible at physical phone scale');
  }
  if(width===980&&!mobile||width>=1107)assert(layout.hero===2&&layout.journey===3,'Desktop retains its normal multi-column layout');
  if(width<=412){
   const track=await title.boundingBox(), action=await submit.boundingBox(), number=await field.boundingBox();
   const install=await page.getByRole('button',{name:'Installer l’application'}).boundingBox();
   const card=await page.locator('#suivi').boundingBox();
   assert(track.y<260, 'Tracking title should immediately follow the introduction');
   assert(action.y+action.height<=height-12, 'Track action must fit in the initial viewport');
   assert(card.width>=width-26, 'Tracking card should fill the mobile screen');
   assert(number.width>=width-62&&action.width>=width-62, 'Field and action should fill the card');
   assert(number.height>=48&&action.height>=48, 'Main controls must be comfortably tappable');
   assert(install.y>action.y+action.height, 'Install is useful, but not ahead of tracking');
  }
  await journey.locator('summary').click();
  await page.evaluate(()=>window.scrollTo(0,0));
  if(process.env.CAPTURES)await page.screenshot({path:process.env.CAPTURES+'/public-'+width+'-'+height+'.png',fullPage:true});
  await field.fill('mauvais');await submit.click();
  await page.getByText('Saisissez le numéro indiqué sur votre bon de dépôt.').waitFor();
  assert.equal(got.length,0);
  await field.fill('tg c002 abcd e012 4567 face');await field.press('Enter');
  await page.getByText('En cours de transport',{exact:true}).waitFor();
  assert.deepEqual(got[0].body,{p_tracking_number:sample});
  assert.equal(got[0].headers.authorization,undefined);
  await page.getByText('Voir les étapes enregistrées').click();
  await page.getByText('Colis déposé · 14 décembre 2026').waitFor();
  assert.equal(await page.getByText('private-test-data').count(),0);
  response=null;await submit.click();
  await page.getByText(/Aucun colis trouvé/).waitFor();
  responseStatus=429;await submit.click();
  await page.getByText(/Trop de tentatives/).waitFor();
  await page.getByRole('link',{name:'Connexion',exact:true}).click();
  const signIn=page.getByRole('button',{name:'Se connecter',exact:true});
  await signIn.waitFor();
  if(width<=412){
   const box=await signIn.boundingBox();
   assert(box.width>=width-26, 'Mobile login occupies the width without doubled gutters');
   assert(box.y+box.height<=height, 'Mobile login fits in the initial viewport');
  }
  assert.equal(new URL(page.url()).hash,'#equipe');
  await page.getByRole('link',{name:'Accueil suivi'}).click();await title.waitFor();
  for(const path of ['#local','#demo','#installer']){await page.goto(base+path);await title.waitFor();}
  assert.deepEqual(exceptions,[]);
  console.log(width+'px : suivi public, confidentialité, erreurs, connexion et anciens accès désactivés');
  await context.close();
 }
}finally{await browser.close();}
