import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const origin='15000000-0000-4000-8000-000000000001', office='15000000-0000-4000-8000-000000000002';
const legacy='15000000-0000-4000-8000-000000000003',empty='15000000-0000-4000-8000-000000000004';
const session={access_token:'fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:'fixture'}};
let sites=[{id:origin,kind:'agency',name:'Bureau test départ',active:true},
 {id:legacy,kind:'agency',name:'Bureau ancien',active:false},{id:empty,kind:'agency',name:'Bureau inutilisé',active:false}];
const width=Number(process.env.CP_ARCHIVE_WIDTH)||360;
const p=await browser.newPage({viewport:{width,height:720},isMobile:width<600,hasTouch:width<600,locale:'fr-FR'});
let blocker='CP_SITE_HAS_OPEN_PARCELS',previewBlocked=true,writes=0,renames=0,deletes=0,revision='7',admin={role:'dev_admin'};
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7500);
try{
 await p.route('https://*.supabase.co/**',async route=>{
  const req=route.request(), name=new URL(req.url()).pathname.split('/').pop(), args=req.postDataJSON();
  let json;
  switch(name){
   case 'token':json=session;break;
   case 'cp_my_actor':json={role:'agency',operator_id:'TG-9901',site_id:origin};break;
   case 'cp_my_admin':json=admin;break;
   case 'cp_admin_health':json={schema_version:'fixture'};break;
   case 'cp_admin_team':json={sites,invites:[],operators:[]};break;
   case 'cp_city_colors':json={};break;
   case 'cp_page_parcels':json={parcels:[],next_cursor:null};break;
   case 'cp_admin_add_site':
    assert.deepEqual(args,{p_name:'Bureau fictif Casablanca',p_kind:'both'});
    json={id:office,kind:'both',name:args.p_name,active:true};sites.push(json);break;
   case 'cp_admin_rename_site': {
    renames++;
    assert.equal(args.p_site_id,origin);
    const target=sites.find(s=>s.id===origin);
    if(renames===1){
     assert.deepEqual(args,{p_site_id:origin,p_expected_name:'Bureau test départ',p_name:'Bureau départ Lyon'});
     sites=sites.map(s=>s.id===origin?{...s,name:'Bureau édité ailleurs'}:s);
     return route.fulfill({status:400,json:{code:'55000',message:'CP_SITE_RENAME_CONFLICT'}});
    }
    assert.equal(args.p_expected_name,target.name);
    json={...target,name:args.p_name};sites=sites.map(s=>s.id===origin?json:s);
    break;
   }
   case 'cp_admin_enable_dual_site':
    assert.deepEqual(args,{p_site_id:origin});sites=sites.map(s=>s.id===origin?{...s,kind:'both'}:s);json=true;break;
   case 'cp_admin_site_retirement_preview':
    assert.equal(args.p_site_id,office);
    json={active:true,parcels:previewBlocked?[{stage:2,status:'labelled',total:1,arrival:1,departure:0,both:0}]:[],accounts:0,pending_invites:0,linked_transport:0};
    break;
   case 'cp_admin_site_archive_preview': {
    const target=sites.find(s=>s.id===args.p_site_id);
    assert(target&&!target.active);
    const dependencies=target.id===legacy?{'cp_private.parcels':2,operational_audit:1}:{};
    json={site_id:target.id,name:target.name,kind:target.kind,revision,dependencies,can_delete:target.id===empty};
    break;
   }
   case 'cp_admin_delete_unused_site':
    assert.deepEqual(args,{p_site_id:empty,p_expected_revision:revision,p_expected_name:'Bureau inutilisé'});
    deletes++;
    if(deletes===1){revision='8';return route.fulfill({status:409,json:{code:'40001',message:'CP_SITE_ARCHIVE_STALE'}});}
    sites=sites.filter(s=>s.id!==empty);
    json={id:empty,deleted:true};break;
   case 'cp_admin_set_site_active':
    writes++;assert.equal(args.p_site_id,office);
    if(blocker){previewBlocked=true;return route.fulfill({status:400,json:{code:'55000',message:blocker}});}
    sites=sites.map(s=>s.id===office?{...s,active:args.p_active}:s);
    json=true;break;
   default:throw Error('RPC inattendue: '+name);
  }
  await route.fulfill({json});
 });
 const button=name=>p.getByRole('button',{name,exact:true});
 async function login(){
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('admin@example.invalid');
  await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
 }
 await login();
 await button('Comptes et accès').click();
 await p.getByRole('group',{name:'Sections d’administration'}).getByRole('button',{name:'Bureaux',exact:true}).click();
 const lanes=p.getByRole('group',{name:'Listes de bureaux'});
 const activeTab=lanes.getByRole('button',{name:'Bureaux actifs',exact:true});
 const archivedTab=lanes.getByRole('button',{name:'Bureaux archivés',exact:true});
 await archivedTab.click();
 const archives=p.getByRole('region',{name:'Bureaux archivés',exact:true});
 const old=archives.getByRole('listitem').filter({hasText:'Bureau ancien'});
 const unused=archives.getByRole('listitem').filter({hasText:'Bureau inutilisé'});
 const detail=archives.getByRole('region',{name:'Détail du bureau archivé'});
 await old.getByRole('button',{name:'Voir les rattachements'}).click();
 await detail.getByText('Colis : 2',{exact:true}).waitFor();
 await detail.getByText('Journal des opérations : 1',{exact:true}).waitFor();
 assert.equal(await detail.getByRole('button',{name:'Supprimer ce bureau inutilisé'}).count(),0);
 await unused.getByRole('button',{name:'Voir les rattachements'}).click();
 await detail.getByRole('button',{name:'Supprimer ce bureau inutilisé'}).click();
 const confirmed=detail.getByRole('group',{name:'Confirmer la suppression du bureau'});
 await confirmed.waitFor();assert.equal(deletes,0);
 await detail.getByRole('button',{name:'Annuler',exact:true}).click();
 assert.equal(deletes,0);
 await detail.getByRole('button',{name:'Supprimer ce bureau inutilisé'}).click();
 await confirmed.getByRole('button',{name:'Confirmer la suppression définitive'}).click();
 await detail.getByRole('alert').getByText(/changé entre-temps/).waitFor();
 assert.equal(deletes,1);assert(await unused.isVisible());
 await detail.getByRole('button',{name:'Vérifier à nouveau'}).click();
 await detail.getByRole('button',{name:'Supprimer ce bureau inutilisé'}).click();
 await confirmed.getByRole('button',{name:'Confirmer la suppression définitive'}).click();
 await p.getByText('Bureau inutilisé supprimé.',{exact:true}).waitFor();
 assert.equal(deletes,2);assert.equal(await unused.count(),0);assert(await old.isVisible());
 await activeTab.click();
 await button('Activer départ et arrivée').click();
 assert.equal(await p.getByRole('region',{name:'Confirmer le retrait du bureau',exact:true}).count(),0);
 await button('Confirmer départ et arrivée').click();
 const originRow=p.getByRole('listitem').filter({hasText:'Bureau test départ'});
 await originRow.getByText('Départ et arrivée activés',{exact:true}).waitFor();
 assert.equal(await originRow.getByRole('button',{name:'Activer départ et arrivée'}).count(),0);
 assert.equal(await originRow.getByRole('button',{name:'Retirer le bureau'}).textContent(),'Retirer le bureau');
 assert.equal(writes,0,'L’activation du double rôle n’archive aucun bureau');
 const renameForm=p.getByRole('form',{name:'Renommer le bureau',exact:true});
 await originRow.getByRole('button',{name:'Renommer le bureau',exact:true}).click();
 await renameForm.getByLabel('Nouveau nom du bureau').fill('Ne pas enregistrer');
 await renameForm.getByRole('button',{name:'Annuler',exact:true}).click();
 assert.equal(renames,0);
 await originRow.getByRole('button',{name:'Renommer le bureau',exact:true}).click();
 await renameForm.getByLabel('Nouveau nom du bureau').fill('  Bureau départ Lyon  ');
 await renameForm.getByRole('button',{name:'Enregistrer',exact:true}).click();
 await renameForm.getByRole('alert').getByText(/depuis l’ouverture de la fiche/).waitFor();
 const refreshedRow=p.getByRole('listitem').filter({hasText:'Bureau édité ailleurs'});
 await refreshedRow.getByRole('button',{name:'Renommer le bureau',exact:true}).click();
 assert.equal(await renameForm.getByLabel('Nouveau nom du bureau').inputValue(),'Bureau édité ailleurs');
 await renameForm.getByLabel('Nouveau nom du bureau').fill('  Bureau départ Lyon  ');
 await renameForm.getByRole('button',{name:'Enregistrer',exact:true}).click();
 await p.getByText('Bureau renommé.').waitFor();
 await p.getByRole('listitem').filter({hasText:'Bureau départ Lyon'}).getByText('Départ et arrivée activés',{exact:true}).waitFor();
 assert.equal(renames,2);
 await p.getByLabel('Nom du bureau').fill('Bureau fictif Casablanca');await button('Ajouter le bureau').click();
 await p.getByText('Bureau ajouté.').waitFor();
 const bureau=p.getByRole('listitem').filter({hasText:'Bureau fictif Casablanca'});
 await bureau.getByRole('button',{name:'Retirer le bureau'}).click();
 const confirmation=p.getByRole('region',{name:'Confirmer le retrait du bureau',exact:true});
 await confirmation.getByText('1 colis · Étiqueté · Arrivée',{exact:true}).waitFor();
 await confirmation.getByText('Ce bureau reste actif.',{exact:true}).waitFor();
 assert.equal(await confirmation.getByRole('button',{name:'Confirmer le retrait du bureau',exact:true}).isEnabled(),false);
 assert.equal(writes,0,'Aucune écriture avant confirmation');
 await confirmation.getByRole('button',{name:'Annuler',exact:true}).click();
 assert.equal(writes,0);
 await bureau.getByRole('button',{name:'Retirer le bureau'}).click();
 await confirmation.getByText('Ce bureau reste actif.',{exact:true}).waitFor();
 previewBlocked=false;
 await confirmation.getByRole('button',{name:'Vérifier à nouveau',exact:true}).click();
 await confirmation.getByRole('button',{name:'Confirmer le retrait du bureau',exact:true}).click();
 await confirmation.getByRole('alert').getByText(/Ce bureau a des colis en cours/).waitFor();
 assert(await bureau.isVisible());
 await confirmation.getByText('Ce bureau reste actif.',{exact:true}).waitFor();
 blocker=null;previewBlocked=false;
 await confirmation.getByRole('button',{name:'Vérifier à nouveau',exact:true}).click();
 await confirmation.getByRole('button',{name:'Confirmer le retrait du bureau',exact:true}).click();
 await p.getByText('Bureau retiré. L’historique est conservé.').waitFor();
 await archives.getByRole('listitem').filter({hasText:'Bureau fictif Casablanca'}).waitFor();
 assert.equal(await archivedTab.getAttribute('aria-pressed'),'true');
 await bureau.getByRole('button',{name:'Réactiver le bureau'}).click();
 await button('Confirmer la réactivation du bureau').click();
 await p.getByText('Bureau réactivé.',{exact:true}).waitFor();
 assert(await bureau.getByRole('button',{name:'Retirer le bureau'}).isVisible());
 assert.equal(writes,3);
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
 assert.deepEqual(errors,[]);
 console.log('Bureaux mobile : ajout, annulation sans écriture, renommage concurrent, blocage explicite, archive et réactivation.');
}finally{await browser.close();}
