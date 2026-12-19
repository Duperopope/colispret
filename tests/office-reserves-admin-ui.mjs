import {chromium,devices} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe';
 for(const width of [320,1440]){
  const context=await browser.newContext(width<400?{...devices['Pixel 7'],viewport:{width,height:820}}:{viewport:{width,height:920}});
  const page=await context.newPage(), writes=[],errors=[],items=[];
  const id='22222222-2222-4222-8222-222222222222';
  const uid='11111111-1111-4111-8111-111111111111';
  page.setDefaultTimeout(7500);page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_admin_office_reserves'){
    assert.deepEqual(route.request().postDataJSON(),{p_site_id:id});
    return route.fulfill({json:items});
   }
   if(name==='cp_admin_add_reserve'){
    const a=route.request().postDataJSON();writes.push(a);
    assert.deepEqual(a,{p_site_id:id,p_name:'Réserve nord'});
    items.push({id:'reserve-1',name:a.p_name,active:true});
    return route.fulfill({json:items[0]});
   }
   if(name==='cp_admin_set_reserve_active'){
    const a=route.request().postDataJSON();writes.push(a);
    assert.deepEqual(a,{p_site_id:id,p_reserve_id:'reserve-1',p_expected_active:items[0].active,p_active:!items[0].active});
    items[0].active=a.p_active;
    return route.fulfill({json:items[0]});
   }
   const data={token:{access_token:'fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:uid}},
    cp_my_actor:{user_id:uid,role:'agency',operator_id:'TG-0001',site_id:id},cp_my_admin:{role:'dev_admin'},
    cp_city_colors:{},cp_page_parcels:{parcels:[],next_cursor:null},
    cp_admin_team:{sites:[{id,name:'Bureau fictif',kind:'both',active:true}],operators:[],invites:[]},
    cp_admin_health:{schema_version:'fixture'}};
   assert(Object.hasOwn(data,name),name);return route.fulfill({json:data[name]});
  });
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  await page.goto(url);
  await page.getByLabel('Courriel').fill('staff@example.invalid');await page.getByLabel('Mot de passe').fill('fixture');
  await button('Se connecter').click();await button('Comptes et accès').click();await button('Bureaux',page.locator('[data-team-admin]')).click();
  await button('Gérer les réserves').click();
  const dialog=page.getByRole('dialog',{name:'Réserves du bureau'});
  await dialog.getByText('Aucune réserve configurée.',{exact:false}).waitFor();
  await dialog.getByLabel('Nom de la réserve').fill('Réserve nord');
  await button('Ajouter la réserve',dialog).click();await dialog.getByText('Réserve ajoutée.',{exact:true}).waitFor();
  await button('Retirer la réserve : Réserve nord',dialog).click();
  await dialog.getByText('Réserve retirée.',{exact:false}).waitFor();
  await button('Réactiver la réserve : Réserve nord',dialog).click();
  await dialog.getByText('Réserve réactivée.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(writes.length,3);assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('Réserves de bureau : ajout, retrait et réactivation, 320/1440 px, aucun appel réel.');
}finally{await browser?.close();await server.close();}
