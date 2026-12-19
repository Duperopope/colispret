import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',uid='11111111-1111-4111-8111-111111111111';
const factor='33333333-3333-4333-8333-333333333333';
const token=(key,aal)=>key+'.'+Buffer.from(JSON.stringify({aal})).toString('base64url')+'.fixture';
const session=(key,aal)=>({access_token:token(key,aal),refresh_token:key,expires_in:3600,user:{id:uid,email:'test@example.invalid'}});
const when=new Date().toISOString();
try{
 for(const [status,width] of [['delivered',320],['stored',390],['draft',1440]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820}});
  const p=await c.newPage(),mutations=[],pageErrors=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>pageErrors.push(e.message));
  let attempts=0,mfa=0,localLogout=0;
  let row={id,source_site_id:site,tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status,created_at:when,
   data:{ref:'ARCHIVE-01',sender:{name:'Déposant fictif'},recipient:{name:'Contact fictif'}},events:[]};
  const action=()=>row?.archived?'restore':status==='draft'?'delete':status==='stored'?'blocked':'archive';
  await p.route('https://*.supabase.co/**',route=>{
   const req=route.request(),u=new URL(req.url()),name=u.pathname.split('/').pop(), bearer=req.headers().authorization;
   if(name==='token'){
    assert.equal(u.searchParams.get('grant_type'),'password');const a=req.postDataJSON();
    assert.equal(a.email,'test@example.invalid');
    if(a.password==='incorrect')return route.fulfill({status:400,json:{code:'invalid_credentials'}});
    assert.equal(a.password,'fictif only');
    return route.fulfill({json:++attempts===1?session('main','aal2'):session('pending','aal1')});
   }
   if(name==='user')return route.fulfill({json:{...session('main','aal2').user,factors:[{id:factor,factor_type:'totp',status:'verified'}]}});
   if(name==='challenge'){assert.equal(bearer,'Bearer '+token('pending','aal1'));return route.fulfill({json:{id:site}});}
   if(name==='verify'){
    assert.equal(bearer,'Bearer '+token('pending','aal1'));assert.deepEqual(req.postDataJSON(),{challenge_id:site,code:'123456'});
    mfa++;
    return route.fulfill({json:session('fresh','aal2')});
   }
   if(name==='logout'){assert.equal(u.searchParams.get('scope'),'local');assert.equal(bearer,'Bearer '+token('pending','aal1'));localLogout++;return route.fulfill({status:204});}
   if(name==='cp_admin_parcel_removal_options')return route.fulfill({json:{status:row.status,status_revision:0,revision:row.removal_revision||0,action:action(),blocked:status==='stored'?'active':null}});
   if(name==='cp_admin_apply_parcel_removal'){
    assert.equal(bearer,'Bearer '+token('fresh','aal2'));
    const a=req.postDataJSON();mutations.push(a);
    assert.deepEqual(a,{p_parcel_id:id,p_action:action(),p_expected_revision:row.removal_revision||0,
     p_expected_status:status,p_expected_status_revision:0,p_reason:'Vérification fictive'});
    if(a.p_action==='delete')row=null;
    else row={...row,archived:a.p_action==='archive',removal_revision:(row.removal_revision||0)+1};
    return route.fulfill({json:{id,action:a.p_action}});
   }
   const data={cp_my_actor:{user_id:uid,role:'agency',site_id:site,operator_id:'TG-9901'},cp_my_admin:{role:'dev_admin'},
    cp_city_colors:{},cp_get_parcel:row,cp_page_parcels:{parcels:row&&!row.archived?[row]:[],next_cursor:null},
    cp_admin_archived_parcels:{parcels:row?.archived?[row]:[],next_cursor:null},cp_admin_held_parcels:{parcels:[],next_cursor:null}};
   assert(Object.hasOwn(data,name),'RPC imprévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');
  await p.getByLabel('Mot de passe').fill('fictif only');await button('Se connecter').click();
  await p.locator('.cp-parcel-row').filter({hasText:'ARCHIVE-01'}).click();
  await button(status==='draft'?'Supprimer le brouillon':'Retirer / archiver').click();
  const dialog=p.getByRole('dialog');
  if(status==='stored'){
   await dialog.getByText(/Ce colis est encore dans le circuit/).waitFor();
   assert.equal(await dialog.getByLabel('Votre mot de passe administrateur').count(),0);
   assert.equal(attempts,1);assert.equal(mutations.length,0);
   await c.close();continue;
  }
  async function password(value){
   await dialog.getByLabel('Motif de la modification').fill('Vérification fictive');
   await dialog.getByLabel('Votre mot de passe administrateur').fill(value);
   await button('Vérifier mon mot de passe',dialog).click();
  }
  await password('incorrect');
  await dialog.getByRole('alert').getByText(/Adresse ou mot de passe incorrect/).waitFor();
  assert.equal(await dialog.getByLabel('Votre mot de passe administrateur').inputValue(),'');
  await password('fictif only');
  await dialog.getByLabel('Code à 6 chiffres de l’application').waitFor();
  await button('Annuler',dialog).click();
  assert.equal(mutations.length,0); assert.equal(mfa,0);
  await p.waitForTimeout(100);assert.equal(localLogout,1);
  await button(status==='draft'?'Supprimer le brouillon':'Retirer / archiver').click();
  await password('fictif only');
  await dialog.getByLabel('Code à 6 chiffres de l’application').fill('123456');
  await button(status==='draft'?'Confirmer la suppression':'Confirmer l’archivage',dialog).click();
  await p.getByText(status==='draft'?'Brouillon supprimé.':'Colis archivé.',{exact:true}).waitFor();
  assert.equal(mutations.length,1);
  if(status==='delivered'){
   await button('Colis archivés').click();
   await p.getByRole('region',{name:'Colis archivés'}).getByRole('button',{name:/ARCHIVE-01/}).click();
   await p.getByText('Colis archivé. Le dossier et le suivi sont conservés.',{exact:true}).waitFor();
   await button('Restaurer le colis').click();
   await password('fictif only');
   await dialog.getByLabel('Code à 6 chiffres de l’application').fill('123456');
   await button('Confirmer la restauration',dialog).click();
   await p.getByText('Colis restauré.',{exact:true}).waitFor();
   await p.locator('.cp-parcel-row').filter({hasText:'ARCHIVE-01'}).waitFor();
   assert.equal(mutations.length,2);
  }
  assert.deepEqual(pageErrors,[]);
  await c.close();
 }
 console.log('Retrait : mot de passe Supabase, annulation sûre, TOTP requis, brouillon, archive et restauration.');
}finally{await browser.close();}
