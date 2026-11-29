const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const Core=require('../loox-video-core.js');
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../loox-crop-controls.js'),'utf8'),sandbox);
const Crop=sandbox.window.LOOXCrop;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} should equal ${b}`);
const base={id:1,x:.5,y:.5,w:1,h:1,scale:1,angle:0,flipX:1,flipY:1,zoom:1,panX:0,panY:0,fit:'contain',cropSource:{x:0,y:0,w:1,h:1}};

test('crop center moves the frame while handles select resize operations',()=>{
 const r={x:.2,y:.2,w:.6,h:.6};
 assert.equal(Crop.hit(r,.5,.5,360,200),'move');
 assert.equal(Crop.hit(r,.2,.2,360,200),'nw');
 assert.equal(Crop.hit({x:0,y:0,w:1,h:1},.5,.5,25,20,{radius:18}),'move');
 assert.equal(Crop.hit(r,.8,.5,360,200),'e');
 const moved=Crop.drag(r,'move',{x:.5,y:.5},{x:1.1,y:1.2},360,200,0);
 near(moved.x,.4);near(moved.y,.4);near(moved.w,r.w);near(moved.h,r.h);
});

test('locked corner resizing retains the opposite corner at the image boundary',()=>{
 const r={x:.2,y:.2,w:.4,h:.4};
 const result=Crop.drag(r,'se',{x:.6,y:.6},{x:3,y:2},400,400,1);
 near(result.x,.2);near(result.y,.2);near(result.w,.8);near(result.h,.8);
});

test('all locked resize handles keep ratio, anchor and bounds',()=>{
 for(const mode of ['nw','n','ne','e','se','s','sw','w'])for(const ratio of [1,16/9,9/16,4/5])for(const d of [-2,-.1,.2,3]){
  const r={x:.15,y:.2,w:.55,h:.5},result=Crop.drag(r,mode,{x:.4,y:.4},{x:.4+d,y:.4-d/2},390,240,ratio,{minPixels:40});
  assert.ok(result.x>=-1e-9&&result.y>=-1e-9&&result.x+result.w<=1+1e-9&&result.y+result.h<=1+1e-9);
  near(result.w*390/(result.h*240),ratio);
  if(mode.includes('w'))near(result.x+result.w,r.x+r.w);else if(mode.includes('e'))near(result.x,r.x);else near(result.x+result.w/2,r.x+r.w/2);
  if(mode.includes('n'))near(result.y+result.h,r.y+r.h);else if(mode.includes('s'))near(result.y,r.y);else near(result.y+result.h/2,r.y+r.h/2);
 }
});

test('crop frame excludes portrait letterboxing and preserves full source pixels',()=>{
 const frame=Core.visibleMediaFrame(base,1080,1920,1920,1080);
 near(frame.w,.31640625);near(frame.h,1);near(frame.x,.5);
 near(frame.cropSource.x,0);near(frame.cropSource.w,1);
 const applied=Core.applyFrameCrop(frame,{x:0,y:0,w:1,h:1},1920,1080);
 near(applied.w,frame.w);near(applied.h,frame.h);near(applied.cropSource.h,1);
});

test('zoomed cover crop uses only the source pixels currently visible',()=>{
 const frame=Core.visibleMediaFrame({...base,fit:'cover',zoom:2,panX:100},1920,1080,1920,1080);
 near(frame.w,1);near(frame.h,1);near(frame.cropSource.x,.5);near(frame.cropSource.y,.25);near(frame.cropSource.w,.5);near(frame.cropSource.h,.5);
});

test('crop movement applies in the rotated and mirrored layer coordinate system',()=>{
 const c={...base,scale:2,angle:90,flipX:-1};
 const result=Core.applyFrameCrop(c,{x:0,y:0,w:.5,h:1},1000,500);
 near(result.x,.5);near(result.y,1.5);near(result.w,.5);near(result.cropSource.w,.5);
});

test('video crop drawing preserves transforms while default drawing resets them',()=>{
 let resets=0;const ctx={canvas:{getBoundingClientRect:()=>({width:320})},save(){},restore(){},setTransform(){resets++},getTransform:()=>({a:0,b:2,c:-2,d:0}),fillRect(){},strokeRect(){},setLineDash(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
 Crop.draw(ctx,960,540,{x:.1,y:.1,w:.8,h:.8},{preserveTransform:true});assert.equal(resets,0);
 Crop.draw(ctx,960,540,{x:.1,y:.1,w:.8,h:.8});assert.equal(resets,1);
});
