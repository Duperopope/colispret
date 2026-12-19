import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const p=await browser.newPage({viewport:{width:390,height:850},locale:'fr-FR'});
try {
 p.setDefaultTimeout(4500);
 p.on('pageerror',err=>console.error(err.message));
 await p.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#local');
 const click=name=>p.getByRole('button',{name,exact:true}).click();
 await click('Nouveau colis');
 await click('Renseigner l’expéditeur');
 for(const [i,data] of [{name:'Amel Exemple',address:'13 allée des Essais',city:'Fès',country:'Maroc'},{name:'Noé Essai',address:'44 rue des Tests',postalCode:'42100',city:'Saint-Étienne'}].entries())
  for(const [key,value] of Object.entries(data))await p.locator('[name="'+key+'"]').nth(i).fill(value);
 await click('Ajouter un article');
 await p.locator('[name="itemName"]').fill('Couverture');
 await click('Créer le colis');
 await click('Bon de dépôt · CG en projet');
 await p.locator('.cp-receipt').waitFor();
 const content=await p.locator('.cp-receipt').textContent();
 for(const x of ['Noé Essai','Amel Exemple','Couverture','TG-DEPOT-02-CONSIGNES','50 €','500 DH','Non enregistré','SIREN 932 800 352','SIRET 932 800 352 00019','SIRET 932 800 352 00035','Villeurbanne','Saint-Étienne'])assert(content.includes(x),x);
 await click('Retour');
 await p.locator('.record').first().click();
 await p.getByPlaceholder('TG-0001').fill('TG-0042');
 await p.getByRole('checkbox',{name:/vérifié le contenu/}).check();
 await click('Confirmer la réception');
 await p.getByPlaceholder('TG-0001').waitFor();
 await p.getByRole('button',{name:'Étiquette apposée'}).waitFor();
 await click('Bon de dépôt · CG en projet');
 const after=await p.locator('.cp-receipt').textContent();
 assert.doesNotMatch(after,/Document interne/);
 const footer=await p.locator('.cp-receipt footer').innerText();
 for(const legal of ['Prestataire : TATA GOLDEN','Agence de dépôt : TATA GOLDEN 42','TG-DEPOT-02-CONSIGNES','57 B rue Racine','77 rue Antoine Durafour'])assert(footer.includes(legal),legal);
 assert(after.includes('TG-0042')&&after.includes('(Paris)')&&!after.includes('Non enregistré'));
 const pdf=await p.pdf({path:process.env.RECEIPT_PDF,preferCSSPageSize:true,printBackground:true});
 assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,1);
 console.log('Mobile receipt OK');
} catch(err){console.error((await p.locator('body').innerText()).slice(-900));throw err}
finally{await browser.close(); await server.close()}
