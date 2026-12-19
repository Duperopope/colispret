// Canonical printed QR. A fragment keeps the opaque parcel ID out of the
// web host request, referrer, and query string. It is not proof of custody.
export const parcelQRHome='https://duperopope.github.io/colispret/';
const fragmentPrefix='#colis=';
const legacyPrefix='CP1:';
const uuidV4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parcelId(value){
 return typeof value==='string'&&value.length===36&&uuidV4.test(value)?value.toLowerCase():null;
}

export function connectedParcelQR(id){
 const clean=parcelId(id);
 if(!clean)throw new TypeError('Identifiant de colis invalide.');
 return parcelQRHome+fragmentPrefix+clean;
}

export function parcelIdFromFragment(value){
 return typeof value==='string'&&value.startsWith(fragmentPrefix)?parcelId(value.slice(fragmentPrefix.length)):null;
}

export function parcelIdFromCode(value){
 if(typeof value!=='string')return null;
 if(value.startsWith(legacyPrefix))return parcelId(value.slice(legacyPrefix.length));
 if(!value.startsWith(parcelQRHome))return null;
 return parcelIdFromFragment(value.slice(parcelQRHome.length));
}
