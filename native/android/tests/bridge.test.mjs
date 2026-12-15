import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../native-bridge.js',import.meta.url),'utf8');
function context({top=true,origin='https://appassets.androidplatform.net',active=true}={}) {
 const listeners=new Map(),events=[],messages=[];
 const window={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),dispatchEvent:e=>events.push(e.type)};
 window.top=top?window:{};
 const sandbox={window,location:{origin},navigator:{userActivation:{isActive:active}},Event:class{constructor(type){this.type=type}}};
 vm.runInNewContext(script,sandbox);
 return {window,listeners,events,messages,activate(){listeners.get('message')({data:'colispret-native-v1',ports:[{postMessage:data=>messages.push(JSON.parse(data))}]})}};
}
for (const options of [{top:false},{origin:'https://evil.example'}]) assert.equal(context(options).listeners.size,0);
const c=context();c.activate();assert.equal(c.window.ColisPretNative.version,'1');assert.equal(c.window.ColisPretNative.maxSaveBytes,10485760);
c.window.ColisPretNative.print('Label');c.window.ColisPretNative.save('test.json','application/json','e30=');
assert.deepEqual(c.messages,[{action:'print',title:'Label'},{action:'save',filename:'test.json',mime:'application/json',base64:'e30='}]);
assert.deepEqual(c.events,['colispret-native-ready']);assert.equal(c.listeners.size,0);
assert.throws(()=>c.window.ColisPretNative.save('x','text/plain','A'.repeat(13981017)),/10 Mio/);
const inactive=context({active:false});inactive.activate();assert.throws(()=>inactive.window.ColisPretNative.print('Label'),/action utilisateur/);
console.log('Native bridge: top frame, origin, gesture, size and message contract verified');
