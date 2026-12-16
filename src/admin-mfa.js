import QRCode from 'qrcode';

export function totpFactors(input){
 const factors=Array.isArray(input)?input:input?.all;
 if(!Array.isArray(factors)) throw new TypeError('Configuration de vérification indisponible.');
 return factors.filter(f=>f?.factor_type==='totp'&&typeof f.id==='string'&&f.id&&['verified','unverified'].includes(f.status));
}

export function otpCode(input){
 return input.replace(/\s/g,'').replace(/[^0-9]/g,'').slice(0,6);
}

export async function enrollmentView(data){
 const id=data?.id, {uri,secret}=data?.totp??{};
 const invalid=()=>new TypeError('Configuration de vérification indisponible.');
 if(typeof id!=='string'||!id||typeof uri!=='string'||uri.length>1000||typeof secret!=='string'||!/^[A-Z2-7]{16,128}={0,6}$/i.test(secret))throw invalid();
 let url;
 try{url=new URL(uri);}catch{throw invalid();}
 if(url.protocol!=='otpauth:'||url.host!=='totp'||url.searchParams.get('secret')!==secret)throw invalid();
 return {id,secret,image:await QRCode.toDataURL(uri,{errorCorrectionLevel:'M',width:240,margin:4})};
}
