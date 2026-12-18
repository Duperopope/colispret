import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const sample='TG-C002-ABCD-E012-4567-FACE';
try{
 for(const [width,height] of [[320,560],[360,600],[390,720],[412,780],[820,390],[980,1750],[980,1751],[1107,820],[1440,820]]){
  const mobile=width<=820||width===980&&height===1750;
  const context=await browser.newContext({viewport:{width,height},locale:'fr-FR',reducedMotion:'reduce',isMobile:mobile,hasTouch:mobile,deviceScaleFactor:width===1107?1.3:1,...(width===980&&mobile?{userAgent:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'}:{})});
  const page=await context.newPage();
  const got=[],exceptions=[];
  page.on('pageerror',err=>exceptions.push(err.message));
  let response={status:'transit',updated_at:'2026-12-16',history:[{status:'received',at:'2026-12-14'},{status:'transit',at:'2026-12-16'}],destination:'private-test-data'};
  let responseStatus=200;
  await page.route('https://*/rest/v1/rpc/cp_track_public',async route=>{
   got.push({body:route.request().postDataJSON(),headers:route.request().headers()});
   await route.fulfill({status:responseStatus,headers:{'Access-Control-Allow-Origin':'*'},json:response});
  });
  const filmRequests=[];page.on('request',req=>{if(/presentation-(?:raccord|maison|trajet(?:-mascotte)?)(?:-ary)?\.(mp4|webm)/.test(req.url()))filmRequests.push(req.url());});
  await page.goto(base);
  const track=page.getByRole('button',{name:'Suivre mon colis',exact:true});
  const field=page.getByLabel('Numéro de suivi'), submit=page.getByRole('button',{name:'Rechercher mon colis'});
  const dialog=page.getByRole('dialog',{name:'Suivre mon colis'});
  await track.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>document.body.scrollWidth<=document.body.clientWidth+1));
  assert.equal(await page.getByText('Mode local',{exact:true}).count(),0);
  assert.equal(await page.getByText('Essai guidé',{exact:true}).count(),0);
  assert(await page.locator('.tg-hero .tg-introfilm').isVisible(),'Présentation intégrée à la scène du haut');
  assert(await page.locator('.tg-fondu-ambient img').isVisible(),'Visuel du kangourou visible');
  assert.deepEqual(filmRequests,[],'Lecture de la présentation à la demande');
  assert.equal(await page.locator('#tg-route-title svg.tg-country-flag').count(),0,'Les pays restent dans le décor, pas sous forme de badges');
  assert.match(await page.locator('.tg-visual-hero').evaluate(el=>getComputedStyle(el,'::before').backgroundImage),/hero-deux-rives/);
  assert(await page.locator('.tg-mascot-mark').evaluate(async image=>{
   await image.decode();
   const c=document.createElement('canvas');c.width=c.height=64;
   const pixels=c.getContext('2d',{willReadFrequently:true});
   pixels.drawImage(image,0,0,64,64);
   const a=pixels.getImageData(0,0,64,64).data;
   return a[3]===0&&Array.from(a).some((value,i)=>i%4===3&&value===255);
  }),'Mascotte visible sans fond opaque');
  assert.equal(await field.isVisible(),false,'Aucun formulaire de suivi sur la vitrine');
  const box=await track.boundingBox(), departure=await page.getByText('Départ tous les samedis',{exact:true}).boundingBox();
  assert(box.width<250||width===980&&mobile,'Le suivi reste un petit bouton');
  assert(departure.y+departure.height<height&&box.y+box.height<height,'Départ et suivi visibles à l’arrivée');
  assert(box.height*(width===980&&mobile?390/980:1)>=44,'Cible tactile');
  assert.equal(await page.getByRole('heading',{name:'Comment ça marche ?'}).count(),0);
  assert.equal(await page.locator('.tg-introfilm select').count(),0,'Le lecteur utilise le seul choix de langue du site');
  assert.equal(await page.locator('.tg-introfilm button').count(),1,'Un seul bouton de lecture sur le décor');
  assert.equal(await page.locator('.tg-header select').count(),1);
  assert.equal(await page.locator('.tg-footer').count(),0,'Pas de signature répétée dans un pied de page');
  if(width<=412){
   const brand=page.locator('.tg-header .tg-brand strong');
   assert.equal(await brand.evaluate(el=>getComputedStyle(el.parentElement.parentElement).whiteSpace),'nowrap');
   const [header,hero,scene,play]=await Promise.all([
    page.locator('.tg-header').boundingBox(),page.locator('.tg-visual-hero').boundingBox(),
    page.locator('.tg-fondu').boundingBox(),page.locator('.tg-fondu-play').boundingBox()
   ]);
   assert(hero.y+hero.height>=height-2,'Le visuel et son fond occupent l’écran');
   assert(play.y+play.height<=height,'Lecture visible sans défiler');
   assert(scene.width>=width-44&&scene.y>=header.y+header.height,'Film presque pleine largeur, sans masquer le décor ni l’en-tête');
   const ribbon=await page.locator('.tg-visual-hero').evaluate(el=>{const style=getComputedStyle(el,'::after');return [style.backgroundImage,parseFloat(style.height)]});
   assert(ribbon[0].includes('drapeaux-tisses')||ribbon[0].includes('image/svg+xml'));
   assert(ribbon[1]>=74,'Le tissu des deux drapeaux doit être visible sur téléphone');
   assert(height-(scene.y+scene.height)<height*.38,'Le film reste dans la partie haute du premier écran');
  }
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
