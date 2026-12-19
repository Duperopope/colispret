import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const width of [375,1440]){
  const p=await browser.newPage({viewport:{width,height:800}});
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/';
  await p.goto(url);
  await p.evaluate(async()=>{
    const {preparePrint}=await import('/colispret/src/printing.js');
    const {prepareParcelDocuments}=await import('/colispret/src/CounterPrint.js');
    const person={name:'Nora Exemple',address:'19 rue de la Démonstration',postalCode:'42000',city:'Saint-Étienne',country:'France',phone:'06 00 00 00 00'};
    const cases=Array.from({length:24},(_,i)=>({
      id:'c26e18ea-935a-4a36-8396-d183caa102'+i.toString(16).padStart(2,'0'),trackingNumber:'TG-00AB-CD34-EF56-AB78-CD90',ref:'',
      createdAt:'2026-03-30T09:00:00Z',events:[],items:[],handling:i%4===0?[]:i%4===1?['fragile']:i%4===2?['fragile','upright']:['fragile','upright','dry','unstackable'],
      weight:20,sender:{...person,...(i>=12?{company:'Démo longue société logistique commerciale'}:{})},
      recipient:{...person,city:'Meknès',postalCode:'50000',country:'Maroc',address:'Lotissement '.repeat(1+Math.min(3,Math.floor(i/4)))+'12'}
    }));
    const root=await preparePrint({parcels:cases,connected:true,cityColors:{'meknès':'#c96e9f'},format:'a4'});
    root.classList.add('cp-preview-pages');document.body.append(root);document.body.classList.add('cp-preview-active');
    await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode()));
  });
  await p.emulateMedia({media:'print'});
  const metrics=await p.evaluate(()=>Array.from(document.querySelectorAll('.cp-label')).map((e,index)=>{
    const l=e.getBoundingClientRect(), q=e.querySelector('.cp-qr').getBoundingClientRect();
    return {index,overflow:Math.round(q.bottom-l.bottom),klass:e.className};}));
  assert.equal(metrics.length,24);
  assert.deepEqual(metrics.filter(o=>o.overflow>0),[],`${width}px : le QR ne doit jamais dépasser du cadre en mode impression`);
  console.log(`${width}px : 24 étiquettes avec et sans pictogrammes, QR intégralement dans le cadre`);
  await p.close();
 }
}finally{await browser.close();await server.close();}
