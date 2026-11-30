import {chromium} from 'playwright';
import assert from 'node:assert/strict';
let browser;try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']})}catch{browser=await chromium.launch({headless:true,args:['--no-sandbox']})}
const base=process.env.LOOX_AUDIT_URL||'http://127.0.0.1:8773/';
const idle=page=>page.waitForTimeout(180);
try{
 for(const width of [320,390,1440]){
  const context=await browser.newContext({viewport:{width,height:850},hasTouch:true}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  // Keep this test isolated from authentication and external network dependencies.
  await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
  await page.goto(base+'photo-editor.html');await page.locator('#panView svg').waitFor({state:'attached'});
  const upload=async(w=1200,h=1800,mime="image/jpeg")=>{
   await page.evaluate(async({w,h,mime})=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#e3455b';x.fillRect(0,0,w,h);x.fillStyle='#1ea787';x.fillRect(w/2,0,w/2,h);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg'));const dt=new DataTransfer();dt.items.add(new File([blob],'touch-fixture.jpg',{type:mime}));const input=document.querySelector('#fileInput');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))},{w,h,mime});
   await page.waitForFunction(({w,h})=>document.querySelector('#dimensions').textContent===`${w} × ${h}`,{w,h});await idle(page);
  };
  const pixels=()=>page.locator('#canvas').evaluate(c=>{const x=c.getContext('2d'),d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)n++;return n/(c.width*c.height)});
  const selected=()=>page.locator('#photoSelectionBox').boundingBox();
  const canvas=()=>page.locator('#canvas').boundingBox();
  const point=(r,x=.5,y=.5)=>({x:r.x+r.width*x,y:r.y+r.height*y});
  const cdp=await context.newCDPSession(page);
  const touch=async(type,points)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map((p,i)=>({id:p.id??i+1,x:p.x,y:p.y,radiusX:2,radiusY:2}))});await idle(page)};
  await upload();assert.ok(await pixels()>.99,'Portrait import must fill its canvas');
  let r=await canvas();assert.ok(r.width>30&&r.height>30&&r.x>=0&&r.x+r.width<=width+1,'Import must fit mobile stage');
  let a=point(r,.45,.45),b=point(r,.45,.55);
  await touch('touchStart',[a]);await touch('touchMove',[b]);
  assert.equal(await page.locator('.photo-gesture-preview').isVisible(),true,'Move shows live pixels');
  await touch('touchMove',[a]);const back=await selected();assert.ok(Math.abs(back.y-r.y)<2,'Move back to the starting point updates preview');await touch('touchMove',[b]);
  await touch('touchEnd',[]);assert.ok(await pixels()>.75,'Moved image stays visible');
  // Previously clipped source pixels must appear during the next drag, before release.
  a=point(r,.45,.55);b=point(r,.45,.45);await touch('touchStart',[a]);await touch('touchMove',[b]);
  const coverage=await page.locator('.photo-gesture-preview').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)n++;return n/(c.width*c.height)});
  assert.ok(coverage>.99,'Returning moved photo restores clipped pixels in live preview');await touch('touchEnd',[]);
  await page.locator('#undo').click();await idle(page);await page.locator('#undo').click();await idle(page);assert.ok(await pixels()>.99,'Undo restores original photo');
  r=await canvas();await page.mouse.click(...Object.values(point(r)));
  // Native handle capture, including live image preview before release.
  const handle=page.locator('[data-photo-handle="se"]'),h=await handle.boundingBox();assert.ok(h,'Photo resize handle must be visible');
  await page.mouse.move(h.x+h.width/2,h.y+h.height/2);await page.mouse.down();await page.mouse.move(h.x+h.width/2-r.width*.2,h.y+h.height/2-r.height*.2,{steps:8});await idle(page);
  assert.equal(await page.locator('.photo-gesture-preview').isVisible(),true,'Handle resize updates photo before release');
  let selection=await selected();assert.ok(Math.abs(selection.width/selection.height-r.width/r.height)<.025,'Corner resize preserves ratio');
  await page.mouse.up();await idle(page);assert.ok(await pixels()>.4,'Resized photo is painted');
  await page.locator('#undo').click();await idle(page);
  r=await canvas();a=point(r,.35,.4);b=point(r,.65,.6);
  await touch('touchStart',[a]);await touch('touchStart',[a,b]);
  const smallA=point(r,.43,.46),smallB=point(r,.57,.54);await touch('touchMove',[smallA,smallB]);
  const before=await selected();
  await touch('touchStart',[smallA,smallB,{...point(r,.5,.7),id:3}]);
  const after=await selected();assert.ok(Math.abs(before.width-after.width)<2,`Third touch does not reset pinch: ${JSON.stringify({before,after})}`);
  await touch('touchCancel',[]);assert.ok(await pixels()>.99,'Cancelled pinch rolls back');
  // Loss of native capture must restore rendering, including after a new import.
  r=await canvas();a=point(r);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(a.x+10,a.y+10);
  await page.locator('#canvas').evaluate(c=>{for(let id=1;id<10;id++)if(c.hasPointerCapture(id))c.releasePointerCapture(id)});await page.mouse.up();await idle(page);
  assert.equal(await page.locator('#canvas').evaluate(c=>c.style.opacity),'','Capture loss restores main canvas');
  // Replace document while a gesture is still active: no blocked blank render.
  r=await canvas();a=point(r);await touch('touchStart',[a]);await touch('touchMove',[{x:a.x+8,y:a.y+8}]);await upload(1600,900);await touch('touchEnd',[]);
  assert.ok(await pixels()>.99,'Replacement import renders despite interrupted old touch');
  assert.equal(await page.locator('.photo-gesture-preview').isVisible(),false);
  r=await canvas();a=point(r);await touch('touchStart',[a]);await touch('touchMove',[{x:a.x+10,y:a.y+10}]);
  await page.setViewportSize({width,height:740});await idle(page);await touch('touchMove',[{x:a.x+11,y:a.y+11}]);await touch('touchEnd',[]);
  assert.ok(await pixels()>.99,'Layout changes cancel movement instead of jumping');
  // Text handles use native pointer capture too. Cancellation must not survive import.
  await page.locator(`${width<768?'.mobile-bar':'.rail'} [data-tab="text"]`).click();
  await page.getByRole('button',{name:'＋ Add heading',exact:true}).click();
  await page.locator('.photo-inline-text-editor').fill('Test');await page.locator('.photo-inline-text-editor').press('Escape');
  await page.locator('#finishTool').click();await idle(page);
  const textHandle=page.locator('[data-text-handle="se"]');let th=await textHandle.boundingBox();assert.ok(th,'Text resize handle visible');
  const startResize=async()=>{th=await textHandle.boundingBox();await page.mouse.move(th.x+th.width/2,th.y+th.height/2);await page.mouse.down();await page.mouse.move(th.x+th.width/2+12,th.y+th.height/2+10,{steps:4});await idle(page)};
  await startResize();assert.equal(await page.locator('.photo-gesture-preview').isVisible(),true,'Text resizes live');
  await page.locator('.text-layer-selection').evaluate(el=>{for(let id=1;id<100;id++)if(el.hasPointerCapture(id))el.releasePointerCapture(id)});await page.mouse.up();await idle(page);
  assert.equal(await page.locator('.photo-gesture-preview').isVisible(),false,'Lost text capture cancels live preview');
  await startResize();await upload(900,1200,'');await page.mouse.move(100,200);await page.mouse.up();await idle(page);
  assert.ok(await pixels()>.99,'Empty MIME image imports during text resize without stale gesture errors');
  assert.equal(await page.locator('.text-layer-selection').isVisible(),false,'Old text selection cleared on import');
  if(width===390){await upload(4032,3024);assert.ok(await pixels()>.99,'12-megapixel camera photo imports at full resolution')}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No page horizontal overflow');
  assert.deepEqual(errors,[]);console.log(`PASS native photo import/move/resize/pinch/capture/layout at ${width}px`);await context.close();
 }
 // Existing editing/export/crop suite also checks pixel output, transparency and undo.
 const page=await browser.newPage();await page.goto(base+'tests/photo-studio-browser.html');await page.locator('#run').click();
 await page.waitForFunction(()=>!document.querySelector('#run').disabled,null,{timeout:180000});
 const failures=await page.locator('tr:has(.fail)').allTextContents();assert.deepEqual(failures,[]);console.log(await page.locator('#summary').textContent());
}finally{await browser.close()}
