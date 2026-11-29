const test=require('node:test');const assert=require('node:assert/strict');const core=require('../loox-photo-core.js');
test('four rotations restore rectangle position and two flips restore position',()=>{let o={type:'shape',x:12,y:24,w:40,h:20},w=320,h=180;for(let i=0;i<4;i++){o=core.rotateLayer(o,1,w,h);[w,h]=[h,w]}assert.equal(o.x,12);assert.equal(o.y,24);assert.equal(o.rotation,0);o=core.flipLayer(core.flipLayer(o,true,w,h),true,w,h);assert.equal(o.x,12);assert.equal(o.flipX,false)});
test('rotation maps overlay center and brush points into rotated canvas',()=>{const o=core.rotateLayer({type:'shape',x:10,y:20,w:40,h:30},1,300,200);assert.equal(o.x+20,165);assert.equal(o.y+15,30);assert.deepEqual(core.rotateLayer({type:'stroke',points:[{x:10,y:20},{x:30,y:40}]},1,300,200).points,[{x:180,y:10},{x:160,y:30}])});
test('inverse hit testing honors rotated and mirrored objects',()=>{const point=core.localPoint({x:40,y:10},{x:10,y:20,w:40,h:20,rotation:90});assert.ok(Math.abs(point.x-10)<.0001);assert.ok(Math.abs(point.y-20)<.0001)});
test('center snapping preserves dimensions and leaves distant rectangles alone',()=>{const snap=core.snapCenter({x:31,y:20,w:40,h:60},100,100,{x:2,y:2});assert.equal(snap.rect.x,30);assert.equal(snap.rect.w,40);assert.equal(snap.vertical,true);assert.deepEqual(core.snapCenter({x:5,y:3,w:40,h:60},100,100,{x:2,y:2}).rect,{x:5,y:3,w:40,h:60})});
test('export sizing validates dimensions and preserves preset aspect ratio',()=>{assert.deepEqual(core.outputSize(1200,800,'720'),{w:720,h:480});assert.deepEqual(core.outputSize(1200,800,'original'),{w:1200,h:800});assert.deepEqual(core.outputSize(1200,800,'custom',420,420),{w:420,h:420});for(const dims of [[NaN,200],[0,200],[8001,2],[8000,8000],[200.1,400]])assert.throws(()=>core.outputSize(1200,800,'custom',...dims))});

test('crop bounds exclude off-canvas areas and reject invisible photos',()=>{
 assert.deepEqual(core.intersectCropBounds({x:-20,y:30,w:100,h:90},200,100),{x:0,y:30,w:80,h:70});
 assert.equal(core.intersectCropBounds({x:300,y:0,w:40,h:40},200,100),null);
});
test('precise crop sizes retain a locked ratio and stay within the photo',()=>{
 const r={x:30,y:40,w:60,h:40},b={x:20,y:30,w:100,h:80};
 assert.deepEqual(core.editCrop(r,b,'w',90,1.5),{x:30,y:40,w:90,h:60});
 assert.deepEqual(core.editCrop(r,b,'h',100,1.5),{x:30,y:40,w:90,h:60});
 assert.deepEqual(core.editCrop(r,b,'right',10),{x:50,y:40,w:60,h:40});
});
test('empty crop fields do not move or resize the crop selection',()=>{
 const r={x:10,y:20,w:80,h:60},b={x:0,y:0,w:100,h:100};
 for(const value of ['', ' ', NaN, Infinity])assert.equal(core.editCrop(r,b,'x',value),null);
 assert.equal(r.x,10);assert.equal(r.w,80);
});
