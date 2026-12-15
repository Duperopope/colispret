import QRCode from 'qrcode';
const parcelCode = /^CP1:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Local identifier only. No customer data, address, URL or tracking number. */
export async function qrDataUrl(value) {
  if (typeof value !== 'string' || !parcelCode.test(value)) throw new TypeError('Le QR doit contenir uniquement CP1: suivi de l’identifiant UUID du colis.');
  return QRCode.toDataURL(value, {type:'image/png',errorCorrectionLevel:'M',margin:4,width:320,color:{dark:'#000000',light:'#ffffff'}});
}
