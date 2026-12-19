import QRCode from 'qrcode';
import {parcelIdFromCode} from './parcel-qr.js';
/** The parcel ID only, either as a legacy CP1 code or the canonical site link. */
export async function qrDataUrl(value) {
  if (!parcelIdFromCode(value)) throw new TypeError('Le QR doit identifier uniquement un colis ColisPrêt.');
  return QRCode.toDataURL(value, {type:'image/png',errorCorrectionLevel:'M',margin:4,width:320,color:{dark:'#000000',light:'#ffffff'}});
}
