import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const sample='TG-C002-ABCD-E012-4567-FACE';
try{
 for(const width of [320,390,1107,1440]){
  const context=await browser.newContext({viewport:{width,height:820},locale:'fr-FR',deviceScaleFactor:width===1107?1.3:1});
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
  if(process.env.CAPTURES)await page.screenshot({path:process.env.CAPTURES+'/public-'+width+'.png',fullPage:true});
  const field=page.getByLabel('Numéro de suivi'), submit=page.getByRole('button',{name:'Rechercher mon colis'});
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
  await page.getByRole('button',{name:'Se connecter',exact:true}).waitFor();
  assert.equal(new URL(page.url()).hash,'#equipe');
  await page.getByRole('link',{name:'Accueil suivi'}).click();await title.waitFor();
  for(const path of ['#local','#demo','#installer']){await page.goto(base+path);await title.waitFor();}
  assert.deepEqual(exceptions,[]);
  console.log(width+'px : suivi public, confidentialité, erreurs, connexion et anciens accès désactivés');
  await context.close();
 }
}finally{await browser.close();}
