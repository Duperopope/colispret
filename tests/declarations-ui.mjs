import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const site='f9204ef7-d422-44e1-a23b-dfa229f37fce',id='c26e18ea-935a-4a36-8396-d183caa102fd';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const page=await browser.newPage({viewport:{width:390,height:820}});
 const errors=[],calls=[];let otherActive=true;
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('https://*.supabase.co/**',async route=>{
  const request=route.request(),name=new URL(request.url()).pathname.split('/').pop(),args=request.postDataJSON();
  calls.push({name,args});
  const parcel={id,status:'received',created_at:'2026-03-30T09:00:00Z',tracking_number:'TG-1111-2222-3333-4444-5555',data:{recipient:{city:'Fès',name:'PRIVATE_FIXTURE'},sender:{name:'PRIVATE_FIXTURE'}}};
  const item={id,reference:parcel.tracking_number,created_at:parcel.created_at,quantity:2,label:'Lampe <exemple>'};
  switch(name){
   case 'user':return route.fulfill({json:{id,factors:[]}});
   case 'token':return route.fulfill({json:{access_token:'test',refresh_token:'test',expires_in:3600,user:{id}}});
   case 'cp_my_actor':return route.fulfill({json:{user_id:id,site_id:site,role:'agency',operator_id:'TG-0001'}});
   case 'cp_my_parcel_permissions':return route.fulfill({json:{correct_contacts:false}});
   case 'cp_page_parcels':return route.fulfill({json:{parcels:[parcel],next_cursor:null}});
   case 'cp_get_parcel':return route.fulfill({json:parcel});
   case 'cp_city_colors':return route.fulfill({json:{}});
   case 'cp_activate_my_admin_invite':case 'cp_activate_my_admin':case 'cp_my_admin':return route.fulfill({json:null});
   case 'cp_declaration_sites':return route.fulfill({json:[
    ...(otherActive?[{id:'000-other',name:'Autre bureau actif',timezone:'Europe/Paris',active:true}]:[]),
    {id:site,name:'Test bureau',timezone:'Africa/Casablanca',active:true},
    {id:'000-archived',name:'Bureau historique',timezone:'Europe/Paris',active:false}]});
   case 'cp_weekly_declarations':return route.fulfill({json:args.p_after?{rows:[{...item,id:site,reference:null,label:'Objet refusé (exemple)',quantity:1}],next_cursor:null}:{rows:[item],next_cursor:id}});
   case 'cp_add_parcel_declaration':return route.fulfill({json:true});
   default:throw Error('RPC inattendue: '+name);
  }
 });
 const btn=name=>page.getByRole('button',{name,exact:true});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe');
 await page.getByLabel('Courriel').fill('agence@example.invalid');await page.getByLabel('Mot de passe').fill('test');
 await btn('Se connecter').click();
 await page.getByRole('button',{name:/Fès/}).click();
 await page.getByText('Signaler un objet',{exact:true}).click();
 await page.getByLabel('Objet',{exact:true}).fill('Lampe <exemple>');
 await page.getByLabel('Quantité',{exact:true}).fill('2');
 await btn('Ajouter au registre').click();
 await page.getByText('Objet ajouté au registre.').waitFor();
 const request=calls.find(x=>x.name==='cp_add_parcel_declaration').args;
 assert.equal(request.p_parcel_id,id);assert.equal(request.p_quantity,2);assert.equal(request.p_label,'Lampe <exemple>');
 await btn('Tous les colis').click();
 await btn('Registre des objets à signaler').click();
 await page.locator('.cp-reg-context bdi').filter({hasText:'Test bureau'}).waitFor();
 assert.equal(await page.getByRole('combobox',{name:'Bureau'}).count(),0);
 assert.equal(await page.getByLabel('Semaine du lundi').isVisible(),false);
 assert.equal(calls.filter(x=>x.name==='cp_weekly_declarations').length,0);
 if(process.env.TEAM_DIR)await page.screenshot({path:process.env.TEAM_DIR+'/registre-fr-actions.png'});
 await btn('Tutoriel vidéo : Objets à signaler').click();
 const tutorial=page.getByRole('dialog',{name:'Tutoriel vidéo : Objets à signaler'});
 assert.match(await tutorial.locator('video').getAttribute('src'),/guides\/v4\/declarations-fr\.mp4$/);
 await tutorial.locator('video').evaluate(video=>video.play());
 await page.waitForFunction(()=>document.querySelector('dialog video')?.currentTime>.15);
 await btn('Fermer').click();
 await tutorial.waitFor({state:'hidden'});
 await page.getByText('Bureau de saisie',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('Bureau du relevé').isVisible(),false);
 await page.getByRole('button',{name:/Signaler un objet Sans créer de colis/i}).click();
 await page.getByRole('heading',{name:'Signaler un objet sans colis'}).waitFor();
 if(process.env.TEAM_DIR)await page.screenshot({path:process.env.TEAM_DIR+'/registre-fr-saisie.png'});
 await page.getByLabel('Objet',{exact:true}).fill('Objet refusé');
 await btn('Ajouter au registre').click();
 await page.getByText('Objet ajouté au registre.').waitFor();
 assert.equal(calls.filter(x=>x.name==='cp_add_parcel_declaration').at(-1).args.p_parcel_id,null);
 await page.getByText('Fuseau horaire : Maroc (Casablanca)',{exact:true}).waitFor();
 await page.getByRole('button',{name:/Voir le relevé Consulter et imprimer par semaine/i}).click();
 assert.equal(calls.filter(x=>x.name==='cp_weekly_declarations').length,0);
 const office=page.getByLabel('Bureau du relevé');
 assert.equal(await office.inputValue(),site,'Le bureau de saisie est le choix par défaut');
 assert.match((await office.locator('option').allTextContents()).at(-1),/Retiré, historique uniquement/);
 await office.selectOption('000-other');
 await page.getByRole('button',{name:/Signaler un objet Sans créer de colis/i}).waitFor();
 otherActive=false;
 await btn('Actualiser').click();
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.cp-reg select option')).some(o=>o.value==='000-other'));
 assert.equal(await office.inputValue(),site,'Le bureau retiré n’est plus sélectionnable après actualisation');
 await page.getByLabel('Semaine du lundi').fill('2026-04-03');
 await btn('Semaine précédente').click();
 assert.equal(await page.getByLabel('Semaine du lundi').inputValue(),'2026-03-23');
 await btn('Semaine suivante').click();
 assert.equal(await page.getByLabel('Semaine du lundi').inputValue(),'2026-03-30');
 await btn('Afficher la semaine').click();
 await btn('Charger les objets suivants').waitFor();
 assert.equal(await btn('Imprimer le relevé').count(),0);
 await btn('Charger les objets suivants').click();
 await btn('Imprimer le relevé').waitFor();
 if(process.env.TEAM_DIR)await page.screenshot({path:process.env.TEAM_DIR+'/registre-fr-releve.png'});
 await page.evaluate(()=>{
  const original=document.body.append.bind(document.body);
  document.body.append=(...args)=>{
   original(...args);
   const frame=args.find(node=>node instanceof HTMLIFrameElement);
   if(frame)frame.contentWindow.print=()=>{window.printed=frame.contentDocument.body.textContent;window.printSource=frame.contentDocument.documentElement.outerHTML;};
  };
 });
 await btn('Imprimer le relevé').click();
 const printed=await page.evaluate(()=>window.printed);
 assert.match(printed,/Lampe <exemple>/);assert.match(printed,/2026-03-30/);assert.match(printed,/Maroc/);assert.match(printed,/Sans colis/);
 assert.doesNotMatch(printed,/PRIVATE_FIXTURE/);
 if(process.env.TEAM_DIR){
  const sample=await browser.newPage();
  await sample.setContent(await page.evaluate(()=>window.printSource));
  await sample.pdf({path:process.env.TEAM_DIR+'/releve-hebdomadaire-exemple.pdf',format:'A4',printBackground:true});
  await sample.close();
 }
 assert.equal(calls.find(x=>x.name==='cp_weekly_declarations').args.p_site_id,site);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.setViewportSize({width:320,height:760});
 await btn('الدارجة المغربية').click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 if(process.env.TEAM_DIR)await page.screenshot({path:process.env.TEAM_DIR+'/registre-darija-320.png'});
 await page.getByLabel('السيمانة من نهار الاثنين').waitFor();
 await btn('ڤيديو توضيحي : الحوايج اللي خاصك تبلّغ عليها').click();
 const localized=page.getByRole('dialog').locator('video');
 assert.match(await localized.getAttribute('src'),/guides\/v4\/declarations-ary\.mp4$/);
 await localized.evaluate(video=>video.play());
 await page.waitForFunction(()=>document.querySelector('dialog video')?.currentTime>.15);
 assert.deepEqual(errors,[]);
 console.log('Registre : saisie mobile, semaine, pagination et impression locale vérifiées.');
}finally{await browser?.close();await server.close();}
