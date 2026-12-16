import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudRPC,getCloudSession,signIn,signOut} from '../src/cloud.js';

test('La passerelle refuse les appels hors session et les fonctions non prévues',async()=>{
 await assert.rejects(cloudRPC('cp_list_parcels'),{status:401});
 await assert.rejects(cloudRPC('../unexpected'),{status:400});
});
test('Jeton limité à la mémoire, appels authentifiés et déconnexion',async(t)=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,request)=>{
  calls.push({url,request});
  if(url.includes('grant_type=password'))return new Response(JSON.stringify({access_token:'jwt-test',refresh_token:'refresh-test',expires_in:3600,user:{id:'fixture',email:'fixture@example.invalid'}}));
  if(url.includes('/logout'))return new Response(null,{status:204});
  return new Response('[]');
 });
 const session=await signIn('fixture@example.invalid','Un secret fictif');
 assert.deepEqual(session,{user:{id:'fixture',email:'fixture@example.invalid'}});
 assert.deepEqual(await cloudRPC('cp_list_parcels'),[]);
 assert.equal(calls[1].request.headers.Authorization,'Bearer jwt-test');
 assert.equal(calls[1].request.credentials,'omit');
 assert.equal(calls[1].request.cache,'no-store');
 assert.equal(calls[1].request.redirect,'error');
 await signOut();
 assert.equal(getCloudSession(),null);
 await assert.rejects(cloudRPC('cp_list_parcels'),{status:401});
});
