import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const user='11111111-1111-4111-8111-111111111111', site='22222222-2222-4222-8222-222222222222',
 id='33333333-3333-4333-8333-333333333333', ref='TG-AB12-CD34-EF56-AB78-CD90';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const fixture={
 token:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:user}},
 user:{id:user,factors:[]},cp_my_actor:{role:'agency',operator_id:'TG-9901',site_id:site},
 cp_search_contacts:{contacts:[],next:null},cp_transport_directory:{profiles:[],carriers:[]},cp_my_admin:{role:'dev_admin'},cp_my_city_colors:{},cp_city_colors:{},cp_admin_health:{schema_version:'fixture'},
 cp_page_parcels:{parcels:[{id,tracking_number:ref,status:'draft',created_at:'2026-12-18T10:00:00Z',data:{recipient:{city:'Meknès'}},events:[]}],next_cursor:null},
 cp_office_profiles:[{id:site,name:'Bureau fictif',kind:'both',city:'Meknès',address:'Rue fictive',country:'Maroc'}],
 cp_admin_team:{sites:[{id:site,name:'Bureau fictif',kind:'both',active:true}],invites:[],operators:[]}
};
const browser=await chromium.launch();
try{
 for(const profile of [{...devices['Pixel 7'],viewport:{width:360,height:800}},{viewport:{width:1440,height:900}}]){
  const context=await browser.newContext({...profile,locale:'fr-FR'});
  const p=await context.newPage();p.setDefaultTimeout(7500);
  const errors=[];p.on('pageerror',err=>errors.push(err.message));
  let connections=0;
  const guides=[];p.on('request',req=>{if(req.url().includes('/guides/v3/'))guides.push(req.url());});
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='token')connections++;
   if(!Object.hasOwn(fixture,name))return route.fulfill({status:404,json:{error:'fixture inconnue '+name}});
   return route.fulfill({json:fixture[name]});
  });
  await p.goto(base+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');
  await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await p.getByRole('button',{name:'Se connecter',exact:true}).click();
  await p.getByRole('heading',{name:'Colis du bureau'}).waitFor();
  assert.deepEqual(guides,[],'Pas de téléchargement au chargement');
  const help=p.getByRole('button',{name:'Tutoriel vidéo : Colis',exact:true});
  if(profile.viewport.width===360){
   const box=await help.boundingBox(); assert(box&&box.width>=44&&box.height>=44);
  }
  await help.click();
  const dialog=p.getByRole('dialog'), movie=dialog.locator('video');
  assert.match(await movie.getAttribute('src'),/parcels-fr\.mp4$/);
  await movie.evaluate(el=>el.play());
  await p.waitForFunction(()=>document.querySelector('[role=dialog] video,dialog video')?.currentTime>0.15);
  assert.equal(await movie.evaluate(el=>el.muted),false);
  assert.equal(await movie.evaluate(el=>el.captureStream().getAudioTracks().length),1,'Piste audio de la version sélectionnée');
  assert(guides.some(u=>u.endsWith('parcels-fr.mp4')));
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await p.getByRole('heading',{name:'Colis du bureau'}).waitFor();
  if(process.env.TEAM_DIR&&profile.viewport.width===360)await p.screenshot({path:process.env.TEAM_DIR+'/colispret-gestion-mobile.png',scale:'css'});
  await p.getByRole('button',{name:'الدارجة المغربية',exact:true}).click();
  const aryHelp=p.locator('.cp-tutorial-button').first();
  assert.match(await aryHelp.getAttribute('aria-label'),/[\u0600-\u06ff]/);
  await aryHelp.click();
  assert.match(await movie.getAttribute('src'),/parcels-ary\.mp4$/);
  await movie.evaluate(el=>el.play());
  await p.waitForFunction(()=>document.querySelector('[role=dialog] video,dialog video')?.currentTime>0.15);
  assert.equal(await movie.evaluate(el=>el.muted),false);
  assert.equal(await movie.evaluate(el=>el.captureStream().getAudioTracks().length),1,'Piste audio de la version sélectionnée');
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  const nav=p.getByRole('navigation',{name:'فضاء الفريق'});
  async function checkDock(){
   if(profile.viewport.width===360){
    assert.equal(await p.locator('.cp-mobile-dock .cp-work-links').count(),1);
    const dock=await p.locator('.cp-mobile-dock .cp-work-links').boundingBox(), screen=await p.locator('#contenu').boundingBox();
    assert(dock&&dock.y+dock.height>=profile.viewport.height-2,'Navigation tactile fixée en bas');
    assert(screen.y+screen.height<=dock.y+2,'Le contenu s’arrête au-dessus de la barre');
   }else assert.equal(await p.locator('.cp-work .cp-work-links').count(),1);
  }
  await checkDock();
  if(profile.viewport.width===360)for(const hit of await nav.getByRole('button').all()){
    const box=await hit.boundingBox();assert(box&&box.width>=44&&box.height>=44,'Cible tactile au moins 44 px');
  }
  for(const name of ['الكوليات','قرا QR ديال الكولي','دفتر الزبناء','النقل','الحسابات والصلاحيات','الإعدادات'])
   await nav.getByRole('button',{name,exact:true}).waitFor();
  await p.getByRole('heading',{name:'كوليات المكتب'}).waitFor();
  await p.getByRole('button',{name:'سجّل كولي جديد',exact:true}).waitFor();
  assert.equal(await p.locator('#contenu').getAttribute('dir'),'rtl');
  const code=p.locator('.cp-parcel-reference');
  assert.equal(await code.innerText(),ref);
  assert.equal(await p.locator('.status.draft').innerText(),'مسوّدة');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  assert.equal(await p.getByText('Meknès',{exact:true}).count(),1);
  if(process.env.TEAM_DIR)await p.screenshot({path:process.env.TEAM_DIR+'/team-darija-'+profile.viewport.width+'.png'});
  await nav.getByRole('button',{name:'الحسابات والصلاحيات',exact:true}).click();
  await p.getByRole('heading',{name:'التسيير',exact:true}).waitFor();
  await checkDock();
  if(profile.viewport.width===360){
   const tabs=p.getByRole('group',{name:'أقسام التسيير'});
   assert(await tabs.evaluate(el=>el.scrollWidth>el.clientWidth),'Le menu de gestion déborde dans sa propre zone');
   const box=await tabs.boundingBox(), cdp=await context.newCDPSession(p);
   const startX=Math.round(box.x+22),y=Math.round(box.y+box.height/2);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:startX,y}]});
   for(let dx=20;dx<=220;dx+=20){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:startX+dx,y}]});
    await p.waitForTimeout(19);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await p.waitForFunction(()=>Math.abs(document.querySelector('.cp-admin-nav').scrollLeft)>10);
   assert(await p.getByRole('heading',{name:'التسيير',exact:true}).isVisible(),'Balayer ne change pas de vue');
  }
  await p.getByRole('group',{name:'أقسام التسيير'}).getByRole('button',{name:'المكاتب',exact:true}).click();
  await p.getByRole('heading',{name:'زيد مكتب',exact:true}).waitFor();
  await checkDock();
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await p.getByRole('heading',{name:'معلومات الاتصال ديال المكاتب',exact:true}).waitFor();
  await checkDock();
  await p.getByRole('button',{name:'المدن والألوان',exact:true}).click();
  await p.getByRole('heading',{name:'ألوان الفرز حسب المدينة',exact:false}).waitFor();
  await p.locator('.cp-city-settings form>fieldset>input').fill('Rabat');
  await p.getByRole('button',{name:'اختار اللون',exact:true}).click();
  const palette=p.getByRole('dialog',{name:'اختار اللون',exact:true});
  assert.equal(await palette.locator('[data-city-color]').count(),42);
  await palette.getByRole('button',{name:'خضر الغابة #286c59'}).click();
  assert.equal(await p.locator('.cp-city-swatch').evaluate(el=>el.style.backgroundColor),'rgb(40, 108, 89)');
  const fr=p.getByRole('button',{name:'Français',exact:true});
  await fr.click();
  await p.getByRole('heading',{name:'Couleurs de tri par ville',exact:true}).waitFor();
  await checkDock();
  await p.getByRole('button',{name:'Carnet clients',exact:true}).click();
  await p.getByRole('heading',{name:'Carnet clients',exact:true}).last().waitFor();
  await p.getByRole('button',{name:'Nouvelle fiche',exact:true}).click();
  await p.getByRole('button',{name:'Enregistrer la fiche',exact:true}).waitFor();
  await checkDock();
  await p.getByRole('button',{name:'Transport',exact:true}).click();
  await p.getByRole('heading',{name:'Transporteurs',exact:true}).waitFor();
  await checkDock();
  assert.equal(await p.locator('#contenu').getAttribute('dir'),'ltr');
  assert.equal(connections,1,'Changing language must not reconnect or discard the active screen');
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(profile.viewport.width+' px : les six menus, la liste, les réglages et le retour FR en gardant la session.');
 }
}finally{await browser.close();}
