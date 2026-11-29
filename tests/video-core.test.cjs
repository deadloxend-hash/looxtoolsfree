const {test}=require('node:test');const assert=require('node:assert/strict');const c=require('../loox-video-core.js');
const Core=c;
test('interpolation clamps endpoints, handles unsorted keys and supports easing',()=>{const keys=[{t:2,v:1},{t:0,v:0,ease:'ease-in'}];assert.equal(c.valueAt(keys,-1,9),0);assert.equal(c.valueAt(keys,1,9),.25);assert.equal(c.valueAt(keys,3,9),1);assert.equal(c.valueAt([],1,9),9)});
test('evaluated animation does not mutate editing values',()=>{const clip={x:.5,animation:{x:[{t:0,v:0},{t:2,v:1}]}};assert.equal(c.evaluated(clip,1).x,.5);assert.equal(c.evaluated(clip,2).x,1);assert.equal(clip.x,.5)});
test('undo clone isolates crop, motion and volume keyframes',()=>{const clip={cropSource:{x:.1},animation:{x:[{t:0,v:1}]},keys:[{t:1,v:1}]};const copy=c.clone(clip);copy.cropSource.x=1;copy.animation.x[0].v=2;copy.keys[0].v=0;assert.equal(clip.cropSource.x,.1);assert.equal(clip.animation.x[0].v,1);assert.equal(clip.keys[0].v,1)});
test('split preserves source time, total duration and interpolated key boundary',()=>{const clip={start:3,duration:4,trimStart:2,rate:2,x:.5,animation:{x:[{t:0,v:0},{t:4,v:1}]},keys:[{t:0,v:0},{t:4,v:1}]};const [l,r]=c.splitClip(clip,1);assert.equal(l.duration+r.duration,4);assert.equal(r.start,4);assert.equal(r.trimStart,4);assert.equal(r.animation.x[0].v,.25);assert.equal(r.keys[0].v,.25);assert.equal(l.animation.x.at(-1).t,1);assert.equal(clip.duration,4)});
test('project rejects wrong version, duplicate clip ids and oversized keys',()=>{assert.throws(()=>c.validateProject({version:1,clips:[]}));assert.throws(()=>c.validateProject({version:2,clips:[{id:1,kind:'video'},{id:1,kind:'image'}]}));assert.throws(()=>c.validateProject({version:2,clips:[{id:1,kind:'text',start:0,duration:1,animation:{x:Array(2001).fill({t:0,v:0})}}]}))});
test('project data strips executable URLs/prototype fields and bounds numeric data',()=>{const data=c.validateProject(JSON.parse('{"version":2,"bg":"javascript:alert(1)","clips":[{"id":1,"kind":"text","start":0,"duration":2,"x":100000,"url":"https://attacker.test/a","media":"bad","__proto__":{"polluted":true},"animation":{"x":[{"t":999,"v":999}]}}]}'));assert.equal(data.bg,'#000000');assert.equal(data.clips[0].x,3);assert.equal(data.clips[0].url,undefined);assert.equal(data.clips[0].animation.x[0].t,2);assert.equal({}.polluted,undefined)});
test('portrait export keeps requested short edge and even codec dimensions',()=>{assert.deepEqual(c.dimensions('9:16',1080),[1080,1920]);assert.deepEqual(c.dimensions('16:9',720),[1280,720]);assert.deepEqual(c.dimensions('4:5',480),[480,600])});

test('canvas hit testing follows rotation, scale and non-square pixel dimensions',()=>{
 const c={x:.5,y:.5,w:.2,h:.1,scale:2,angle:90};
 assert.ok(Core.layerContains(c,500,430,1000,500));
 assert.ok(!Core.layerContains(c,600,250,1000,500));
 const p=Core.layerLocal(c,500,430,1000,500);
 assert.ok(Math.abs(p.x-90)<1e-8);assert.ok(Math.abs(p.y)<1e-8);
 const corners=Core.layerCorners(c,1000,500);
 assert.ok(Math.abs(corners[0].x-550)<1e-8);assert.ok(Math.abs(corners[0].y-50)<1e-8);
});

test('fit keeps all portrait pixels and fill covers the canvas',()=>{
 const fit=Core.frameMedia(1080,1920,1920,1080);
 assert.equal(fit.h,1);assert.ok(Math.abs(fit.w-.31640625)<1e-8);
 assert.equal(fit.w*1920/(fit.h*1080),1080/1920);
 const fill=Core.frameMedia(1080,1920,1920,1080,'cover');
 assert.equal(fill.w,1);assert.equal(fill.h,1);assert.equal(fill.fit,'cover');
});
