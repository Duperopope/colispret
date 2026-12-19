import assert from 'node:assert/strict';
import pngjs from 'pngjs';
import jsQR from 'jsqr';
import {connectedParcelQR} from '../src/parcel-qr.js';

export async function checkPrintedParcelQR(page,ids,where){
 const urls=await page.locator('.cp-preview-pages img.cp-qr').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('src')));
 assert.equal(urls.length,ids.length,where+' : nombre de codes');
 const actual=urls.map(url=>{
  assert.match(url,/^data:image\/png;base64,/);
  const png=pngjs.PNG.sync.read(Buffer.from(url.slice(url.indexOf(',')+1),'base64'));
  const decoded=jsQR(new Uint8ClampedArray(png.data),png.width,png.height,{inversionAttempts:'dontInvert'});
  assert(decoded,where+' : code illisible');
  return decoded.data;
 });
 // Several printable routes reorder parcels by the selected sort.
 assert.deepEqual(actual.sort(),ids.map(connectedParcelQR).sort(),where+' : adresse HTTPS canonique, uniquement le colis concerné');
}
