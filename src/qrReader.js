import jsQR from 'jsqr';
import {parcelIdFromCode} from './parcel-qr.js';

export const parcelIdFromQR=parcelIdFromCode;

export const MAX_IMAGE_BYTES=12*1024*1024;
export const MAX_IMAGE_PIXELS=20_000_000;
export function decodeParcelQR(image){
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||image.width*image.height>2_560_000||image.data?.length!==image.width*image.height*4)throw Error('Image trop grande ou invalide.');
 const result=jsQR(image.data,image.width,image.height,{inversionAttempts:'attemptBoth'});
 if(!result)return {status:'empty',id:null};
 const id=parcelIdFromQR(result.data);
 return {status:id?'found':'foreign',id};
}
export function imageSize(width,height,max=1600){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width*height>MAX_IMAGE_PIXELS)throw Error('Cette image est trop grande. Choisissez une photo de moins de 20 mégapixels.');
 const scale=Math.min(1,max/Math.max(width,height));return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
