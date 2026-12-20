import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {connectedParcelQR} from '../src/parcel-qr.js';
const root=new URL('../',import.meta.url).pathname;
const person={name:'N'.repeat(64),company:'C'.repeat(64),address:'A'.repeat(64),address2:'B'.repeat(64),postalCode:'1234567890123456',city:'V'.repeat(40),region:'R'.repeat(40),country:'P'.repeat(40),phone:'1'.repeat(32),email:'a'.repeat(90)+'@test.fr'};
const arabicAddress={...person,name:'عبد الله بن محمد أمين الفاسي الإدريسي المغربي',company:'الشركة المغربية للشحن والنقل الدولي ذهاب وإياب',address:'عمارة الريان الطابق الرابع الشقة سبعة شارع مولاي يوسف',address2:'قبالة المدرسة العمومية المركزية الحي الجديد زنقة النخيل',city:'الدار البيضاء والنواحي الكبرى',region:'جهة الدار البيضاء سطات المغرب',country:'المملكة المغربية'};
const trackingNumber='TG-AB12-CD34-EF56-AB78-CD90';
const parcel={trackingNumber,id:'11111111-2222-4333-8444-555555555555',ref:'R'.repeat(64),order:'O'.repeat(64),createdAt:'2026-12-15T12:00:00Z',date:'2026-12-15',recipient:person,handling:['fragile','upright','dry','unstackable'],carrier:'T'.repeat(40),tracking:'S'.repeat(64),weight:99999,items:Array.from({length:23},()=>({name:'W'.repeat(80),sku:'X'.repeat(40),quantity:999999})),notes:'PRIVATE_NOTE_MUST_NEVER_PRINT',status:'draft'};
async function inkOnPaper(page,pdf,name,index,dpi,qrExpected,margin,qrBox){
 const raster=name+'-paper-'+index;
 execFileSync('pdftoppm',['-f',String(index),'-l',String(index),'-r',String(dpi),'-png','-singlefile',pdf,raster]);
 const png='data:image/png;base64,'+(await readFile(raster+'.png')).toString('base64');
 const print=await page.evaluate(async({src,readQr,qrBox})=>{
  const img=new Image();img.src=src;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  const {data,width,height}=ctx.getImageData(0,0,canvas.width,canvas.height);
  let minX=width,maxX=-1,minY=height,maxY=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const k=4*(y*width+x);
   if(Math.min(data[k],data[k+1],data[k+2])<228){
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   }
  }
  // Focus the scanner on a single label (with its white QR quiet zone), not
  // on a batch of four labels and many other high-contrast shapes at once.
  const qr=readQr?ctx.getImageData(Math.floor(qrBox.x*width),Math.floor(qrBox.y*height),
   Math.ceil(qrBox.w*width)+1,Math.ceil(qrBox.h*height)+1):null;
  return {ink:maxX>=0,gutters:[minX,minY,width-maxX-1,height-maxY-1],
   decoded:qr?window.decodeQR(qr.data,qr.width,qr.height)?.data:null};
 },{src:png,readQr:Boolean(qrExpected),qrBox});
 assert(print.ink,'Page with physical marks expected: '+raster);
 const mm=print.gutters.map(px=>px*25.4/dpi);
 assert(mm.every(n=>n>=margin),`Margins on paper ${raster}: ${mm.map(n=>n.toFixed(2)).join(' mm, ')} mm`);
 assert.equal(print.decoded,qrExpected,'QR decoded from rasterized Chromium PDF');
}
test('physical print pages, safe text and actual QR decoding',async()=>{
 const output=await mkdtemp(join(tmpdir(),'colispret-print-'));
 const server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},plugins:[{name:'print-test-page',configureServer(server){server.middlewares.use('/colispret/logo.svg',async(req,res)=>{res.setHeader('Content-Type','image/svg+xml');res.end(await readFile(join(root,'public/logo.svg')));});server.middlewares.use('/__print-test.html',async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__print-test.html','<html><body><main>APPLICATION_NOT_PRINTED</main><script type="module">import {preparePrint} from "/src/printing.js";import jsQR from "jsqr";window.preparePrint=preparePrint;window.decodeQR=jsQR;</script></body></html>'));});}}]});
 let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});const page=await browser.newPage({viewport:{width:1200,height:1200}});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__print-test.html`);await page.waitForFunction(()=>window.preparePrint);
  for(const [format,amount,offset,expectedPages,connected=false,wide=false] of [['a4',5,3,2],['thermal',2,0,2],['slip',1,0,3],['receipt',1,0,3],['manifest',13,0,3],['a4',5,3,2,true],['thermal',2,0,2,true],['slip',1,0,3,true],['receipt',1,0,3,true],['manifest',13,0,3,true],
    ['thermal',2,0,2,true,true],['a4',5,0,2,true,true],['receipt',1,0,3,true,true],['slip',1,0,3,true,true],['a4',4,0,1,true,'arabic'],['thermal',2,0,2,true,'arabic']]){
   // W is wider than the normal boundary fixture: maximum legal lengths
   // may wrap differently even with the same number of characters.
   const printedPerson=wide==='arabic'?arabicAddress:wide?Object.fromEntries(Object.entries(person).map(([k,v])=>[k,k==='email'?v:'W'.repeat(v.length)])):person;
   const printedParcel=wide?{...parcel,recipient:printedPerson,sender:printedPerson,ref:'W'.repeat(64),order:'W'.repeat(64)}:parcel;
   const check=await page.evaluate(async({format,amount,offset,parcel,person,connected})=>{
    document.querySelector('.cp-print-root')?.remove();const before=document.body.children.length;
    const root=await window.preparePrint({parcels:Array.from({length:amount},()=>structuredClone(parcel)),sender:person,format,offset,connected,cityColors:{[person.city]:'#155eef'}});
    const detached=!root.isConnected&&document.body.children.length===before;document.body.append(root);
    await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode()));
    const sheets=[...root.querySelectorAll('.cp-sheet')];
    if(format==='a4'||format==='thermal'){
     for(const label of root.querySelectorAll('.cp-label')){
      const title=label.querySelector('.cp-city-stripe bdi');
      const strip=title.parentElement.getBoundingClientRect(), qr=label.querySelector('.cp-qr').getBoundingClientRect(), word=title.getBoundingClientRect();
      if(strip.height<strip.width*10||strip.right>qr.left||word.height<=word.width||word.top<strip.top||word.bottom>strip.bottom)throw new Error('Bande de tri illisible ou superposée au QR');
      for(const child of label.children){
       if(child.matches('.cp-city-stripe'))continue;
       if(child!==qr&&child!==label.querySelector('.cp-label-bottom')&&child.getBoundingClientRect().top<=qr.bottom-.5&&
         child.getBoundingClientRect().bottom>=qr.top+.5)throw new Error('Une section déborde dans la zone QR');
      }
      if(qr.width<24*96/25.4-.5||Math.abs(qr.width-qr.height)>.5)throw new Error('Zone QR trop petite ou déformée');
      if(title.textContent!==person.city||!label.textContent.includes('Fragile')||
        getComputedStyle(title.parentElement).backgroundColor!=='rgb(21, 94, 239)'||
        getComputedStyle(label).borderLeftColor!=='rgb(21, 94, 239)')throw new Error('Repères de tri absents');
      const marks=[...label.querySelectorAll('.cp-handling-mark')];
      if(marks.map(mark=>mark.dataset.handling).join(',')!=='fragile,upright,dry,unstackable')throw new Error('Pictogrammes de manutention incomplets ou en double');
      const heading=label.querySelector('.cp-label-brand');
      const band=label.querySelector('.cp-handling-marks').getBoundingClientRect();
      const bounds=heading.getBoundingClientRect();
      const sender=label.querySelector('.cp-address').getBoundingClientRect();
      if(heading.querySelector('h1').textContent!=='TATA GOLDEN'||
        heading.querySelector('.cp-label-caption').textContent!=='Étiquette colis')throw new Error('Marque Tata Golden absente');
      if(bounds.bottom>band.top+.5||band.bottom>sender.top+.5||band.width<bounds.width-1)throw new Error('Bandeau pas assez visible sous la marque');
      let previous=strip.right;
      for(const mark of marks){
       const icon=mark.querySelector('svg');
       const rect=icon.getBoundingClientRect();
       if(rect.width<33||rect.height<33||rect.left<previous-.5||rect.left<strip.right||rect.bottom>=qr.top||
        getComputedStyle(icon).stroke!=='rgb(17, 17, 17)'||!icon.querySelector('path')){
        throw new Error('Pictogramme illisible ou superposé');
       }
       previous=rect.right;
      }
      const printed=await window.preparePrint({parcels:[{...parcel,handling:['upright']}],sender:person,format,connected});
      if(printed.querySelectorAll('.cp-handling-mark').length!==1||!printed.querySelector('[data-handling=upright]'))throw new Error('Mention non sélectionnée imprimée');
      const empty=await window.preparePrint({parcels:[{...parcel,handling:[]}],sender:person,format,connected});
      if(empty.querySelector('.cp-handling-marks'))throw new Error('Un colis sans mention ne doit pas recevoir un pictogramme');

     }
    }
    const overflow=[];
    for(const sheet of root.querySelectorAll('.cp-sheet,.cp-label')){const bounds=sheet.getBoundingClientRect();for(const node of sheet.querySelectorAll('*')){const rect=node.getBoundingClientRect();if(rect.bottom>bounds.bottom+1||rect.right>bounds.right+1||rect.left<bounds.left-1)overflow.push({tag:node.tagName,cls:node.className,text:node.textContent.slice(0,20),bounds:[bounds.left,bounds.right,bounds.bottom],rect:[rect.left,rect.right,rect.bottom]});}}
    const qr=root.querySelector('.cp-qr');let decoded=null;
    if(qr){const canvas=document.createElement('canvas');canvas.width=qr.naturalWidth;canvas.height=qr.naturalHeight;const ctx=canvas.getContext('2d');ctx.drawImage(qr,0,0);const image=ctx.getImageData(0,0,canvas.width,canvas.height);decoded=window.decodeQR(image.data,image.width,image.height)?.data;}
    return {detached,count:sheets.length,overflow,decoded,privateText:root.textContent.includes(parcel.notes),blanks:root.querySelectorAll('.cp-slot-blank').length};
   },{format,amount,offset,parcel:printedParcel,person:printedPerson,connected});
   assert(check.detached);assert.equal(check.count,expectedPages);assert.equal(check.privateText,false);assert.deepEqual(check.overflow,[],`${format} overflow (connected=${connected}, wide=${wide})`);
   const carriesQR=format!=='manifest'&&!(connected&&['receipt','slip'].includes(format));
   const expectedCode=connected?connectedParcelQR(parcel.id):'CP1:'+parcel.id;
   assert.equal(check.decoded,carriesQR?expectedCode:null);
   if(format==='a4')assert.equal(check.blanks,offset);
   await page.emulateMedia({media:'print'});
   const clipped=await page.locator('.cp-sheet').evaluateAll(sheets=>sheets.flatMap(sheet=>{
    const bounds=sheet.getBoundingClientRect();
    const min=(sheet.matches('.cp-thermal')?4.7:sheet.matches('.cp-a4')?8.5:11.5)*96/25.4;
    return [...sheet.querySelectorAll('h1,h2,.cp-qr,.cp-footer,.cp-label,.cp-signatures,.cp-table,.cp-handling-marks,.cp-city-stripe')].flatMap(node=>{
     const r=node.getBoundingClientRect();
     return Math.min(r.left-bounds.left,r.top-bounds.top,bounds.right-r.right,bounds.bottom-r.bottom)<min-1
      ?[{node:node.className||node.tagName,mm:[r.left-bounds.left,r.top-bounds.top,bounds.right-r.right,bounds.bottom-r.bottom].map(px=>Number((px*25.4/96).toFixed(2)))}]:[];
    });
   }));
   assert.deepEqual(clipped,[],`${format} print-mode inks preserve paper margins`);
   const name=join(output,format+(connected?'-equipe':'')+(wide==='arabic'?'-darija':wide?'-large':''));
   const pdf=name+'.pdf';await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});
   const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'});assert.match(info,new RegExp(`Pages:\\s+${expectedPages}`));
   const size=info.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/);const expected=format==='thermal'?[100,150]:[210,297];for(let i=0;i<2;i++)assert(Math.abs(Number(size[i+1])*25.4/72-expected[i])<.2,'Physical page size');
   const contents=execFileSync('pdftotext',['-layout',pdf,'-'],{encoding:'utf8'});assert(!contents.includes('PRIVATE_NOTE'));assert(!contents.includes('APPLICATION_NOT_PRINTED'));const sticker=['a4','thermal'].includes(format);
   if(sticker){
    assert.doesNotMatch(contents,/affranchissement|projet non contractuel|github\.io/i);
    assert.match(contents,/SIREN/);
    if(wide==='arabic'){
     const arabicRows=await page.locator('.cp-label [dir=auto]').evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).direction==='rtl').length);
     assert(arabicRows>=10,'Adresses en darija gardées sans chevauchement');
    }
   }else{
    if(format==='receipt')assert.doesNotMatch(contents,/affranchissement|Agence de dépôt\s*:/);
    else assert.match(contents,/affranchissement/);
    if(format==='receipt'){
     assert.doesNotMatch(contents,/TG-DEPOT-04-AGENCE|Consultez votre suivi/);
     assert.match(contents,/50\s+€/);
     assert.match(contents,/500\s+DH/);
     assert.match(contents,/SHEIN interdits/);
    }
   }
   if(connected){assert(contents.includes(trackingNumber));assert(!contents.includes('duperopope.github.io/colispret/#suivi'));assert(!contents.includes(parcel.id));}
   if(format==='a4'||format==='thermal'){
    const allLegalInside=await page.locator('.cp-label .cp-footer').evaluateAll(nodes=>nodes.every(node=>{
     const label=node.closest('.cp-label'),bottom=label.getBoundingClientRect().bottom;
     const inner=bottom-parseFloat(getComputedStyle(label).borderBottomWidth);
     return node.getBoundingClientRect().bottom<=inner+0.5;
    }));
    assert(allLegalInside,'Legal text stays inside the label border');
    assert.match(contents,/Fragile/);
    assert.match(contents.replace(/[\u202a-\u202e\u2066-\u2069]/g,''),/TATA GOLDEN[^\n]*\n.*ÉTIQUETTE COLIS/i);
    const printedIcons=await page.locator('.cp-handling-mark svg').evaluateAll(nodes=>nodes.every(node=>{
     const {width,height}=node.getBoundingClientRect();
     return width>=33&&height>=33&&getComputedStyle(node).visibility==='visible';
    }));
    assert(printedIcons,'SVG drawings keep their physical dimensions in print media');
   }
   const margin=format==='thermal'?4.7:format==='a4'?8.5:11.5;
   const qrBox=carriesQR?await page.locator('.cp-sheet .cp-qr').first().evaluate(node=>{
    const paper=node.closest('.cp-sheet').getBoundingClientRect(),qr=node.getBoundingClientRect();
    return {x:(qr.left-paper.left)/paper.width,y:(qr.top-paper.top)/paper.height,w:qr.width/paper.width,h:qr.height/paper.height};
   }):null;
   await inkOnPaper(page,pdf,name,1,150,carriesQR?expectedCode:null,margin,qrBox);
   if(expectedPages>1)await inkOnPaper(page,pdf,name,expectedPages,96,null,margin);
   await page.emulateMedia({media:'screen'});
   await page.screenshot({path:name+'.png',fullPage:true});
  }
  const noTracking=await page.evaluate(async parcel=>{
   const root=await window.preparePrint({parcels:[{...parcel,ref:'',trackingNumber:parcel.id}],format:'receipt',connected:true});
   return root.textContent;
  },parcel);
  assert(noTracking.includes('Pas encore disponible'));assert(!noTracking.includes(parcel.id));
  const injection=await page.evaluate(async({parcel,person})=>{const p=structuredClone(parcel);p.ref='<img src=x onerror=alert(1)>';const root=await window.preparePrint({parcels:[p],sender:person,format:'thermal'});return {literal:root.textContent.includes(p.ref),images:root.querySelectorAll('img[src="x"]').length};},{parcel,person});assert(injection.literal);assert.equal(injection.images,0);
  for(const patch of [{ref:'x'.repeat(65)},{date:'2026-02-31'},{items:[{name:'x',sku:'',quantity:0}]}])assert(await page.evaluate(async({parcel,person,patch})=>{try{await window.preparePrint({parcels:[{...parcel,...patch}],sender:person,format:'a4'});return false;}catch{return true;}},{parcel,person,patch}));
  const sample=await page.evaluate(async parcel=>{
   const sender={name:'EXPÉDITEUR FICTIF',address:'10 rue de l’Exemple',city:'Saint-Étienne',postalCode:'42000',country:'France'};
   const recipient={name:'CLIENT EXEMPLE',address:'25 rue du Test',city:'Meknès',postalCode:'50000',country:'Maroc'};
   document.querySelector('.cp-print-root')?.remove();
   const root=await window.preparePrint({parcels:[{...parcel,sender,recipient,ref:'EXEMPLE',order:'',weight:3.2,carrier:'',tracking:'',items:[],handling:['fragile','upright','dry','unstackable']}],format:'thermal',connected:true,cityColors:{'Meknès':'#3e5a80'}});
   document.body.append(root);
   await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode()));
   const brand=root.querySelector('.cp-label-brand h1'), label=root.querySelector('.cp-label');
   return {title:brand.textContent, roomy:label.classList.contains('cp-label-roomy'), width:root.querySelector('.cp-handling-mark svg').getBoundingClientRect().width};
  },parcel);
  assert.equal(sample.title,'TATA GOLDEN');
  assert(sample.roomy&&sample.width>=39,'Pictogrammes agrandis sur une étiquette courante');
  if(process.env.CP_LABEL_SAMPLE){
   await page.emulateMedia({media:'print'});
   await page.pdf({path:process.env.CP_LABEL_SAMPLE,preferCSSPageSize:true,printBackground:true});
  }
  console.log('Print artifacts:',output);
 }finally{await browser?.close();await server.close();}
});
test('QR rejects URLs and personal data instead of encoding them',async()=>{
 const {qrDataUrl}=await import('../src/qr.js');
 for(const value of ['https://example.com','CP1:Nom et adresse','client@example.com',parcel.id,'CP1:'+parcel.id+'?name=Alice'])await assert.rejects(qrDataUrl(value),TypeError);
 assert.match(await qrDataUrl('CP1:'+parcel.id),/^data:image\/png;base64,/);
});
