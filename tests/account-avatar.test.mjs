import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
test('shared avatar deduplicates loads, survives header replacement and isolates account changes',async()=>{
 const cache=new Map(),pending=new Map();let requests=0,images=0,invalidations=0;
 class Holder{constructor(){this.isConnected=true;this.child=null;this.classList={toggle(){},remove(){}};}querySelector(){return this.child;}replaceChildren(img){this.child=img;}}
 class MockImage{set src(value){this.value=value;queueMicrotask(()=>this.onload?.());}get src(){return this.value;}}
 let holders=[new Holder()];
 const context={cachedAvatar:()=>null,saveAvatar:async()=>{},clearAvatarCache(){},URL:{revokeObjectURL(){}},Date,Promise,Image:MockImage,queueMicrotask,document:{querySelectorAll:()=>holders},sessionStorage:{getItem:key=>cache.get(key),setItem:(k,v)=>cache.set(k,v)},cloudRequest:async(state)=>{requests++;return new Promise(resolve=>pending.set(state.user.id,resolve));},cloudImage:async(state,id)=>{images++;return 'blob:'+id+':'+images;},invalidateCloudImage(){invalidations++;}};
 const source=(await readFile(new URL('../platform/account-avatar.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/export /g,'')+'\nthis.sync=syncAccountAvatar;';vm.runInNewContext(source,context);
 const a={user:{id:'a'},account:{profile:{name:'Alice'}}};
 const first=context.sync(a),duplicate=context.sync(a);assert.equal(requests,1);pending.get('a')({avatar_path:'a/avatar.webp'});await Promise.all([first,duplicate]);await Promise.resolve();assert.equal(holders[0].child.src,'blob:a:1');
 holders=[new Holder()];await context.sync(a);await Promise.resolve();assert.equal(requests,1);assert.equal(holders[0].child.src,'blob:a:1');
 const old=context.sync(a,true);const b={user:{id:'b'},account:{profile:{name:'Bob'}}};holders=[new Holder()];const current=context.sync(b);pending.get('b')({avatar_path:'b/avatar.webp'});await current;pending.get('a')({avatar_path:'a/changed.webp'});await old;await Promise.resolve();assert.match(holders[0].child.src,/blob:b:/);assert.equal(invalidations,1);
 for(const value of cache.values())assert.ok(!value.includes('blob:'));
});

test('verified owner preview avoids media requests and is removed from holders on logout',async()=>{
 let requests=0,child=null;const host={isConnected:true,classList:{toggle(){},remove(){}},querySelector:()=>child,replaceChildren:img=>{child=img;},set textContent(v){child=null;}};
 class Image{set src(v){this.value=v;queueMicrotask(()=>this.onload?.());}get src(){return this.value;}}
 const context={Date,Promise,Image,URL:{revokeObjectURL(){}},document:{querySelectorAll:()=>[host]},cachedAvatar:id=>id==='A'?'data:image/png;base64,AAAA':null,saveAvatar:async()=>{},clearAvatarCache(){},cloudRequest:async()=>{requests++;throw Error('Must use valid preview');},invalidateCloudImage(){}};
 const source=(await readFile(new URL('../platform/account-avatar.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/export /g,'')+'\nthis.sync=syncAccountAvatar;';vm.runInNewContext(source,context);
 await context.sync({user:{id:'A'}});await Promise.resolve();assert.equal(child.src,'data:image/png;base64,AAAA');assert.equal(requests,0);
 await context.sync({user:null,authRestoring:false});assert.equal(child,null);
});

function recoveryFixture({profile,image}={}){
 const timers=new Map(),events=new Map();let nextTimer=0,requests=0,images=0;
 const host={isConnected:true,child:null,classList:{toggle(){},remove(){}},querySelector(){return this.child;},replaceChildren(img){this.child=img;},set textContent(v){this.child=null;}};
 class Image{set src(v){this.value=v;queueMicrotask(()=>image?.(v)===false?this.onerror?.():this.onload?.());}get src(){return this.value;}}
 const context={Date,Promise,Image,queueMicrotask,URL:{revokeObjectURL(){}},document:{querySelectorAll:()=>[host]},window:{addEventListener:(name,fn)=>events.set(name,fn)},setTimeout(fn){const id=++nextTimer;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),sessionStorage:{getItem:()=>null,setItem(){}},cachedAvatar:()=>null,saveAvatar:async()=>{},clearAvatarCache(){},invalidateCloudImage(){},cloudRequest:async(state,path,options)=>{requests++;assert.equal(options.timeout,10000);return profile?profile(requests,state):{avatar_path:state.user.id+'/avatar.webp'};},cloudImage:async(state,id)=>{images++;return 'blob:'+id+':'+images;}};
 return {context,host,timers,events,get requests(){return requests;},async tick(){const [id,fn]=timers.entries().next().value||[];assert.ok(fn,'Expected a queued retry');timers.delete(id);fn();await new Promise(resolve=>setImmediate(resolve));}};
}
async function installRecovery(f){const source=(await readFile(new URL('../platform/account-avatar.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace(/export /g,'')+'\nthis.sync=syncAccountAvatar;';vm.runInNewContext(source,f.context);return f;}

test('a transient profile failure retries automatically and paints the recovered photo',async()=>{
 const f=await installRecovery(recoveryFixture({profile:n=>{if(n===1)throw Error('Profile timed out');return {avatar_path:'A/avatar.webp'};}}));
 await f.context.sync({user:{id:'A'}});assert.equal(f.host.child,null);assert.equal(f.timers.size,1);
 await f.tick();assert.equal(f.requests,2);assert.equal(f.host.child.src,'blob:A:1');assert.equal(f.timers.size,0);
});

test('bad image decoding has a bounded retry budget and connectivity can recover it',async()=>{
 let available=false;const f=await installRecovery(recoveryFixture({image:()=>available}));const state={user:{id:'A'}};
 await f.context.sync(state);await Promise.resolve();
 for(let n=0;n<3;n++)await f.tick();assert.equal(f.requests,4);assert.equal(f.timers.size,0);assert.equal(f.host.child,null);
 available=true;f.events.get('online')();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.host.child.src,'blob:A:5');assert.equal(f.timers.size,0);
});

test('an account change cancels retries and an upload refresh supersedes an older request',async()=>{
 const pending=[];const f=await installRecovery(recoveryFixture({profile:(n,state)=>new Promise(resolve=>pending.push({id:state.user.id,resolve}))}));const state={user:{id:'A'}};
 const old=f.context.sync(state);const update=f.context.sync(state,true);pending[1].resolve({avatar_path:'A/new.webp'});await update;await Promise.resolve();const photo=f.host.child;
 pending[0].resolve({avatar_path:null});await old;assert.equal(f.host.child,photo);
 const stale=f.context.sync(state,true);state.user=null;await f.context.sync(state);pending[2].resolve({avatar_path:'A/new.webp'});await stale;assert.equal(f.host.child,null);assert.equal(f.timers.size,0);
});

test('the account renderer and navigation share one avatar module instance',async()=>{
 const account=await readFile(new URL('../platform/account.js',import.meta.url),'utf8'),nav=await readFile(new URL('../loox-sitewide-nav.js',import.meta.url),'utf8');
 const a=account.match(/from '\.\/([^']*account-avatar\.js[^']*)'/)[1],b=nav.match(/import\(url\('([^']*account-avatar\.js[^']*)'\)/)[1];
 assert.equal(new URL(a,'https://loox.test/platform/').href,new URL(b,'https://loox.test/').href);
});
