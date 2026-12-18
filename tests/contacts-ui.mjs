// Disposable browser test; intercepts cloud requests. Never touches customer records.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const site='f9204ef7-d422-44e1-a23b-dfa229f37fce';
const id='c26e18ea-935a-4a36-8396-d183caa102fd';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const page=await browser.newPage({viewport:{width:390,height:820}});
 const errors=[];const api=[];
 const btn=name=>page.getByRole('button',{name,exact:true});
 const fake={id,kind:'customer',address:{name:'Mina Exemple',address:'12 rue des Tests',city:'Saint-Étienne',postalCode:'42100',country:'France'}};
 const find={...fake,id:site,address:{...fake.address,name:'Max Essai'}};
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('https://*.supabase.co/**',async route=>{
  const request=route.request(),name=new URL(request.url()).pathname.split('/').pop();
  const args=request.postDataJSON();api.push({name,args});
  switch(name){
   case 'user':return route.fulfill({json:{id,factors:[]}});
   case 'token':return route.fulfill({json:{access_token:'test',refresh_token:'test',expires_in:3600,user:{id}}});
   case 'cp_my_actor':return route.fulfill({json:{user_id:id,site_id:site,role:'agency',operator_id:'TG-0001'}});
   case 'cp_page_parcels':return route.fulfill({json:{parcels:[],next_cursor:null}});
   case 'cp_get_parcel':return route.fulfill({json:null});
   case 'cp_list_parcels':
   case 'cp_city_colors':return route.fulfill({json:[]});
   case 'cp_activate_my_admin_invite':case 'cp_activate_my_admin':
   case 'cp_my_admin':return route.fulfill({json:null});
   case 'cp_dispatch_options':return route.fulfill({json:{depots:[{id,name:'Dépôt A'}],profiles:[{id,first_name:'Jean',last_name:'Exemple',vehicles:[]}]}});
   case 'cp_search_contacts':assert.equal(args.p_kind,'customer');return route.fulfill({json:args.p_after?{contacts:[find],next:null}:{contacts:[fake],next:args.p_query?id:null}});
   case 'cp_save_contact':{
    assert.equal(args.p_kind,'customer');
    assert.equal(args.p_address.name,'Mina Modifiée');
    assert.equal(args.p_address.firstName,'Mina');
    assert.equal(args.p_address.lastName,'Modifiée');
    assert.ok(!('_single' in args.p_address));
    assert.equal(args.p_id,id);
    fake.address=args.p_address;return route.fulfill({json:fake});
   }
   default:throw new Error('RPC inattendue : '+name);
  }
 });
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe');
 await page.getByLabel('Courriel').fill('agence@example.com');await page.getByLabel('Mot de passe').fill('test');
 await btn('Se connecter').click();
 await btn('Carnet clients').click();
 await btn('Modifier Mina Exemple').click();
 assert.equal(await page.getByLabel('Nom complet ou raison sociale').inputValue(),'Mina Exemple');
 await btn('Séparer nom et prénom').click();
 const last=page.getByLabel('Nom',{exact:true}),first=page.getByLabel('Prénom',{exact:true});
 assert.equal(await last.inputValue(),'');
 assert.equal(await first.inputValue(),'');
 await last.fill('Modifiée');
 await first.fill('M'.repeat(62));
 assert.equal(await first.evaluate(el=>el.checkValidity()),false);
 await first.fill('Mina');
 assert.equal(await first.evaluate(el=>el.checkValidity()),true);
 await btn('Enregistrer la fiche').click();
 await page.getByText('Fiche enregistrée.').waitFor();
 await page.getByRole('searchbox').fill('Saint Etienne');
 await page.getByRole('searchbox').press('Enter');
 await btn('Afficher la suite').click();
 await btn('Modifier Max Essai').waitFor();
 assert.equal(api.filter(x=>x.name==='cp_search_contacts').at(-1).args.p_after,id);
 await btn('Retour aux colis').click();
 await btn('Créer un colis').click();
 await btn('Choisir un expéditeur dans le carnet').click();
 await btn('Choisir Mina Modifiée').click();
 assert.equal(await page.locator('[name="sender.name"]').inputValue(),'Mina Modifiée');
 assert.equal(await page.locator('[name="sender.postalCode"]').inputValue(),'42100');
 assert.equal(await page.locator('[name="recipient.name"]').inputValue(),'');
 await btn('Choisir un destinataire dans le carnet').click();
 await btn('Choisir Mina Modifiée').click();
 assert.equal(await page.locator('[name="recipient.name"]').inputValue(),'Mina Modifiée');
 assert.equal(await page.locator('[name="recipient.postalCode"]').inputValue(),'42100');
 assert.equal(await page.locator('[name="recipient.lastName"]').inputValue(),'Modifiée');
 assert.equal(await page.locator('[name="sender.firstName"]').inputValue(),'Mina');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await btn('Entreprise ou nom unique').last().click();
 await page.locator('[name="recipient.name"]').fill('Société Test');
 const formData=await page.locator('[name="recipient.name"]').evaluate(el=>Object.fromEntries(new FormData(el.form)));
 assert.equal(formData['recipient.name'],'Société Test');
 assert.ok(!('recipient.lastName' in formData));
 assert.equal(await page.locator('[name="sender.name"]').inputValue(),'Mina Modifiée');
 assert.deepEqual(errors,[]);
 console.log('Carnet : écran agence, édition, recherche paginée et remplissage du formulaire vérifiés.');
}finally{await browser?.close();await server.close();}
