import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {parcelIdFromQR,decodeParcelQR,imageSize} from '../src/qrReader.js';
const UUID='12345678-1234-4234-8234-123456789abc';
function realQR(text,invert=false){
 const qr=QRCode.create(text,{errorCorrectionLevel:'M'}).modules,scale=6,padding=4,width=(qr.size+2*padding)*scale,data=new Uint8ClampedArray(width*width*4);
 for(let y=0;y<width;y++)for(let x=0;x<width;x++){
  const row=Math.floor(y/scale)-padding,col=Math.floor(x/scale)-padding,dark=row>=0&&col>=0&&row<qr.size&&col<qr.size&&qr.get(row,col),color=(!!dark!==invert)?0:255,i=(y*width+x)*4;
  data[i]=data[i+1]=data[i+2]=color;data[i+3]=255;
 }
 return {data,width,height:width};
}
test('real generated parcel QR decodes to UUID only, including inverted colors',()=>{
 for(const invert of [false,true])assert.deepEqual(decodeParcelQR(realQR('CP1:'+UUID,invert)),{status:'found',id:UUID});
});
test('foreign URL, invalid variant and non-v4 QR never return a parcel ID',()=>{
 for(const value of ['https://example.com/CP1:'+UUID,'CP1:'+UUID.replace('-4234-','-1234-'),'CP1:'+UUID.replace('-8234-','-7234-'),'cp1:'+UUID]){
  assert.equal(parcelIdFromQR(value),null);assert.deepEqual(decodeParcelQR(realQR(value)),{status:'foreign',id:null});
 }
 assert.equal(parcelIdFromQR(' CP1:'+UUID),null);assert.equal(parcelIdFromQR('CP1:'+UUID+'\n'),null);
});
test('blank image and bounded image processing',()=>{
 const data=new Uint8ClampedArray(100*100*4).fill(255);
 assert.deepEqual(decodeParcelQR({data,width:100,height:100}),{status:'empty',id:null});
 assert.throws(()=>decodeParcelQR({data,width:100000,height:100000}));
 assert.throws(()=>imageSize(6000,4000));assert.throws(()=>imageSize(0,100));
 assert.deepEqual(imageSize(4000,3000),{width:1600,height:1200});
});
test('canonical parcel links are strict, share one ID with legacy labels, and leak no details',async()=>{
 const {connectedParcelQR,parcelIdFromFragment}=await import('../src/parcel-qr.js');
 const exact='https://duperopope.github.io/colispret/#colis='+UUID;
 assert.equal(connectedParcelQR(UUID.toUpperCase()),exact);
 assert.equal(parcelIdFromFragment('#colis='+UUID),UUID);
 assert.deepEqual(decodeParcelQR(realQR(exact)),{status:'found',id:UUID});
 assert.throws(()=>connectedParcelQR('a'+UUID));
 for(const bad of [
  exact.replace('https:','http:'),exact.replace('https://','https://user@'),exact.replace('github.io','github.io.example.invalid'),
  exact.replace('github.io','github.io:443'),exact.replace('/colispret/','/other/'),exact.replace('/colispret/','/colispret'),
  exact.replace('#colis=','?tracking=x#colis='),exact+'\n',exact+'&secret=customer',exact.replace('colis=','%63olis='),
  exact.replace(UUID,UUID.replace('-','%2D')),exact.replace(UUID,UUID.replace('-4234-','-1234-'))
 ]){
  assert.equal(parcelIdFromQR(bad),null,bad);
  assert.deepEqual(decodeParcelQR(realQR(bad)),{status:'foreign',id:null},bad);
 }
});
