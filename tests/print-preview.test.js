import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium,devices} from 'playwright';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url).pathname;
const example={id:'11111111-2222-4333-8444-555555555555',date:'2026-12-15',status:'draft',trackingNumber:'TG-AB12-CD34-EF56-AB78-CD90',recipient:{name:'Destinataire Exemple',city:'Meknès',country:'Maroc'},sender:{name:'Expéditeur Exemple',city:'Saint-Étienne',country:'France'},items:[],handling:['fragile']};
test('print preview fits narrow screens, retains paper size and keeps controls off paper',async()=>{
 const output=await mkdtemp(join(tmpdir(),'colispret-preview-'));
 const server=await createServer({root,configFile:false,cacheDir:join(output,'vite'),server:{host:'127.0.0.1',port:0},plugins:[react(),{name:'preview-fixture',configureServer(server){
  server.middlewares.use('/colispret/logo.svg',async(_req,res)=>{res.setHeader('content-type','image/svg+xml');res.end(await readFile(join(root,'public/logo.svg')));});
  server.middlewares.use('/colispret/__preview-fixture',async(_req,res)=>{
   res.setHeader('content-type','text/html');
   res.end(await server.transformIndexHtml('/colispret/__preview-fixture',`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module">
   import React from 'react';import {createRoot} from 'react-dom/client';import {Preview} from '/src/Preview.jsx';import {PublicLanguage,LanguageSwitch} from '/src/PublicLanguage.jsx';import '/src/style.css';
   function Test(){const [open,setOpen]=React.useState(false);const openButton=React.useRef(null);return open?React.createElement(Preview,{connected:true,parcels:[${JSON.stringify(example)}],initialFormat:'receipt',close:()=>{setOpen(false);requestAnimationFrame(()=>openButton.current?.focus());}}):React.createElement('main',null,React.createElement(LanguageSwitch),React.createElement('button',{ref:openButton,onClick:()=>setOpen(true)},'Ouvrir'));
   }createRoot(document.querySelector('#root')).render(React.createElement(PublicLanguage,null,React.createElement(Test)));const open=window.open.bind(window);window.open=(...args)=>{const tab=open(...args);if(tab)tab.print=()=>window.printRequests=(window.printRequests||0)+1;return tab;};
   </script></body></html>`));
  });
 }}]});
 let browser;
 try{
  await server.listen();browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  for(const [width,height,rtl] of [[320,600,false],[390,760,true],[1280,950,false]]){
   const page=await browser.newPage({...width<600?devices['Galaxy S9+']:{},viewport:{width,height},deviceScaleFactor:1,locale:'fr-FR'});
   await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/colispret/__preview-fixture`);
   if(rtl)await page.getByRole('button',{name:'الدارجة المغربية'}).click();
   await page.getByRole('button',{name:'Ouvrir'}).click();
   const toolbar=page.locator('.cp-preview-toolbar');
   assert.equal(await toolbar.getAttribute('dir'),rtl?'rtl':'ltr');
   for(const format of ['receipt','counter','a4','thermal','slip','manifest']){
    await page.locator('#cp-print-format').selectOption(format);
    const sheet=page.locator('.cp-sheet').first();
    await sheet.waitFor();
    assert.equal(await page.locator('body>.cp-preview-pages').getAttribute('dir'),'ltr');
    const x=await page.evaluate(()=>{
     const sheet=document.querySelector('.cp-sheet').getBoundingClientRect();
     const toolbar=document.querySelector('.cp-preview-toolbar').getBoundingClientRect();
     const title=document.querySelector('.cp-preview-title h1').getBoundingClientRect();
     return {w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,left:sheet.left,right:sheet.right,top:sheet.top,toolbar:toolbar.bottom,titleHeight:title.height};
    });
    assert(x.left>=0&&x.right<=x.w&&x.scroll===x.w&&x.top>=x.toolbar,`${width} ${format}: ${JSON.stringify(x)}`);
    assert(x.titleHeight<70,'Title stays readable and does not break into many narrow lines');
    if(width===320&&format==='counter'){
     assert.equal(await page.locator('.cp-receipt').count(),1);
     assert.equal(await page.locator('.cp-a4').count(),1);
     assert(await page.locator('.cp-receipt + .cp-a4').count(),'Bon avant la planche');
     const desk=await browser.newPage({viewport:{width:320,height:680}});
     await desk.goto(page.url());await desk.getByRole('button',{name:'Ouvrir'}).click();
     await desk.locator('#cp-print-format').selectOption('counter');await desk.locator('.cp-receipt + .cp-a4').waitFor();
     const pdf=join(output,'counter.pdf');await desk.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});
     assert.match(execFileSync('pdfinfo',[pdf],{encoding:'utf8'}),/Pages:\s+2\b/);
     const text=execFileSync('pdftotext',['-layout',pdf,'-'],{encoding:'utf8'});
     assert.match(text.split('\f')[0],/Bon de dépôt/);assert.match(text.split('\f')[1],/ÉTIQUETTE COLIS/i);
     assert.doesNotMatch(text,/Aperçu avant impression|Conseils d’impression/);
     await desk.close();
    }
    if(width===320&&format==='receipt'){
     await page.screenshot({path:join(output,'mobile.png'),fullPage:true});
     await page.emulateMedia({media:'print'});
     const pdf=join(output,'receipt.pdf');
     // PDF dimensions are independent of the emulated phone.
     const desktop=await browser.newPage({viewport:{width:320,height:680}});
     await desktop.goto(page.url());await desktop.getByRole('button',{name:'Ouvrir'}).click();await desktop.locator('.cp-receipt').waitFor();
     await desktop.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});
     const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'}),body=execFileSync('pdftotext',['-layout',pdf,'-'],{encoding:'utf8'});
     assert.match(info,/Pages:\s+1\b/);assert.match(info,/Page size:.*A4/);
     assert.match(body,/Bon de dépôt/);assert.match(body,/Expéditeur Exemple/);assert.match(body,/TATA GOLDEN/);assert.match(body,/signature/);
     assert.doesNotMatch(body,/Aperçu avant impression|Conseils d’impression/);
     await desktop.close();await page.emulateMedia({media:'screen'});
    }
   }
   const printOpened=page.waitForEvent('popup');
   await toolbar.locator('.cp-preview-print').click();
   const printTab=await printOpened;
   await page.waitForFunction(()=>window.printRequests===1);
   assert.equal(await printTab.locator('.cp-print-isolated .cp-sheet').count(),1);
   await printTab.close();
   await toolbar.locator('.cp-preview-back').click();
   assert.equal(await page.locator('.cp-sheet').count(),0);
   await page.getByRole('button',{name:'Ouvrir'}).waitFor();
   await page.close();
  }
  console.log('Artifacts:',output);
 }finally{await browser?.close();await server.close()}
});
