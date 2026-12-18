// Exercise the office component in Chromium with an intercepted cloud RPC.
// No connection to a real account or data.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';

const html=`<!doctype html><html lang="fr"><meta charset="utf-8"><div id="test"></div><script type="module">
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {signIn} from '/src/cloud.js';
import {OfficeProfiles} from '/src/OfficeProfiles.jsx';
await signIn('fixture@example.invalid','not-a-password');
createRoot(document.querySelector('#test')).render(createElement(OfficeProfiles,{admin:location.hash==='#admin'}));
</script></html>`;
const server=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{
 name:'office-test-shell',configureServer(server){
  server.middlewares.use('/colispret/__office-test',async(req,res)=>{
   res.setHeader('content-type','text/html');
   res.end(await server.transformIndexHtml('/colispret/__office-test',html));
  });
 }
}]});
const agency='f9204ef7-d422-44e1-a23b-dfa229f37fce',depot='c26e18ea-935a-4a36-8396-d183caa102fd';
const rows=[{id:agency,name:'Agence fictive',kind:'agency',address:'',city:'',postal_code:'',country:'',email:'',phone:''},
 {id:depot,name:'Dépôt fictif',kind:'depot',address:'Rue Fictive',city:'Rabat',postal_code:'',country:'Maroc',email:'',phone:''}];
let browser,saves=0;
try{
 await server.listen();
 browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:390,height:820}});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/__office-test';
 const errors=[];
 page.setDefaultTimeout(5000);
 page.on('pageerror',err=>errors.push(err.message));
 await page.route('https://*.supabase.co/**',async route=>{
  const request=route.request(),name=new URL(request.url()).pathname.split('/').pop();
  switch(name){
   case 'user':return route.fulfill({json:{id:agency,factors:[]}});
   case 'token':return route.fulfill({json:{access_token:'test',refresh_token:'test',expires_in:3600,user:{id:agency}}});
   case 'cp_office_profiles':return route.fulfill({json:page.url().endsWith('#admin')?rows:[rows[1]]});
   case 'cp_set_office_profile':{
    const args=request.postDataJSON();
    assert.equal(args.p_site_id,depot);
    assert.equal(args.p_city,'Salé');
    assert.equal(args.p_phone,'+212 5 00 00 00 00');
    assert.equal(args.p_email,'contact@example.invalid');
    rows[1]={...rows[1],city:args.p_city,phone:args.p_phone,email:args.p_email};
    saves++;return route.fulfill({json:rows[1]});
   }
   default:throw new Error('RPC inattendue : '+name);
  }
 });
 await page.goto(url+'#admin');
 await page.getByText('Coordonnées professionnelles non renseignées.').waitFor();
 await page.getByRole('combobox').selectOption(depot);
 await page.getByRole('button',{name:'Modifier les coordonnées'}).click();
 await page.getByLabel('Ville',{exact:true}).fill('Salé');
 await page.getByLabel('Téléphone professionnel').fill('+212 5 00 00 00 00');
 await page.getByLabel('E-mail professionnel').fill('contact@example.invalid');
 await page.getByRole('button',{name:'Enregistrer les coordonnées'}).click();
 await page.getByText('Coordonnées du bureau enregistrées.').waitFor();
 assert.equal(saves,1);
 await page.goto(url);
 // A module with top-level await can finish signing in after window.load.
 await page.getByRole('heading',{name:'Coordonnées de votre bureau'}).waitFor();
 await page.reload();
 await page.getByRole('heading',{name:'Coordonnées de votre bureau'}).waitFor();
 await page.getByText('contact@example.invalid').waitFor();
 assert.equal(await page.getByRole('button',{name:'Modifier les coordonnées'}).count(),0);
 assert.equal(await page.getByText('Agence fictive').count(),0);
 assert.deepEqual(errors,[]);
 console.log('Coordonnées bureau : modification admin et lecture opérateur vérifiées.');
}finally{await browser?.close();await server.close();}
