import test from 'node:test';
import assert from 'node:assert/strict';
import {emailPreferenceLimit,forgetLoginEmail,readLoginEmail,saveLoginEmail} from '../src/login-email.js';

test('Login hint is opt-in, finite, email-only, and fails closed if storage is unavailable',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const useStorage=value=>Object.defineProperty(globalThis,'localStorage',{configurable:true,value});
 const stored=new Map();
 useStorage({getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)});
 try {
  assert.equal(readLoginEmail(),'');
  saveLoginEmail('private@example.invalid',false);
  assert.equal(stored.size,0);
  saveLoginEmail(' private@example.invalid ',true);
  assert.equal(readLoginEmail(),'private@example.invalid');
  const [key,raw]=[...stored][0];
  const value=JSON.parse(raw);
  assert.deepEqual(Object.keys(value).sort(),['email','expires']);
  assert(value.expires>Date.now()&&value.expires<=Date.now()+emailPreferenceLimit);
  stored.set(key,JSON.stringify({...value,expires:Date.now()-1}));
  assert.equal(readLoginEmail(),'');
  assert.equal(stored.size,0);
  saveLoginEmail('two@example.invalid',true);
  forgetLoginEmail();
  assert.equal(readLoginEmail(),'');
  saveLoginEmail('not an email',true);
  assert.equal(stored.size,0);
  useStorage({getItem:()=>{throw Error();},setItem:()=>{throw Error();},removeItem:()=>{throw Error();}});
  assert.doesNotThrow(()=>saveLoginEmail('person@example.invalid',true));
  assert.equal(readLoginEmail(),'');
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;}
});
