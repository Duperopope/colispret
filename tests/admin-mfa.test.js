import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enrollmentView,otpCode,totpFactors} from '../src/admin-mfa.js';

test('factor list keeps verified and pending TOTP factors only',()=>{
 const factors=[
  {id:'confirmed',factor_type:'totp',status:'verified'},
  {id:'pending',factor_type:'totp',status:'unverified'},
  {id:'mobile',factor_type:'phone',status:'verified'},
  {id:'unknown',factor_type:'totp',status:'other'}
 ];
 assert.deepEqual(totpFactors({all:factors}),factors.slice(0,2));
 assert.deepEqual(totpFactors(factors),factors.slice(0,2));
 assert.throws(()=>totpFactors(undefined));
});
test('authenticator codes remain strings and preserve their leading zeroes',()=>{
 assert.equal(otpCode(' 001 020\n'),'001020');
 assert.equal(otpCode('00-12-34-56'),'001234');
});
test('configuration builds a local QR PNG and rejects external URLs or mismatched keys',async()=>{
 const secret='JBSWY3DPEHPK3PXP';
 const input={id:'test',totp:{uri:'otpauth://totp/Demo?secret='+secret,secret}};
 const output=await enrollmentView(input);
 assert.equal(output.id,input.id);
 assert.equal(output.secret,secret);
 assert.match(output.image,/^data:image\/png;base64,/);
 assert.equal(Object.hasOwn(output,'uri'),false);
 for(const uri of ['https://example.test?secret='+secret,'otpauth://hotp/Demo?secret='+secret,'otpauth://totp/Demo?secret=BAD','invalid'])
  await assert.rejects(enrollmentView({...input,totp:{...input.totp,uri}}),{message:'Configuration de vérification indisponible.'});
});
