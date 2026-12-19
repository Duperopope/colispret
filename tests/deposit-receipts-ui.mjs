import {chromium} from 'playwright';
import {checkPrintedParcelQR} from './check-printed-parcel-qr.mjs';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const site='f9204ef7-d422-44e1-a23b-dfa229f37fce',id='c26e18ea-935a-4a36-8396-d183caa102fd',other='c26e18ea-935a-4a36-8396-d183caa102fe';
const groupId='abfe6980-aaaa-4b79-bc89-87e1e3bd7ded';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const page=await browser.newPage({viewport:{width:375,height:820}});
 page.setDefaultTimeout(7500);
 let parcels=[],group=null,attempts=[],badGroup=false;
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('https://*.supabase.co/**',async route=>{
  const request=route.request(),name=new URL(request.url()).pathname.split('/').pop(),args=request.postDataJSON();
  const reply=json=>route.fulfill({json});
  switch(name){
   case 'user':return reply({id,factors:[]});
   case 'token':return reply({access_token:'test',refresh_token:'test',expires_in:3600,user:{id}});
   case 'cp_my_actor':return reply({user_id:id,site_id:site,role:'agency',operator_id:'TG-0001'});
   case 'cp_page_parcels':return reply({parcels,next_cursor:null});
   case 'cp_get_parcel':return reply(parcels.find(p=>p.id===args.p_id)||null);
   case 'cp_city_colors':return reply({});
   case 'cp_activate_my_admin_invite':case 'cp_activate_my_admin':case 'cp_my_admin':return reply(null);
   case 'cp_dispatch_options':return reply({depots:[{id:site,name:'Dépôt A'}],profiles:[{id:site,first_name:'Jean',last_name:'Exemple',vehicles:[]}],carriers:[]});
   case 'cp_create_deposit_receipt':{
    attempts.push(args);
    assert.deepEqual(args.p_items.map(p=>[p.ref,p.weight]),[['Boîte A',1],['Boîte B',2]]);
    if(!group){
     parcels=args.p_items.map((p,i)=>({id:i?other:id,deposit_receipt_id:groupId,source_site_id:site,receipt_position:i+1,status:'draft',
      tracking_number:i?'TG-BBBB-2222-3333-4444-5555':'TG-AAAA-2222-3333-4444-5555',
      created_at:'2026-03-30T09:00:00Z',events:[],data:{...args.p_contacts,...p}}));
     group={id:groupId,created_at:'2026-03-30T09:00:00Z',parcels};
     return route.abort('failed');
    }
    assert.equal(args.p_request_id,attempts[0].p_request_id);
    return reply(group);
   }
   case 'cp_get_deposit_receipt':return reply(parcels.some(p=>p.id===args.p_parcel_id)?badGroup?{...group,parcels:[group.parcels[0],group.parcels[0]]}:group:null);
   default:errors.push(name);return route.abort();
  }
 });
 const btn=name=>page.getByRole('button',{name,exact:true});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe');
 await page.getByLabel('Courriel').fill('agence@example.invalid');await page.getByLabel('Mot de passe').fill('test');
 await btn('Se connecter').click();
 await btn('Créer un colis').click();
 await page.locator('[name=depot]').selectOption(site);
 await page.locator('[name=profile]').selectOption(site);
 for(const prefix of ['sender','recipient']){
  await page.locator(`[name="${prefix}.firstName"]`).fill('Exemple '+prefix);
  await page.locator(`[name="${prefix}.lastName"]`).fill("Fixture");
  await page.locator(`[name="${prefix}.address"]`).fill('1 rue de Test');
  await page.locator(`[name="${prefix}.city"]`).fill(prefix==='sender'?'Lyon':'Fès');
 }
 await page.getByLabel('Nombre de colis sur ce bon').selectOption('2');
 await page.locator('[name=ref]').fill('Boîte A');await page.locator('[name=weight]').fill('1');
 await page.locator('[name=ref-1]').fill('Boîte B');await page.locator('[name=weight-1]').fill('2');
 await btn('Créer le bon et les colis').click();
 await btn('Réessayer le même bon').click();
 await page.locator('.cp-preview-pages').waitFor();
 assert.equal(await page.locator('.cp-sheet').count(),1);
 assert.match(await page.locator('.cp-preview-pages').innerText(),/Bon de dépôt groupé/);
 assert.match(await page.locator('.cp-preview-pages').innerText(),/TG-AAAA/);
 assert.match(await page.locator('.cp-preview-pages').innerText(),/TG-BBBB/);
 await page.locator('#cp-print-format').selectOption('thermal');
 await page.waitForFunction(()=>document.querySelectorAll('.cp-sheet').length===2);
 const qr=await page.locator('.cp-preview-pages .cp-qr img, .cp-preview-pages img.cp-qr').evaluateAll(nodes=>nodes.map(x=>x.src));
 assert.equal(qr.length,2);
 assert.notEqual(qr[0],qr[1]);
 await checkPrintedParcelQR(page,[id,other],'Deux étiquettes thermiques depuis le bon groupé');
 await btn('Retour').click();
 await btn('Tous les colis').click();
 await page.getByRole('button',{name:/Boîte B/}).click();
 await btn('Étiquette QR').click();
 await page.locator('.cp-thermal').waitFor();
 assert.equal(await page.locator('.cp-thermal').count(),1,'Étiquette individuelle même dans un bon groupé');
 assert.match(await page.locator('.cp-thermal').innerText(),/TG-BBBB/);
 await checkPrintedParcelQR(page,[other],'Étiquette individuelle depuis le deuxième colis du bon');
 assert.equal(await page.locator('#cp-print-format option[value=dossier]').count(),0,'Le dossier groupé ne se compose pas depuis une seule étiquette');
 await btn('Retour').click();
 badGroup=true;await btn('Tout imprimer').click();
 await page.getByRole('alert').getByText(/Le bon de dépôt est indisponible/).waitFor();
 assert.equal(await page.locator('.cp-preview-toolbar').count(),0,'Un groupe incomplet ou incohérent ne s’imprime pas');
 badGroup=false;await btn('Tout imprimer').click();
 await page.locator('.cp-receipt + .cp-a4 + .cp-slip + .cp-slip + .cp-manifest').waitFor();
 assert.equal(await page.locator('.cp-sheet').count(),5);
 assert.equal(await page.locator('.cp-a4 img.cp-qr').count(),2);
 const allCodes=await page.locator('.cp-a4 img.cp-qr').evaluateAll(nodes=>nodes.map(node=>node.src));
 assert.equal(new Set(allCodes).size,2,'Un QR unique par colis');
 await checkPrintedParcelQR(page,[id,other],'Dossier A4 complet depuis le deuxième colis');
 assert.equal(await page.locator('.cp-receipt').count(),1);
 assert.equal(await page.locator('.cp-thermal').count(),0,'Ne pas mélanger le papier A4 et thermique');
 const printed=await mkdtemp(join(tmpdir(),'colispret-dossier-'));
 try{
  const path=join(printed,'dossier.pdf');
  await page.pdf({path,preferCSSPageSize:true,printBackground:true});
  const info=execFileSync('pdfinfo',['-f','1','-l','5',path],{encoding:'utf8'});
  assert.match(info,/Pages:\s+5\b/);
  const sizes=[...info.matchAll(/Page\s+\d+ size:\s+([\d.]+) x ([\d.]+) pts/g)];
  assert.equal(sizes.length,5,'Cinq pages physiques, aucun saut blanc');
  for(const size of sizes){
   assert(Math.abs(Number(size[1])*25.4/72-210)<.2,'Largeur A4 réelle');
   assert(Math.abs(Number(size[2])*25.4/72-297)<.2,'Hauteur A4 réelle');
  }
  const contents=execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'});
  for(const heading of [/Bon de dépôt groupé/,/ÉTIQUETTE COLIS/i,/Bon de livraison/,/Liste de remise/])assert.match(contents,heading);
 }finally{await rm(printed,{recursive:true,force:true});}
 await btn('Retour').click();
 await btn('Liste de remise groupée').click();
 await page.locator('.cp-manifest').waitFor();
 assert.equal(await page.locator('.cp-sheet').count(),1);
 await btn('Retour').click();
 await btn('Bon de dépôt groupé').click();
 await page.locator('.cp-preview-pages').waitFor();
 assert.match(await page.locator('.cp-preview-pages').innerText(),/Boîte A/);
 await btn('Retour').click();
 await btn('Tous les colis').click();
 await btn('Impression par lot').click();
 for(const label of ['Boîte A','Boîte B'])await page.getByRole('checkbox',{name:new RegExp('^Sélectionner le colis '+label)}).check();
 await btn('Aperçu du lot').click();
 await page.locator('#cp-print-format').selectOption('counter');
 await page.locator('.cp-receipt + .cp-a4').waitFor();
 assert.equal(await page.locator('.cp-receipt').count(),1,'Un seul bon pour les membres d’un même dépôt dans le lot');
 assert.equal(await page.locator('.cp-a4 .cp-label').count(),2,'Deux étiquettes distinctes dans le lot');
 await checkPrintedParcelQR(page,[id,other],'Bons et étiquettes de plusieurs colis groupés');
 assert.match(await page.locator('.cp-receipt').innerText(),/Bon de dépôt groupé/);
 assert.deepEqual(errors,[]);
 console.log('Bon multi-colis : création, reprise, réimpression et QR distincts vérifiés.');
}finally{await browser?.close();await server.close();}
