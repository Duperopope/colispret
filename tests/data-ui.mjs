import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Isolated browser storage: never reads or alters a user's existing browser data.
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const password='E2E-sauvegarde-2026!';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({acceptDownloads:true});
const page=await context.newPage();
const failures=[];
page.on('pageerror',error=>failures.push(error.message));
page.setDefaultTimeout(15000);
const csvFor=name=>'\uFEFFNom;Adresse;Code postal;Ville;Pays\r\n'+name+';12 rue du Test;69003;Lyon;France\r\n';
async function download(button) {
 const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
 assert.equal(await file.failure(),null);
 return {name:file.suggestedFilename(),buffer:await readFile(await file.path())};
}
async function dataTab() {
 await page.getByRole('button',{name:'Données locales',exact:true}).click();
}

async function importClient(name) {
 await page.getByLabel('Fichier CSV de clients',{exact:true}).setInputFiles({name:'clients.csv',mimeType:'text/csv',buffer:Buffer.from(csvFor(name))});
 const dialog=page.getByRole('dialog',{name:'Vérifier les clients à importer',exact:true});
 await dialog.waitFor();
 assert((await dialog.innerText()).includes(name));
 await dialog.getByRole('button',{name:'Importer 1 client(s) valide(s)',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
}
async function exportedClients(expected,absent=[]) {
 const file=await download(page.getByRole('button',{name:'Exporter les clients en CSV',exact:true}));
 assert.match(file.name,/^colispret-clients-.*\.csv$/);
 assert.equal(file.buffer.subarray(0,3).toString('hex'),'efbbbf');
 const text=file.buffer.toString('utf8');
 for(const name of expected)assert(text.includes('"'+name+'"'),name+' présent dans le CSV');
 for(const name of absent)assert(!text.includes('"'+name+'"'),name+' absent du CSV');
 return text;
}
async function restoreFile(buffer) {
 await page.getByLabel('Fichier de sauvegarde chiffrée',{exact:true}).setInputFiles({name:'sauvegarde.json',mimeType:'application/json',buffer});
 const dialog=page.getByRole('dialog',{name:'Ouvrir une sauvegarde',exact:true});
 await dialog.waitFor();return dialog;
}

try {
 await page.goto(base+'#local',{waitUntil:'networkidle'});
 await dataTab();
 await importClient('Client Alpha E2E');
 await exportedClients(['Client Alpha E2E']);
 await page.getByRole('button',{name:'Créer une sauvegarde chiffrée',exact:true}).click();
 let dialog=page.getByRole('dialog',{name:'Créer une sauvegarde chiffrée',exact:true});
 await dialog.getByLabel('Mot de passe de la sauvegarde',{exact:true}).fill(password);
 await dialog.getByLabel('Confirmer le mot de passe',{exact:true}).fill(password);
 const backup=await download(dialog.getByRole('button',{name:'Télécharger la sauvegarde chiffrée',exact:true}));
 await dialog.waitFor({state:'hidden'});
 const envelope=JSON.parse(backup.buffer.toString('utf8'));
 assert.equal(envelope.format,'colispret-backup');assert.equal(envelope.cipher,'AES-256-GCM');
 assert(!backup.buffer.includes(Buffer.from('Client Alpha E2E')),'Identité absente du fichier chiffré');
 await importClient('Client Beta E2E');
 await exportedClients(['Client Alpha E2E','Client Beta E2E']);
 dialog=await restoreFile(backup.buffer);
 await dialog.getByLabel('Mot de passe de la sauvegarde',{exact:true}).fill('Mauvais-mot-de-passe-E2E');
 await dialog.getByRole('button',{name:'Déchiffrer et vérifier',exact:true}).click();
 await dialog.getByRole('alert').waitFor();
 assert.match(await dialog.getByRole('alert').innerText(),/mot de passe incorrect/);
 await dialog.getByRole('button',{name:'Annuler',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await exportedClients(['Client Alpha E2E','Client Beta E2E']);
 dialog=await restoreFile(backup.buffer);
 await dialog.getByLabel('Mot de passe de la sauvegarde',{exact:true}).fill(password);
 await dialog.getByRole('button',{name:'Déchiffrer et vérifier',exact:true}).click();
 dialog=page.getByRole('dialog',{name:'Vérifier la restauration',exact:true});
 await dialog.waitFor();
 assert.match(await dialog.innerText(),/2 client\(s\)/);assert.match(await dialog.innerText(),/1 client\(s\)/);
 await dialog.getByRole('button',{name:'Remplacer les données par cette sauvegarde',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await exportedClients(['Client Alpha E2E'],['Client Beta E2E']);
 await page.getByRole('button',{name:'Effacer toutes les données',exact:true}).click();
 dialog=page.getByRole('dialog',{name:'Effacer les données locales',exact:true});
 await dialog.waitFor();
 assert(await dialog.getByRole('button',{name:'Confirmer l’effacement définitif',exact:true}).isDisabled());
 await dialog.getByRole('button',{name:'Annuler',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await exportedClients(['Client Alpha E2E'],['Client Beta E2E']);
 await page.reload({waitUntil:'networkidle'});await dataTab();
 await exportedClients(['Client Alpha E2E'],['Client Beta E2E']);
 console.log('Données : import CSV, export BOM, sauvegarde chiffrée, refus du mauvais mot de passe sans perte, restauration confirmée, effacement annulé et persistance après rechargement vérifiés.');
 assert.deepEqual(failures,[],'Aucune exception JavaScript');
} finally {await context.close();await browser.close();}
