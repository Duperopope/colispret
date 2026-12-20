import {chromium,devices} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connectedParcelQR} from '../src/parcel-qr.js';

const server=await createServer({server:{host:'127.0.0.1',port:0}});
const site='f9204ef7-d422-44e1-a23b-dfa229f37fce',groupId='abfe6980-aaaa-4b79-bc89-87e1e3bd7ded';
const ids=['c26e18ea-935a-4a36-8396-d183caa102fd','c26e18ea-935a-4a36-8396-d183caa102fe','c26e18ea-935a-4a36-8396-d183caa102ff'];
const contacts={
 sender:{name:'Déposant fictif',address:'12 rue de l’Exemple',city:'Saint-Étienne',postalCode:'42000',country:'France'},
 recipient:{name:'عميل وهمي',address:'عمارة الريان الطابق الرابع الشقة سبعة شارع مولاي يوسف',city:'الدار البيضاء والنواحي الكبرى',postalCode:'50000',country:'المملكة المغربية'}
};
const parcels=ids.map((id,i)=>({
 id,source_site_id:site,deposit_receipt_id:i<2?groupId:null,receipt_position:i<2?i+1:null,
 tracking_number:'TG-00A'+i+'-CD34-EF56-AB78-CD90',status:'received',created_at:'2026-03-30T09:00:00Z',
 events:[{status:'received',at:'2026-03-30T09:00:00Z',actorId:'TG-FICTIF',termsVersion:i===1&&process.env.TEST_MIXED_RECEIPTS==='1'?'TG-DEPOT-01-PROJET':process.env.TEST_MIXED_RECEIPTS==='1'?'TG-DEPOT-03-DOUANE':'TG-DEPOT-04-AGENCE'}],
 data:{...(i===2?{
  sender:{...contacts.sender,phone:'06 00 00 00 00'},
  recipient:{...contacts.sender,address:'Lotissement 12',city:'Meknès',postalCode:'50000',country:'Maroc',phone:'06 00 00 00 00'}
 }:contacts),ref:'Colis fictif '+(i+1),weight:2,handling:['fragile','upright','dry','unstackable']}
}));
const output=await mkdtemp(join(tmpdir(),'colispret-native-driver-'));
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const context=await browser.newContext({...devices['Pixel 7'],viewport:{width:360,height:800}});
 const page=await context.newPage(),api=[],errors=[];
 page.setDefaultTimeout(7500);
 page.on('pageerror',err=>errors.push(err.message));
 // Observe the actual application's native window.print invocation. The
 // instrumented wrapper still calls Chrome's own print() in the real pop-up.
 await page.addInitScript(()=>{
  const open=window.open.bind(window);
  window.open=(...args)=>{
   const tab=open(...args);
   if(tab){
    const print=tab.print.bind(tab);
    tab.print=()=>{tab.document.documentElement.dataset.calledNativePrint='yes';print();};
   }
   return tab;
  };
 });
 await page.route('https://*.supabase.co/**',route=>{
  const name=new URL(route.request().url()).pathname.split('/').pop(),args=route.request().postDataJSON();api.push(name);
  const responses={
   token:{access_token:'fixture',refresh_token:'fixture',expires_in:3600,user:{id:ids[0]}},user:{id:ids[0],factors:[]},
   cp_my_actor:{user_id:ids[0],site_id:site,role:'agency',operator_id:'TG-0001'},
   cp_my_admin:null,cp_activate_my_admin:null,cp_activate_my_admin_invite:null,cp_my_parcel_permissions:{},
   cp_city_colors:{'الدار البيضاء والنواحي الكبرى':'#155eef'},cp_page_parcels:{parcels,next_cursor:null},
   cp_get_parcel:parcels.find(p=>p.id===args?.p_id),cp_get_deposit_receipt:{id:groupId,parcels:parcels.slice(0,2)}
  };
  assert(Object.hasOwn(responses,name),'Lecture uniquement, RPC inattendue '+name);
  return route.fulfill({json:responses[name]});
 });
 const button=(name,target=page)=>target.getByRole('button',{name,exact:true});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe');
 await page.getByLabel('Courriel').fill('agence@example.invalid');
 await page.getByLabel('Mot de passe').fill('test');
 await button('Se connecter').click();
 async function openParcel(i){await page.locator('.cp-parcel-row').filter({hasText:'Colis fictif '+(i+1)}).click();}
 async function printThroughApp(action,pages){
  await button(action).click();
  await page.locator('.cp-preview-title [role=status]').getByText(new RegExp('^'+pages+' pages?')).waitFor();
  return sendToDriver(pages);
 }
 async function sendToDriver(pages){
  const popup=page.waitForEvent('popup');
  await button('Imprimer').click();
  const tab=await popup;
  await tab.locator('html[data-called-native-print=yes]').waitFor({state:'attached',timeout:7500});
  assert.equal(await tab.locator('.cp-print-isolated .cp-sheet').count(),pages);
  assert.equal(await tab.locator('.cp-preview-toolbar,#root').count(),0,'Le DOM d’équipe ne part pas au pilote');
  return tab;
 }
 async function realPdf(tab,file,pages,{thermal=false,labelPage=0,labelIds=[],centered=false,total}={}){
  await tab.emulateMedia({media:'print'});
  assert.equal(await tab.locator('.cp-print-tools').isVisible(),false);
  const expectedSize=thermal?[100,150]:[210,297];
  const geometry=await tab.locator('.cp-sheet').evaluateAll(sheets=>sheets.map(sheet=>{
   const paper=sheet.getBoundingClientRect();
   const labels=[...sheet.querySelectorAll('.cp-label')].map(label=>{
    const f=label.getBoundingClientRect();
    const qr=label.querySelector('.cp-qr').getBoundingClientRect();
    const carrier=label.querySelector('.cp-carrier').getBoundingClientRect();
    return {f:[f.x-paper.x,f.y-paper.y,f.width,f.height],qr:[qr.x-paper.x,qr.y-paper.y,qr.width,qr.height],
     good:qr.left>=f.left&&qr.top>=f.top&&qr.right<=f.right&&qr.bottom<=f.bottom&&carrier.left>=qr.right};
   });
   return {labels};
  }));
  const path=join(output,file+'.pdf');
  // A4 uses the native driver format rather than preferring CSS-specified
  // dimensions; thermal uses a selected 100 × 150 mm stock. No custom margins.
  await tab.pdf({path,preferCSSPageSize:thermal,format:thermal?undefined:'A4',width:thermal?'100mm':undefined,height:thermal?'150mm':undefined,printBackground:true});
  const info=execFileSync('pdfinfo',['-f','1','-l',String(pages),path],{encoding:'utf8'});
  assert.match(info,new RegExp('Pages:\\s+'+pages+'\\b'),'Pas de page blanche ou de débordement');
  const sizes=[...info.matchAll(/Page\s+\d+ size:\s+([\d.]+) x ([\d.]+) pts/g)];
  assert.equal(sizes.length,pages);
  for(const size of sizes)for(let k=0;k<2;k++)assert(Math.abs(Number(size[k+1])*25.4/72-expectedSize[k])<.45);
  const contents=execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'}).replace(/[\u202a-\u202e\u2066-\u2069]/g,'');
  if(total!=null)assert.match(contents,new RegExp('Total colis\\s*:\\s*'+total));
  if(labelPage){
   const rendered=geometry[labelPage-1].labels;
   assert.equal(rendered.length,labelIds.length);
   assert(rendered.every(label=>label.good),'Les QR restent à l’intérieur du cadre et séparés du texte');
   if(centered){
    const mm=rendered[0].f.map(n=>n*25.4/96);
    assert(mm.every((actual,i)=>Math.abs(actual-[55,73.5,100,150][i])<.15),'Une étiquette seule, centrée au format 100 × 150 mm');
   }
   const raster=join(output,file);
   execFileSync('pdftoppm',['-f',String(labelPage),'-l',String(labelPage),'-r','203','-singlefile','-png',path,raster]);
   const png='data:image/png;base64,'+(await readFile(raster+'.png')).toString('base64');
   const codes=await page.evaluate(async({png,geometries,expectedSize})=>{
    const {default:jsQR}=await import('/colispret/@id/jsqr');
    const img=new Image();img.src=png;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const c=canvas.getContext('2d');c.drawImage(img,0,0);
    const sx=img.width/(expectedSize[0]*96/25.4),sy=img.height/(expectedSize[1]*96/25.4);
    return geometries.map(({qr:[x,y,w,h]})=>{
     const image=c.getImageData(Math.floor(x*sx)-1,Math.floor(y*sy)-1,Math.ceil(w*sx)+2,Math.ceil(h*sy)+2);
     return jsQR(image.data,image.width,image.height)?.data;
    });
   },{png,geometries:rendered,expectedSize});
   assert.deepEqual(codes,labelIds.map(connectedParcelQR),'QR exact décodé sur le papier à 203 dpi');
  }
  await tab.close();
  await button('Retour').click();
  return contents;
 }
 await openParcel(2);
 let tab=await printThroughApp('Tout imprimer',3);
 let contents=await realPdf(tab,'dossier-seul',3,{labelPage:2,labelIds:[ids[2]],centered:true,total:1});
 assert.match(contents,/Colis 1 \/ 1/);
 await button('Étiquette QR').click();
 await page.locator('#cp-print-format').selectOption('a4');
 await page.locator('.cp-preview-pages .cp-a4 .cp-label-roomy.cp-sorted.cp-label-has-marks').waitFor();
 tab=await sendToDriver(1);
 await realPdf(tab,'etiquette-a4-case-haute',1,{labelPage:1,labelIds:[ids[2]]});
 tab=await printThroughApp('Bon de dépôt',1);
 await tab.emulateMedia({media:'print'});
 const ink=await tab.locator('.cp-receipt-alert').evaluateAll(rows=>rows.map(row=>getComputedStyle(row).color));
 assert.deepEqual(ink,Array(process.env.TEST_MIXED_RECEIPTS==='1'?4:3).fill('rgb(153, 27, 27)'));
 contents=await realPdf(tab,'bon-seul',1,{total:1});
 assert.match(contents,/50\s*€/);
 assert.match(contents,/500\s*DH/);
 assert.match(contents,/SHEIN interdits/); assert.match(contents,/L’indemnité est (?:déterminée|calculée)/);
 assert.doesNotMatch(contents,/#suivi|Consultez votre suivi|Suivi en ligne|TG-DEPOT-0[34]-/);
 if(process.env.TEST_MIXED_RECEIPTS!=='1')assert.match(contents,/Déclaration de l’expéditeur avant signature/); assert.doesNotMatch(contents,/100\s*€|1 000 DH|10 jours|affranchissement|fictif.*non enregistré|Agence de dépôt\s*:/i);
 await button('Tous les colis').click();
 await openParcel(1);
 tab=await printThroughApp('Étiquette QR',1);
 contents=await realPdf(tab,'etiquette-membre',1,{thermal:true,labelPage:1,labelIds:[ids[1]]});
 assert.match(contents,/Colis 2 \/ 2/);
 assert.doesNotMatch(contents,/Colis 1 \/ 2/);
 tab=await printThroughApp('Tout imprimer',5);
 contents=await realPdf(tab,'dossier-groupe',5,{labelPage:2,labelIds:ids.slice(0,2),total:2});
 assert.match(contents,/Colis 1 \/ 2/);assert.match(contents,/Colis 2 \/ 2/);
 for(const sheet of contents.split('\f').slice(2,5))assert.match(sheet,/Déposant fictif/,'Les bons de livraison et la liste reprennent l’expéditeur');
 tab=await printThroughApp('Bon de dépôt groupé',1);
 contents=await realPdf(tab,'bon-groupe',1,{total:2});
 if(process.env.TEST_MIXED_RECEIPTS==='1'){
  assert.match(contents,/TG-DEPOT-03-DOUANE\s*:\s*colis 1/);
  assert.match(contents,/TG-DEPOT-01-PROJET\s*:\s*colis 2/);
  assert.doesNotMatch(contents,/SHEIN/);
 }else{
  assert.match(contents,/50\s*€/);
  assert.match(contents,/500\s*DH/);
 }
 assert.deepEqual(errors,[]);
 console.log('Imprimer depuis un mobile simulé : Chrome natif, 1/3/5 pages, QR raster 203 dpi et numérotation validés.');
}finally{
 await browser?.close();await server.close();
 if(!process.env.KEEP_CP_NATIVE_PDFS)await rm(output,{recursive:true,force:true});
 else console.log('PDF:',output);
}
