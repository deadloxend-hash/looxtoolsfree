/* LOOX Crop Controls — independent draggable crop frame, corner/edge handles, aspect lock */
(function(global){
 'use strict';
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 const copy=r=>({x:r.x,y:r.y,w:r.w,h:r.h});
 const handles=r=>({
  nw:[r.x,r.y],n:[r.x+r.w/2,r.y],ne:[r.x+r.w,r.y],
  e:[r.x+r.w,r.y+r.h/2],se:[r.x+r.w,r.y+r.h],
  s:[r.x+r.w/2,r.y+r.h],sw:[r.x,r.y+r.h],w:[r.x,r.y+r.h/2]
 });
 function hit(r,x,y,pixelW,pixelH,{radius=12}={}){
  const tolX=radius/Math.max(1,pixelW),tolY=radius/Math.max(1,pixelH);
  // Keep an interior move target even when large touch targets overlap on a small frame.
  if(x>r.x+r.w*.25&&x<r.x+r.w*.75&&y>r.y+r.h*.25&&y<r.y+r.h*.75)return 'move';
  const candidates=handles(r);let best=null,dist=Infinity;
  for(const [name,[hx,hy]] of Object.entries(candidates)){
   const d=Math.hypot((x-hx)/tolX,(y-hy)/tolY);
   if(d<=1.15&&d<dist){dist=d;best=name}
  }
  if(best)return best;
  // Edges remain draggable between the visible handles.
  if(x>=r.x&&x<=r.x+r.w){if(Math.abs(y-r.y)<tolY*.7)return 'n';if(Math.abs(y-r.y-r.h)<tolY*.7)return 's'}
  if(y>=r.y&&y<=r.y+r.h){if(Math.abs(x-r.x)<tolX*.7)return 'w';if(Math.abs(x-r.x-r.w)<tolX*.7)return 'e'}
  if(x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return 'move';
  return null
 }
 function drag(original,mode,from,to,pixelW,pixelH,ratio,{minPixels=8}={}){
  const r=copy(original),dx=to.x-from.x,dy=to.y-from.y,minW=Math.min(1,Math.max(.008,minPixels/Math.max(pixelW,1))),minH=Math.min(1,Math.max(.008,minPixels/Math.max(pixelH,1)));
  if(mode==='move')return {x:clamp(r.x+dx,0,1-r.w),y:clamp(r.y+dy,0,1-r.h),w:r.w,h:r.h};
  const west=mode.includes('w'),east=mode.includes('e'),north=mode.includes('n'),south=mode.includes('s');
  let left=r.x,top=r.y,right=r.x+r.w,bottom=r.y+r.h;
  if(west)left=clamp(left+dx,0,right-Math.min(minW,right));
  if(east)right=clamp(right+dx,left+Math.min(minW,1-left),1);
  if(north)top=clamp(top+dy,0,bottom-Math.min(minH,bottom));
  if(south)bottom=clamp(bottom+dy,top+Math.min(minH,1-top),1);
  if(!(ratio>0&&Number.isFinite(ratio)))return {x:left,y:top,w:right-left,h:bottom-top};
  const k=ratio*Math.max(pixelH,.0001)/Math.max(pixelW,.0001),cx=r.x+r.w/2,cy=r.y+r.h/2;
  const ax=west?r.x+r.w:east?r.x:cx,ay=north?r.y+r.h:south?r.y:cy;
  const maxW=west?ax:east?1-ax:2*Math.min(cx,1-cx),maxH=north?ay:south?1-ay:2*Math.min(cy,1-cy);
  const horizontal=east||west,vertical=north||south;
  const widthDriven=horizontal&&(!vertical||Math.abs(dx*pixelW)>=Math.abs(dy*pixelH));
  const upper=Math.max(0,Math.min(maxW,maxH*k)),lower=Math.min(upper,Math.max(minW,minH*k));
  const width=clamp(widthDriven?right-left:(bottom-top)*k,lower,upper),height=width/k;
  return {x:west?ax-width:east?ax:cx-width/2,y:north?ay-height:south?ay:cy-height/2,w:width,h:height};
 }
 function draw(ctx,canvasW,canvasH,r,{bounds={x:0,y:0,w:1,h:1},mask=true,preserveTransform=false}={}){
  const x=r.x*canvasW,y=r.y*canvasH,w=r.w*canvasW,h=r.h*canvasH;
  const bx=bounds.x*canvasW,by=bounds.y*canvasH,bw=bounds.w*canvasW,bh=bounds.h*canvasH;
  ctx.save();if(!preserveTransform)ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.filter='none';ctx.shadowBlur=0;
  if(mask){
   ctx.fillStyle='rgba(5,8,21,.58)';
   ctx.fillRect(bx,by,bw,Math.max(0,y-by));
   ctx.fillRect(bx,y,Math.max(0,x-bx),h);
   ctx.fillRect(x+w,y,Math.max(0,bx+bw-x-w),h);
   ctx.fillRect(bx,y+h,bw,Math.max(0,by+bh-y-h))
  }
  const matrix=ctx.getTransform?.(),transformScale=preserveTransform&&matrix?Math.hypot(matrix.a,matrix.b):1,displayW=ctx.canvas.getBoundingClientRect?.().width||canvasW,viewScale=Math.max(.0001,displayW/canvasW*transformScale);
  const thick=preserveTransform?1.5/viewScale:Math.max(2,Math.min(canvasW,canvasH)/350);
  ctx.strokeStyle='#f8f4ff';ctx.lineWidth=thick;ctx.setLineDash([]);ctx.strokeRect(x,y,w,h);
  ctx.strokeStyle='rgba(255,255,255,.32)';ctx.lineWidth=Math.max(1,thick*.5);
  for(let i=1;i<=2;i++){ctx.beginPath();ctx.moveTo(x+w*i/3,y);ctx.lineTo(x+w*i/3,y+h);ctx.moveTo(x,y+h*i/3);ctx.lineTo(x+w,y+h*i/3);ctx.stroke()}
  ctx.fillStyle='#fff';ctx.strokeStyle='#8553f0';ctx.lineWidth=Math.max(1,thick*.7);
  const size=preserveTransform?12/viewScale:Math.max(10,14*canvasW/Math.max(1,displayW)),p=handles(r);
  for(const [u,v] of Object.values(p)){
   const xx=u*canvasW,yy=v*canvasH;
   ctx.fillRect(xx-size/2,yy-size/2,size,size);
   ctx.strokeRect(xx-size/2,yy-size/2,size,size)
  }
  ctx.restore()
 }
 function syncInsets(root,r,width,height){
  const right=root.querySelector('[data-crop-inset=right]'),bottom=root.querySelector('[data-crop-inset=bottom]');
  if(right&&document.activeElement!==right)right.value=Math.round(Math.max(0,1-r.x-r.w)*width);
  if(bottom&&document.activeElement!==bottom)bottom.value=Math.round(Math.max(0,1-r.y-r.h)*height);
 }
 function attachInsets(root,width,height,get,set){
  const group=document.createElement('div');group.className='studio-field-grid';
  for(const [edge,label,size]of [['right','Right inset (px)',width],['bottom','Bottom inset (px)',height]]){
   const field=document.createElement('label');field.className='studio-field';
   const title=document.createElement('span');title.textContent=label;
   const input=document.createElement('input');input.type='number';input.min='0';input.max=String(size-1);input.step='1';input.dataset.cropInset=edge;
   input.onchange=()=>{if(input.value.trim()===''||!Number.isFinite(Number(input.value)))return;const r=copy(get()),inset=clamp(Number(input.value),0,(1-(edge==='right'?r.w:r.h))*size);
    if(edge==='right')r.x=clamp(1-r.w-inset/width,0,1-r.w);else r.y=clamp(1-r.h-inset/height,0,1-r.h);
    set(r);syncInsets(root,r,width,height)};
   field.append(title,input);group.append(field)
  }
  root.querySelector('.studio-field-grid')?.after(group);syncInsets(root,get(),width,height)
 }
 global.LOOXCrop={hit,drag,draw,copy,attachInsets,syncInsets};
})(window);

