import test from 'node:test';import assert from 'node:assert/strict';
import {withDeadline,authFetch} from '../platform/auth-restoration.js';
import {cachedAvatar,clearAvatarCache,saveAvatar} from '../platform/avatar-cache.js';
test('bounded verification resolves normally and abandons hung waits',async()=>{assert.equal(await withDeadline(Promise.resolve('verified'),20),'verified');await assert.rejects(withDeadline(new Promise(()=>{}),5),/taking too long/);});
test('auth transport respects caller cancellation as well as its own deadline',async t=>{const controller=new AbortController();controller.abort();t.mock.method(globalThis,'fetch',async(i,o)=>{assert.equal(o.signal.aborted,true);throw o.signal.reason;});await assert.rejects(authFetch('https://fixture.example',{signal:controller.signal}));});
test('avatar previews require the exact verified owner, bounded raster data and an unexpired timestamp',async t=>{
 const values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),key:i=>[...values.keys()][i],get length(){return values.size;}};
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:storage});t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage;});const item={owner:'A',at:Date.now(),src:'data:image/png;base64,AAAA'};
 values.set('loox-avatar-image:A',JSON.stringify(item));assert.equal(cachedAvatar('A'),item.src);assert.equal(cachedAvatar('B'),null);
 for(const bad of [{...item,owner:'B'},{...item,at:Date.now()-300001},{...item,at:Date.now()+5000},{...item,src:'data:image/svg+xml;base64,AAAA'},{...item,src:'https://evil.example/pixel'}]){values.set('loox-avatar-image:A',JSON.stringify(bad));assert.equal(cachedAvatar('A'),null);}
 values.set('loox-avatar-image:B',JSON.stringify({...item,owner:'B'}));clearAvatarCache('B');assert.equal(values.has('loox-avatar-image:A'),false);assert.equal(values.has('loox-avatar-image:B'),true);clearAvatarCache();assert.equal(values.size,0);
 let called=false;t.mock.method(globalThis,'fetch',async()=>{called=true;});await saveAvatar('A','blob:fixture',()=>false);assert.equal(called,false);
});

import {transientAuthFailure,verifiedStoredIdentity,createRestorationRecovery} from '../platform/auth-restoration.js';
test('only transport and temporary service failures are recoverable',()=>{
 for(const error of [new TypeError('Failed to fetch'),{name:'AbortError'},{name:'AuthRetryableFetchError'},{status:503},{status:429},Error('Account verification is taking too long.'),Error('Account library timed out.'),Error('Config unavailable',{cause:{status:503}})])
  assert.equal(transientAuthFailure(error),true);
 for(const error of [{status:400},{status:401},{status:403},Error('Your account changed.'),Error('Account setup is pending.')])
  assert.equal(transientAuthFailure(error),false);
});
test('same-owner token rotation is reverified before restoring identity',async()=>{
 let saved={access_token:'old-token',user:{id:'A'}},reads=0;const verified=[];
 const api={auth:{
  getSession:async()=>({data:{session:{...saved}}}),
  getUser:async token=>{verified.push(token);if(++reads===1)saved={access_token:'new-token',user:{id:'A'}};return {data:{user:{id:'A'}}};}
 }};
 assert.equal((await verifiedStoredIdentity(api,()=>saved)).id,'A');
 assert.deepEqual(verified,['old-token','new-token']);
});
test('a logout or account switch during verification fails closed',async()=>{
 for(const next of [null,{access_token:'new',user:{id:'B'}}]){
  let saved={access_token:'old',user:{id:'A'}};
  const api={auth:{getSession:async()=>({data:{session:{...saved}}}),getUser:async()=>{saved=next;return {data:{user:{id:'A'}}};}}};
  await assert.rejects(verifiedStoredIdentity(api,()=>saved),/account changed/);
 }
});
test('a provider returning another user cannot restore the cached account',async()=>{
 const saved={access_token:'old',user:{id:'A'}};
 const api={auth:{getSession:async()=>({data:{session:saved}}),getUser:async()=>({data:{user:{id:'B'}}})}};
 await assert.rejects(verifiedStoredIdentity(api,()=>saved),/account changed/);
});
test('failed verification preserves error status and never returns cached identity',async()=>{
 const saved={access_token:'old',user:{id:'A'}},error={status:503,message:'Temporary outage'};
 const api={auth:{getSession:async()=>({data:{session:saved}}),getUser:async()=>({error})}};
 await assert.rejects(verifiedStoredIdentity(api,()=>saved),e=>e===error);
 assert.equal(saved.access_token,'old');
});
test('recovery deduplicates retries, stops at its budget, and resumes on connectivity',async()=>{
 let queue=new Map(),id=0,calls=0,online=true;const outage=new TypeError('Failed to fetch');
 const recovery=createRestorationRecovery({retry:()=>{calls++;recovery.failed(outage);},canRetry:()=>online,
  setTimer:fn=>{queue.set(++id,fn);return id;},clearTimer:key=>queue.delete(key),delays:[1,2]});
 const tick=async()=>{const [key,fn]=queue.entries().next().value;queue.delete(key);fn();await Promise.resolve();await Promise.resolve();};
 recovery.failed(outage);recovery.failed(outage);assert.equal(queue.size,1);
 await tick();await tick();assert.equal(calls,2);assert.equal(queue.size,0);
 online=false;recovery.resume();assert.equal(queue.size,0);
 online=true;recovery.resume();assert.equal(queue.size,1);recovery.succeeded();assert.equal(queue.size,0);
 recovery.failed({status:401});assert.equal(queue.size,0);
});
