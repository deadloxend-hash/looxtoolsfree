/* Pure timeline math and validated project data. No media or network access. */
(function(root){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const numeric=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
const animated=['x','y','scale','angle','opacity','brightness','contrast','saturation','blur','volume'];
const ease=(t,mode)=>mode==='ease-in'?t*t:mode==='ease-out'?1-(1-t)*(1-t):mode==='ease-in-out'?t*t*(3-2*t):t;
function valueAt(keys,t,fallback){
 if(!Array.isArray(keys)||!keys.length)return fallback;
 const sorted=keys.slice().sort((a,b)=>a.t-b.t);
 if(t<=sorted[0].t)return sorted[0].v;
 for(let i=1;i<sorted.length;i++){const a=sorted[i-1],b=sorted[i];if(t<=b.t)return a.v+(b.v-a.v)*ease(clamp((t-a.t)/(b.t-a.t||1),0,1),a.ease)}
 return sorted.at(-1).v;
}
function evaluated(c,t){const out={...c};for(const key of animated)out[key]=valueAt(c.animation?.[key],t,c[key]);return out}
function clone(c){const {_starting,...data}=c;return {...data,cropSource:c.cropSource?{...c.cropSource}:undefined,keys:(c.keys||[]).map(k=>({...k})),animation:JSON.parse(JSON.stringify(c.animation||{}))}}
function splitKeys(keys,t,fallback){const v=valueAt(keys,t,fallback);return [[...(keys||[]).filter(k=>k.t<t).map(k=>({...k})),{t,v}],[{t:0,v},...(keys||[]).filter(k=>k.t>t).map(k=>({...k,t:k.t-t}))]]}
function splitClip(c,delta){
 const left=clone(c),right=clone(c);left.duration=delta;right.start=c.start+delta;right.duration=c.duration-delta;right.trimStart=c.trimStart+delta*c.rate;
 [left.keys,right.keys]=splitKeys(c.keys,delta,1);
 for(const key of animated)if(c.animation?.[key]?.length)[left.animation[key],right.animation[key]]=splitKeys(c.animation[key],delta,c[key]);
 return [left,right];
}
const strings=['name','kind','text','font','color','effect','fit','filter','transition','eq','mask','blend','animationEase','visualEffect'];
const ranges={start:[0,36000],duration:[.01,36000],trimStart:[0,36000],sourceDuration:[.01,36000],layer:[0,10000],x:[-2,3],y:[-2,3],w:[.02,4],h:[.02,4],scale:[.05,4],angle:[-3600,3600],opacity:[0,1],volume:[0,2],zoom:[1,4],panX:[-100,100],panY:[-100,100],rate:[.1,16],fade:[0,10],fontSize:[12,300],brightness:[.2,2],contrast:[.2,2],saturation:[0,3],temperature:[-50,50],blur:[0,30],audioFadeIn:[0,30],audioFadeOut:[0,30],flipX:[-1,1],flipY:[-1,1],radius:[0,.5],transitionDuration:[.05,5],effectAmount:[0,1],id:[1,10000000],assetId:[1,10000000]};
function validateProject(data){
 if(!data||data.version!==2||!Array.isArray(data.clips)||data.clips.length>1000)throw new Error('Invalid or oversized LOOX project.');
 const ids=new Set();const clips=data.clips.map(raw=>{
  if(!['video','audio','image','text'].includes(raw.kind)||!Number.isInteger(raw.id)||ids.has(raw.id))throw new Error('Invalid clip identity.');ids.add(raw.id);
  const c={};for(const key of strings)if(typeof raw[key]==='string')c[key]=raw[key].slice(0,key==='text'?8000:240);
  for(const [key,[min,max]] of Object.entries(ranges))if(raw[key]!==undefined)c[key]=clamp(numeric(raw[key],min),min,max);
  for(const key of ['noiseCut'])c[key]=!!raw[key];
  if(!Number.isFinite(c.duration)||!Number.isFinite(c.start))throw new Error('Invalid timing.');
  c.animation={};for(const key of animated){const keys=raw.animation?.[key];if(Array.isArray(keys)){if(keys.length>2000)throw new Error('Too many keyframes.');const [a,b]=ranges[key];c.animation[key]=keys.map(k=>({t:clamp(numeric(k.t),0,c.duration),v:clamp(numeric(k.v),a,b),ease:['linear','ease-in','ease-out','ease-in-out'].includes(k.ease)?k.ease:'linear'})).sort((a,b)=>a.t-b.t)}}
  c.keys=Array.isArray(raw.keys)?raw.keys.slice(0,2000).map(k=>({t:clamp(numeric(k.t),0,c.duration),v:clamp(numeric(k.v,1),0,2)})):[];
  if(raw.cropSource){const x=clamp(numeric(raw.cropSource.x),0,.999),y=clamp(numeric(raw.cropSource.y),0,.999);c.cropSource={x,y,w:clamp(numeric(raw.cropSource.w,1),.001,1-x),h:clamp(numeric(raw.cropSource.h,1),.001,1-y)}}
  return c;
 });
 return {version:2,name:String(data.name||'Untitled project').slice(0,120),aspect:['16:9','9:16','1:1','4:5'].includes(data.aspect)?data.aspect:'16:9',bg:/^#[0-9a-f]{6}$/i.test(data.bg)?data.bg:'#000000',fps:[24,25,30,50,60].includes(data.fps)?data.fps:30,clips,markers:Array.isArray(data.markers)?data.markers.slice(0,1000).map(v=>clamp(numeric(v),0,36000)):[]};
}
// Bake the visible media viewport into a crop frame without changing rendered pixels.
function visibleMediaFrame(c,sw,sh,w,h){
 const src=c.cropSource||{x:0,y:0,w:1,h:1},bw=w*c.w,bh=h*c.h,sourceW=sw*src.w,sourceH=sh*src.h;
 if(!(sourceW>0&&sourceH>0&&bw>0&&bh>0))return clone(c);
 const fit=c.fit==='contain'?Math.min(bw/sourceW,bh/sourceH):Math.max(bw/sourceW,bh/sourceH),k=fit*(c.zoom||1),dw=sourceW*k,dh=sourceH*k;
 const ox=-Math.max(0,dw-bw)*(c.panX||0)/200,oy=-Math.max(0,dh-bh)*(c.panY||0)/200;
 const dl=-dw/2+ox,dt=-dh/2+oy,left=Math.max(-bw/2,dl),top=Math.max(-bh/2,dt),right=Math.min(bw/2,dl+dw),bottom=Math.min(bh/2,dt+dh);
 const a=(c.angle||0)*Math.PI/180,dx=(left+right)/2*(c.scale||1)*(c.flipX||1),dy=(top+bottom)/2*(c.scale||1)*(c.flipY||1);
 return {...c,x:c.x+(dx*Math.cos(a)-dy*Math.sin(a))/w,y:c.y+(dx*Math.sin(a)+dy*Math.cos(a))/h,w:(right-left)/w,h:(bottom-top)/h,fit:'cover',zoom:1,panX:0,panY:0,cropSource:{x:src.x+(left-dl)/dw*src.w,y:src.y+(top-dt)/dh*src.h,w:(right-left)/dw*src.w,h:(bottom-top)/dh*src.h}};
}
function applyFrameCrop(c,r,w,h){
 const a=(c.angle||0)*Math.PI/180,dx=c.w*w*(r.x+r.w/2-.5)*(c.scale||1)*(c.flipX||1),dy=c.h*h*(r.y+r.h/2-.5)*(c.scale||1)*(c.flipY||1),src=c.cropSource||{x:0,y:0,w:1,h:1};
 return {x:c.x+(dx*Math.cos(a)-dy*Math.sin(a))/w,y:c.y+(dx*Math.sin(a)+dy*Math.cos(a))/h,w:c.w*r.w,h:c.h*r.h,cropSource:{x:src.x+src.w*r.x,y:src.y+src.h*r.y,w:src.w*r.w,h:src.h*r.h},fit:'cover',zoom:1,panX:0,panY:0};
}
function inputNumber(value,min=-Infinity,max=Infinity){if(String(value).trim()==='')return null;const n=Number(value);return Number.isFinite(n)?clamp(n,Number.isFinite(min)?min:-Infinity,Number.isFinite(max)?max:Infinity):null}
function libraryTemplate(raw={},kind='video'){
 const out={layer:kind==='audio'?2:kind==='image'?4:0,x:.5,y:.5,w:kind==='video'?1:.46,h:kind==='video'?1:.46,scale:1,angle:0,volume:kind==='image'?0:1,fit:'contain'};
 for(const key of ['layer','x','y','w','h','scale','angle','volume']){const n=inputNumber(raw[key],...ranges[key]);if(n!==null)out[key]=n}
 if(['contain','cover'].includes(raw.fit))out.fit=raw.fit;
 return out;
}
function dimensions(r,short){const [a,b]=r.split(':').map(Number);return a>=b?[Math.round(short*a/b/2)*2,Math.round(short/2)*2]:[Math.round(short/2)*2,Math.round(short*b/a/2)*2]}
// Convert screen coordinates through a layer's rotation and scale before hit testing.
function layerLocal(c,x,y,w,h){const a=(c.angle||0)*Math.PI/180,dx=x-c.x*w,dy=y-c.y*h,k=c.scale||1;return {x:(dx*Math.cos(a)+dy*Math.sin(a))/k,y:(-dx*Math.sin(a)+dy*Math.cos(a))/k}}
function layerContains(c,x,y,w,h){const p=layerLocal(c,x,y,w,h);return Math.abs(p.x)<=c.w*w/2&&Math.abs(p.y)<=c.h*h/2}
function layerCorners(c,w,h){const a=(c.angle||0)*Math.PI/180,k=c.scale||1;return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sy])=>{const x=sx*c.w*w/2*k,y=sy*c.h*h/2*k;return {x:c.x*w+x*Math.cos(a)-y*Math.sin(a),y:c.y*h+x*Math.sin(a)+y*Math.cos(a)}})}
function frameMedia(sw,sh,w,h,mode='contain'){if(mode==='cover')return {x:.5,y:.5,w:1,h:1,scale:1,angle:0,fit:'cover',zoom:1,panX:0,panY:0};const k=Math.min(w/sw,h/sh);return {x:.5,y:.5,w:sw*k/w,h:sh*k/h,scale:1,angle:0,fit:'contain',zoom:1,panX:0,panY:0}}
const api={visibleMediaFrame,applyFrameCrop,inputNumber,libraryTemplate,layerLocal,layerContains,layerCorners,frameMedia,clamp,ease,valueAt,evaluated,clone,splitKeys,splitClip,validateProject,dimensions,animated};
if(typeof module==='object')module.exports=api;else root.LOOXVideoCore=api;
})(typeof globalThis==='object'?globalThis:this);
