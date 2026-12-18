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
  const filmRequests=[];page.on('request',req=>{if(/presentation-colispret(?:-ary)?\.(mp4|webm)/.test(req.url()))filmRequests.push(req.url());});
  await page.goto(base);
  const track=page.getByRole('button',{name:'Suivre mon colis',exact:true});
  const field=page.getByLabel('Numéro de suivi'), submit=page.getByRole('button',{name:'Rechercher mon colis'});
  const dialog=page.getByRole('dialog',{name:'Suivre mon colis'});
  await track.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>document.body.scrollWidth<=document.body.clientWidth+1));
  assert.equal(await page.getByText('Mode local',{exact:true}).count(),0);
  assert.equal(await page.getByText('Essai guidé',{exact:true}).count(),0);
  assert(await page.locator('.tg-introfilm video').isVisible(),'Lecteur commercial visible dès la page ouverte');
  assert(await page.locator('.tg-route-art').isVisible(),'Visuel du kangourou visible');
  assert.deepEqual(filmRequests,[],'Lecture de la présentation à la demande');
  assert.equal(await field.isVisible(),false,'Aucun formulaire de suivi sur la vitrine');
  const box=await track.boundingBox(), departure=await page.getByText('Départ tous les samedis',{exact:true}).boundingBox();
  assert(box.width<250||width===980&&mobile,'Le suivi reste un petit bouton');
  assert(departure.y+departure.height<height&&box.y+box.height<height,'Départ et suivi visibles à l’arrivée');
  assert(box.height*(width===980&&mobile?390/980:1)>=44,'Cible tactile');
  const journey=page.locator('.tg-visual-guide details');
  assert.equal(await journey.locator('li:visible').count(),0,'Les étapes ne chargent pas la page au repos');
  await journey.locator('summary').click();
  assert.equal(await journey.locator('li:visible').count(),3,'Les étapes restent accessibles');
  await journey.locator('summary').click();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.getByRole('button',{name:'Installer l’application'}).waitFor();
  await track.click();
  await dialog.waitFor();
  assert.equal(new URL(page.url()).hash,'#suivi');
  assert(await field.isVisible());
  if(width===980&&mobile){
   const f=await field.boundingBox(),a=await submit.boundingBox();
   assert(f.height*390/width>=44&&a.height*390/width>=44,'Champs adaptés au mode bureau sur mobile');
  }
  await page.keyboard.press('Escape');
  await page.waitForURL(base);
  assert(await track.evaluate(el=>document.activeElement===el),'Retour du focus');
  await track.click();
  await page.goBack();
  await dialog.waitFor({state:'hidden'});
  await page.goForward();
  await dialog.waitFor();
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
  await page.getByRole('button',{name:'Fermer le suivi'}).click();
  await page.waitForURL(base);
  await page.getByRole('link',{name:'Connexion',exact:true}).click();
  const signIn=page.getByRole('button',{name:'Se connecter',exact:true});
  await signIn.waitFor();
  if(width<=412){
   const box=await signIn.boundingBox();
   assert(box.width>=width-26, 'Mobile login occupies the width without doubled gutters');
   assert(box.y+box.height<=height, 'Mobile login fits in the initial viewport');
  }
  assert.equal(new URL(page.url()).hash,'#equipe');
  await page.getByRole('link',{name:'Accueil suivi'}).click();await track.waitFor();
  for(const path of ['#local','#demo','#installer']){await page.goto(base+path);await track.waitFor();}
  await page.goto(base+'#suivi');await dialog.waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('colispret-native-back',{cancelable:true})));
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(exceptions,[]);
  console.log(width+'px : suivi public, confidentialité, erreurs, connexion et anciens accès désactivés');
  await context.close();
 }
}finally{await browser.close();}
