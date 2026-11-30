(()=>{'use strict';
const $=id=>document.getElementById(id), canvas=$('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),panel=$('panelContent');
const core=window.LOOXPhotoCore;
const keys=['brightness','contrast','exposure','highlights','shadows','saturation','vibrance','temperature','tint','fade','gamma','vignette','grain','sharpen'];
const definitions={brightness:['Brightness',-100,100,0],contrast:['Contrast',-100,100,0],saturation:['Saturation',-100,100,0],vibrance:['Vibrance',-100,100,0],highlights:['Highlights',-100,100,0],shadows:['Shadows',-100,100,0],exposure:['Exposure',-3,3,0],temperature:['Temperature',-100,100,0],tint:['Tint',-100,100,0],fade:['Fade',0,100,0],gamma:['Gamma',-100,100,0],vignette:['Vignette',0,100,0],grain:['Grain',0,100,0],sharpen:['Sharpen',0,100,0]};
let overlays=[],selectedOverlay=-1,overlayDrag=null,cropRatio='free',frame={style:'none',color:'#ffffff',width:20},drawColor='#ff52ad',drawSize=16,resizeMode='fit',resizeBackground='#ffffff',canvasBackground=null;let cropTarget='canvas',cropIndex=-1,photoBounds=null,selectedPhoto=null,photoResizeDrag=null;let photoTransformSource=null,photoTransformMask=null,photoTransformSourceRect=null;let resizeAnchor=null,resizePlacement=null,resizeLast=null;let source=null,base=null,mask=null,filename='photo',tab='tools',brushSize=44,intensity=85,brushActive=false,zoom=1,fitScale=1,crop=null,drag=null,history=[],future=[],busy=false,renderToken=0;
let photoMoveEnabled=true;
let filterAmount=1,drawOpacity=1,dirty=false,documentVersion=0,maskRevision=0,baseCache=null,loadingToken=0;
const adjustments=()=>Object.fromEntries(keys.map(k=>[k,definitions[k][3]]));let values=adjustments(),preset='original';
let statusTimer=0;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));const setStatus=s=>{$('status').textContent=s;const notice=$('mobileStatus');notice.textContent=s;notice.hidden=false;clearTimeout(statusTimer);statusTimer=setTimeout(()=>notice.hidden=true,2600)};
const makeCanvas=(w,h)=>{let c=document.createElement('canvas');c.width=w;c.height=h;return c};
const clone=c=>{let x=makeCanvas(c.width,c.height);x.getContext('2d').drawImage(c,0,0);return x};
const MAX_LAYERS=10;
const layerKind=o=>o.type==='image'?'photo':o.type==='text'?(o.textKind||'text'):o.type==='stroke'?'drawing':o.type;
const layerCount=k=>overlays.filter(o=>layerKind(o)===k).length;
const hasRoom=k=>layerCount(k)<MAX_LAYERS;
function requireRoom(k){if(hasRoom(k))return true;setStatus('Limit reached: 10 '+k+' overlays maximum. Remove one to add more.');return false}
const countInfo=k=>k+' '+layerCount(k)+'/10';
function cropBounds(){
 if(!base)return null;
 if(cropTarget==='photo'&&photoBounds)return core.intersectCropBounds(photoBounds,base.width,base.height);
 if(cropTarget==='overlay'){const o=overlays[cropIndex];if(o?.image)return core.intersectCropBounds(visualLayerBounds(o),base.width,base.height)}
 return {x:0,y:0,w:base.width,h:base.height};
}

function visualLayerBounds(o){
 const r=layerRect(o),a=(o.rotation||0)*Math.PI/180,w=Math.abs(r.w*Math.cos(a))+Math.abs(r.h*Math.sin(a)),h=Math.abs(r.w*Math.sin(a))+Math.abs(r.h*Math.cos(a));
 return {x:r.x+r.w/2-w/2,y:r.y+r.h/2-h/2,w,h};
}
function cropPhoto(o,r,shiftX=0,shiftY=0){
 if(o.rotation||o.flipX||o.flipY){
  const bounds=visualLayerBounds(o),x=Math.max(bounds.x,r.x),y=Math.max(bounds.y,r.y),right=Math.min(bounds.x+bounds.w,r.x+r.w),bottom=Math.min(bounds.y+bounds.h,r.y+r.h);
  if(right<=x||bottom<=y)return null;
  const scale=Math.min((o.image.naturalWidth||o.image.width)/o.w,(o.image.naturalHeight||o.image.height)/o.h,8000/(right-x),8000/(bottom-y),Math.sqrt(24000000/((right-x)*(bottom-y))));
  const width=Math.max(1,Math.round((right-x)*scale)),height=Math.max(1,Math.round((bottom-y)*scale));
  const raster=image=>{const c=makeCanvas(width,height),cx=c.getContext('2d');cx.scale(width/(right-x),height/(bottom-y));cx.translate(-x,-y);cx.translate(o.x+o.w/2,o.y+o.h/2);cx.rotate((o.rotation||0)*Math.PI/180);cx.scale(o.flipX?-1:1,o.flipY?-1:1);if(image)cx.drawImage(image,-o.w/2,-o.h/2,o.w,o.h);return c};
  return {...o,image:raster(o.image),blurMask:raster(o.blurMask),rotation:0,flipX:false,flipY:false,cache:null,x:x-shiftX,y:y-shiftY,w:right-x,h:bottom-y};
 }

 const x=Math.max(o.x,r.x),y=Math.max(o.y,r.y),right=Math.min(o.x+o.w,r.x+r.w),bottom=Math.min(o.y+o.h,r.y+r.h);
 if(right<=x||bottom<=y)return null;
 const iw=o.image.naturalWidth||o.image.width,ih=o.image.naturalHeight||o.image.height;
 const sx=(x-o.x)/o.w,sy=(y-o.y)/o.h,sw=(right-x)/o.w,sh=(bottom-y)/o.h;
 const w=Math.max(1,Math.round(sw*iw)),h=Math.max(1,Math.round(sh*ih));
 const image=makeCanvas(w,h);image.getContext('2d').drawImage(o.image,sx*iw,sy*ih,sw*iw,sh*ih,0,0,w,h);
 const blurMask=makeCanvas(w,h);if(o.blurMask){const mw=o.blurMask.width,mh=o.blurMask.height;blurMask.getContext('2d').drawImage(o.blurMask,sx*mw,sy*mh,sw*mw,sh*mh,0,0,w,h)}
 return {...o,image,blurMask,cache:null,x:x-shiftX,y:y-shiftY,w:right-x,h:bottom-y}
}
function cloneOverlay(o){return {...o,values:o.values?{...o.values}:undefined,blurMask:o.blurMask?clone(o.blurMask):undefined,points:o.points?.map(p=>({...p})),cache:null}}
function snapshot(){return {canvasBackground:canvasBackground?{...canvasBackground}:null,resizeBackground,base,mask:clone(mask),filterAmount,values:{...values},preset,frame:{...frame},overlays:overlays.map(cloneOverlay),selectedOverlay,resizeAnchor,resizePlacement:resizePlacement?{...resizePlacement}:null,resizeLast,photoBounds:photoBounds?{...photoBounds}:null,photoTransformSource,photoTransformMask,photoTransformSourceRect:photoTransformSourceRect?{...photoTransformSourceRect}:null}}
function saveHistory(){
 if(!base)return;
 history.push(snapshot());future=[];
 // Base/photo pixels are immutable and shared; only editable masks are copied.
 // Bound retained state by unique backing canvases rather than entry count alone.
 while(history.length>1&&(history.length>30||historyBytes()>128*1024*1024))history.shift();
 markDirty();updateHistory();
}
function historyBytes(){const seen=new Set();let bytes=0;const count=c=>{if(c&&typeof c.getContext==='function'&&!seen.has(c)){seen.add(c);bytes+=c.width*c.height*4}};for(const state of [...history,...future]){count(state.base);count(state.mask);count(state.photoTransformSource);count(state.photoTransformMask);count(state.resizeAnchor?.base);count(state.resizeAnchor?.mask);for(const o of state.overlays){count(o.image);count(o.blurMask)}}return bytes}
function markDirty(){dirty=true;documentVersion++;scheduleAutosave()}

function restore(s){cancelPhotoInteraction();finishCropDrag(null,true);canvasBackground=s.canvasBackground?{...s.canvasBackground}:null;resizeBackground=s.resizeBackground||canvasBackground?.color||'#ffffff';base=s.base;mask=clone(s.mask);filterAmount=s.filterAmount??1;values={...s.values};preset=s.preset;frame={...(s.frame||{style:'none',color:'#ffffff',width:20})};overlays=(s.overlays||[]).map(cloneOverlay);selectedOverlay=Math.min(s.selectedOverlay??-1,overlays.length-1);selectedTextIndex=-1;resizeAnchor=s.resizeAnchor||null;resizePlacement=s.resizePlacement?{...s.resizePlacement}:null;resizeLast=s.resizeLast||null;photoBounds=s.photoBounds?{...s.photoBounds}:null;photoTransformSource=s.photoTransformSource||null;photoTransformMask=s.photoTransformMask||null;photoTransformSourceRect=s.photoTransformSourceRect?{...s.photoTransformSourceRect}:null;selectedPhoto=null;photoResizeDrag=null;crop=null;cropTarget='canvas';cropIndex=-1;markDirty();syncCanvas();render();showPanel();updateHistory()}
function updateHistory(){$('undo').disabled=!history.length;$('redo').disabled=!future.length}
function undo(){if(filterSession)finishFilters(false);if(!history.length||!base)return;closeInlineTextEditor();future.push(snapshot());restore(history.pop())}
function redo(){if(filterSession)finishFilters(false);if(!future.length||!base)return;closeInlineTextEditor();history.push(snapshot());restore(future.pop())}
const presets={original:{},cinematic:{contrast:20,saturation:-12,highlights:-22,shadows:8,temperature:-12},bw:{saturation:-100,contrast:16,shadows:9},hdr:{contrast:23,saturation:18,highlights:-32,shadows:38},vintage:{saturation:-27,contrast:-10,temperature:35,highlights:-15},grayscale:{saturation:-100},sepia:{saturation:-28,temperature:48,contrast:-5},vignette:{contrast:8,shadows:-8},glow:{brightness:15,contrast:-15,saturation:14,highlights:20},warm:{temperature:35,vibrance:20},cool:{temperature:-35,contrast:8},vibrant:{saturation:25,vibrance:35,contrast:12},matte:{fade:30,contrast:-15,shadows:18},moody:{exposure:-.35,contrast:28,saturation:-15,shadows:-25},sunset:{temperature:42,tint:20,highlights:12},pastel:{fade:24,brightness:10,saturation:-20},film:{fade:15,temperature:15,contrast:10},noir:{saturation:-100,contrast:45,shadows:-20},frost:{temperature:-28,highlights:22,saturation:-10},amber:{temperature:45,contrast:12},rose:{tint:35,fade:8},teal:{temperature:-22,tint:-25,contrast:14},portrait:{shadows:15,highlights:-18,vibrance:12},landscape:{contrast:15,vibrance:30,highlights:-15},soft:{contrast:-22,fade:15,highlights:10},dramatic:{contrast:38,exposure:-.15,shadows:-25},dark:{exposure:-.7,contrast:25,shadows:-30},noise:{contrast:8},blur:{},filmgrain:{fade:12,temperature:10,contrast:12}};

Object.assign(presets,{
 clean:{brightness:4,contrast:3,saturation:3},fresh:{brightness:8,highlights:-9,shadows:12,vibrance:12},
 bright:{brightness:17,exposure:.1,shadows:15},naturalGlow:{brightness:7,highlights:12,saturation:6,fade:5},
 softPortrait:{contrast:-12,shadows:20,saturation:-6},clear:{contrast:12,vibrance:8,highlights:-8},
 arctic:{temperature:-52,saturation:-12,contrast:14},bluehour:{temperature:-40,tint:15,exposure:-.2,shadows:16},
 glacier:{temperature:-61,highlights:22,contrast:5},ocean:{temperature:-29,tint:-18,saturation:15},
 steel:{saturation:-25,temperature:-30,contrast:25},icy:{temperature:-42,brightness:12,vibrance:12},
 latte:{temperature:33,fade:13,saturation:-8},honey:{temperature:42,shadows:20,brightness:6},
 bali:{temperature:28,saturation:22,shadows:12},copper:{temperature:56,contrast:13,saturation:-10},
 goldenHour:{temperature:35,highlights:15,contrast:-7},warmGlow:{temperature:26,fade:15,brightness:9},
 vividPop:{vibrance:40,saturation:16,contrast:17},neon:{saturation:45,contrast:23,tint:12},
 punch:{contrast:35,vibrance:20,shadows:-10},colorBurst:{saturation:38,vibrance:30,brightness:5},
 tropical:{saturation:29,temperature:14,vibrance:25},popArt:{contrast:45,saturation:49},
 blurSoft:{contrast:-2},blurStrong:{contrast:-4},blurDream:{fade:15,brightness:12},
 blurGlow:{brightness:15,contrast:-13,highlights:14},blurDeep:{},
 noiseSoft:{contrast:3},noiseHeavy:{contrast:11},noiseMono:{saturation:-100,contrast:10},
 noiseColor:{saturation:22},noiseMuted:{fade:15,saturation:-14},
 grainSoft:{fade:7},grainHeavy:{fade:13,contrast:12},grainVintage:{temperature:24,fade:24},
 grainMono:{saturation:-100,contrast:13},grainAmber:{temperature:34,contrast:8},
 faded:{fade:32,saturation:-18,contrast:-15},retro:{temperature:26,saturation:-24,fade:22},
 silver:{saturation:-100,contrast:15,highlights:10},charcoal:{saturation:-100,contrast:38,shadows:-28},
 monoSoft:{saturation:-100,fade:14,contrast:-12},monoHigh:{saturation:-100,contrast:48}
});
const FILTER_GROUPS={
 Natural:['original','clean','portrait','fresh','soft','bright','naturalGlow','softPortrait','clear','landscape'],
 Cool:['original','cool','frost','arctic','bluehour','glacier','teal','ocean','steel','icy'],
 Warm:['original','warm','sunset','amber','latte','honey','bali','rose','copper','goldenHour','warmGlow'],
 Vivid:['original','vibrant','hdr','cinematic','vividPop','neon','punch','colorBurst','tropical','popArt'],
 Blur:['original','blurSoft','blur','blurStrong','blurDream','blurGlow','blurDeep'],
 Noise:['original','noiseSoft','noise','noiseHeavy','noiseMono','noiseColor','noiseMuted'],
 Grain:['original','grainSoft','filmgrain','grainHeavy','grainVintage','grainMono','grainAmber'],
 Vintage:['original','vintage','film','sepia','matte','moody','pastel','faded','retro','vignette'],
 'B&W':['original','bw','grayscale','noir','silver','charcoal','monoSoft','monoHigh']
};
const FILTER_LABELS={bw:'B&W',hdr:'HDR',filmgrain:'Film Grain',blurSoft:'Soft Focus',blurStrong:'Heavy Blur',
 blurDream:'Dreamy',blurGlow:'Soft Glow',blurDeep:'Deep Blur',
 noiseSoft:'Fine Noise',noiseHeavy:'Heavy Noise',noiseMono:'Mono Noise',noiseColor:'Color Noise',noiseMuted:'Faded Noise',
 grainSoft:'Fine Grain',grainHeavy:'Heavy Grain',grainVintage:'Old Film',grainMono:'Mono Grain',grainAmber:'Warm Grain',
 naturalGlow:'Natural Glow',softPortrait:'Soft Portrait',bluehour:'Blue Hour',vividPop:'Color Pop',
 popArt:'Pop Art',colorBurst:'Color Burst',goldenHour:'Golden Hour',warmGlow:'Warm Glow',
 monoSoft:'Soft Mono',monoHigh:'High Contrast'};

function effective(){let v={...values};for(const [k,n]of Object.entries(presets[preset]||{}))v[k]+=n*filterAmount;return v}
function tone(input,output,v){const mul=Math.pow(2,v.exposure/1.7),c=(259*(v.contrast+255))/(255*(259-v.contrast));for(let i=0;i<input.length;i+=4){let a=input[i+3];if(!a){output[i]=output[i+1]=output[i+2]=0;output[i+3]=0;continue}let r=input[i]*mul,g=input[i+1]*mul,b=input[i+2]*mul;const lum=clamp((.2126*r+.7152*g+.0722*b)/255,0,1);let shadow=(1-lum)**2,highlight=lum**2;let lift=v.shadows*1.15*shadow+v.highlights*1.15*highlight; r+=lift;g+=lift;b+=lift;const bright=v.brightness*1.65;r+=bright;g+=bright;b+=bright;const t=v.temperature;r+=t*.48;g+=t*.04;b-=t*.48;const tint=v.tint||0;r+=tint*.22;g-=tint*.36;b+=tint*.22;r=c*(r-128)+128;g=c*(g-128)+128;b=c*(b-128)+128;const l=.2126*r+.7152*g+.0722*b,s=1+v.saturation/100+(v.vibrance||0)/200*(1-Math.min(1,(Math.max(r,g,b)-Math.min(r,g,b))/255));const fade=(v.fade||0)/100,gamma=Math.pow(2,-(v.gamma||0)/100);output[i]=clamp(Math.pow(clamp((l+(r-l)*s)*(1-fade)+128*fade,0,255)/255,gamma)*255,0,255);output[i+1]=clamp(Math.pow(clamp((l+(g-l)*s)*(1-fade)+128*fade,0,255)/255,gamma)*255,0,255);output[i+2]=clamp(Math.pow(clamp((l+(b-l)*s)*(1-fade)+128*fade,0,255)/255,gamma)*255,0,255);output[i+3]=a}}
function applySpecialFull(c,name){
 const blur={blurSoft:.004,blur:.014,blurStrong:.027,blurDream:.011,blurGlow:.020,blurDeep:.042};
 const noise={noiseSoft:11,noise:24,noiseHeavy:43,noiseMono:26,noiseColor:34,noiseMuted:17};
 const grain={grainSoft:8,filmgrain:13,grainHeavy:32,grainVintage:17,grainMono:20,grainAmber:17};
 const isBlur=Object.prototype.hasOwnProperty.call(blur,name);
 const isNoise=Object.prototype.hasOwnProperty.call(noise,name);
 const isGrain=Object.prototype.hasOwnProperty.call(grain,name);
 if(!isBlur&&!isNoise&&!isGrain&&name!=='sepia'&&name!=='vignette')return;
 const cx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
 if(isBlur){
  const temp=clone(c),radius=Math.max(1,Math.round(Math.min(w,h)*blur[name]));
  cx.clearRect(0,0,w,h);cx.filter='blur('+radius+'px)';cx.drawImage(temp,0,0);cx.filter='none';return;
 }
 const pic=cx.getImageData(0,0,w,h),d=pic.data;
 let seed=1515870810;
 const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967295-.5};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;if(!d[i+3])continue;
  if(name==='sepia'){
   const r=d[i],g=d[i+1],b=d[i+2];
   d[i]=clamp(r*.393+g*.769+b*.189,0,255);
   d[i+1]=clamp(r*.349+g*.686+b*.168,0,255);
   d[i+2]=clamp(r*.272+g*.534+b*.131,0,255);
  }else if(name==='vignette'){
   const dx=(x/w-.5)*2,dy=(y/h-.5)*2,f=1-.55*Math.pow(Math.min(1,Math.hypot(dx,dy)/1.3),1.7);
   d[i]*=f;d[i+1]*=f;d[i+2]*=f;
  }else{
   const strength=isNoise?noise[name]:grain[name],n=random()*strength;
   const mono=isGrain||name==='noiseMono'||name==='noiseMuted';
   d[i]=clamp(d[i]+n,0,255);
   d[i+1]=clamp(d[i+1]+(mono?n:random()*strength),0,255);
   d[i+2]=clamp(d[i+2]+(mono?n:random()*strength),0,255);
  }
 }
 cx.putImageData(pic,0,0);
}
function applySpecial(c,name,amount=1){
 if(!amount||name==='original')return;
 if(amount>=1){applySpecialFull(c,name);return}
 const original=clone(c);applySpecialFull(c,name);
 const mixed=clone(c),cx=c.getContext('2d');cx.clearRect(0,0,c.width,c.height);cx.drawImage(original,0,0);
 cx.globalAlpha=amount;cx.drawImage(mixed,0,0);cx.globalAlpha=1;
}
function applyDetail(c,v){
 if(!v.vignette&&!v.grain&&!v.sharpen)return;
 const cx=c.getContext('2d',{willReadFrequently:true}),pic=cx.getImageData(0,0,c.width,c.height),d=pic.data,w=c.width,h=c.height;
 const original=v.sharpen?new Uint8ClampedArray(d):null;let seed=234567;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;if(!d[i+3])continue;
  const vignette=1-(v.vignette||0)/100*.85*Math.min(1,Math.hypot((x/w-.5)*1.5,(y/h-.5)*1.5))**1.6;
  seed=(Math.imul(seed,1664525)+1013904223)|0;
  const noise=((seed>>>0)/4294967295-.5)*(v.grain||0)*.6;
  for(let j=0;j<3;j++){
   let color=d[i+j];
   if(original&&x>0&&x<w-1&&y>0&&y<h-1){
    const average=(original[i-4+j]+original[i+4+j]+original[i-w*4+j]+original[i+w*4+j])/4;
    color+=(color-average)*v.sharpen/65;
   }
   d[i+j]=clamp(color*vignette+noise,0,255);
  }
 }
 cx.putImageData(pic,0,0);
}
function selectedImage(){const o=overlays[selectedOverlay];return o?.type==='image'?o:null}
function editTarget(){const o=selectedImage();return o&&!o.locked?o:null}
function processImageLayer(o){
 if(o.cache)return o.cache;
 const img=o.image,c=makeCanvas(img.naturalWidth||img.width,img.naturalHeight||img.height),cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0);
 const v={...adjustments(),...(o.values||{})};for(const [k,n]of Object.entries(presets[o.preset||'original']||{}))v[k]+=n*(o.filterAmount??1);
 if(Object.values(v).some(Boolean)){const src=cx.getImageData(0,0,c.width,c.height),out=cx.createImageData(c.width,c.height);tone(src.data,out.data,v);cx.putImageData(out,0,0)}
 if(o.blurMask){const alpha=o.blurMask.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data;let any=false;for(let i=3;i<alpha.length;i+=4)if(alpha[i]){any=true;break}
  if(any){const blurred=makeCanvas(c.width,c.height),bc=blurred.getContext('2d');bc.filter='blur('+Math.max(12,Math.round(Math.min(c.width,c.height)*.025))+'px)';bc.drawImage(c,0,0);bc.filter='none';const a=cx.getImageData(0,0,c.width,c.height),b=bc.getImageData(0,0,c.width,c.height).data;for(let i=0;i<a.data.length;i+=4){const mix=alpha[i+3]/255;for(let j=0;j<3;j++)a.data[i+j]=a.data[i+j]*(1-mix)+b[i+j]*mix}cx.putImageData(a,0,0)}}
 applySpecial(c,o.preset||'original',o.filterAmount??1);applyDetail(c,v);o.cache=c;return c
}
function drawShape(c,o){
 const {x,y,w,h}=o;c.beginPath();c.fillStyle=o.color;c.strokeStyle=o.color;
 if(o.shape==='line'){c.lineWidth=Math.max(2,h/8);c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y+h);c.stroke();return}
 if(o.shape==='circle'){c.beginPath();c.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2)}
 else if(o.shape==='rounded'){c.beginPath();c.roundRect(x,y,w,h,Math.min(w,h)*.2)}
 else if(o.shape==='triangle'){c.beginPath();c.moveTo(x+w/2,y);c.lineTo(x+w,y+h);c.lineTo(x,y+h);c.closePath()}
 else if(o.shape==='heart'){c.beginPath();c.moveTo(x+w/2,y+h);c.bezierCurveTo(x-w*.2,y+h*.55,x,y-h*.15,x+w/2,y+h*.25);c.bezierCurveTo(x+w,y-h*.15,x+w*1.2,y+h*.55,x+w/2,y+h);c.closePath()}
 else if(o.shape==='arrow'){c.beginPath();c.moveTo(x,y+h*.3);c.lineTo(x+w*.65,y+h*.3);c.lineTo(x+w*.65,y);c.lineTo(x+w,y+h*.5);c.lineTo(x+w*.65,y+h);c.lineTo(x+w*.65,y+h*.7);c.lineTo(x,y+h*.7);c.closePath()}
 else if(o.shape==='star'){c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=(i%2?.22:.5);const px=x+w/2+Math.cos(a)*w*r,py=y+h/2+Math.sin(a)*h*r;i?c.lineTo(px,py):c.moveTo(px,py)}c.closePath()}
 else c.rect(x,y,w,h);
 c.fill()
}
// Text dimensions reflect the actual font plus independent width/height scaling.
const textMetricsContext=document.createElement('canvas').getContext('2d');
function textFont(o){return (o.italic?'italic ':'')+(o.weight||'bold')+' '+o.size+'px '+(o.font||'system-ui,Arial,sans-serif')}
function lineWidth(c,line,spacing){return c.measureText(line).width+Math.max(0,Array.from(line).length-1)*spacing}
function textMetrics(o){
 const lines=String(o.text||'').split('\n'),pad=(o.outlineWidth||0)+3;
 textMetricsContext.font=textFont(o);
 return {w:Math.max(6,...lines.map(l=>lineWidth(textMetricsContext,l,o.letterSpacing||0)))+pad*2,
 h:Math.max(1,lines.length)*o.size*(o.lineHeight||1.25)+pad*2,pad};
}
function textLayerBounds(o){const m=textMetrics(o);return {x:o.x,y:o.y,w:m.w*(o.scaleX||1),h:m.h*(o.scaleY||1)}}
function layerRect(o){return o.type==='text'?textLayerBounds(o):{x:o.x||0,y:o.y||0,w:o.w||1,h:o.h||1}}
function paintTextLayer(c,o,x=o.x,y=o.y,scaleX=o.scaleX||1,scaleY=o.scaleY||1){
 const m=textMetrics(o),spacing=o.letterSpacing||0;
 c.save();c.translate(x,y);c.scale(scaleX,scaleY);c.font=textFont(o);c.textBaseline='top';
 if(o.textBackground){c.fillStyle=o.textBackground;c.fillRect(0,0,m.w,m.h)}
 c.fillStyle=o.color;c.lineJoin='round';c.strokeStyle=o.outlineColor||'#111111';c.lineWidth=(o.outlineWidth||0)*2;
 c.shadowColor='rgba(0,0,0,.85)';c.shadowBlur=o.shadowBlur||0;
 String(o.text||'').split('\n').forEach((line,n)=>{
  const width=lineWidth(c,line,spacing),align=o.align||'left';let px=m.pad+(align==='center'?(m.w-2*m.pad-width)/2:align==='right'?m.w-2*m.pad-width:0);
  const y=m.pad+n*o.size*(o.lineHeight||1.25);
  if(spacing){for(const char of Array.from(line)){if(o.outlineWidth)c.strokeText(char,px,y);c.fillText(char,px,y);px+=c.measureText(char).width+spacing}}
  else{if(o.outlineWidth)c.strokeText(line,px,y);c.fillText(line,px,y)}
  if(o.underline){c.save();c.shadowBlur=0;c.fillRect(m.pad+(align==='center'?(m.w-2*m.pad-width)/2:align==='right'?m.w-2*m.pad-width:0),y+o.size,Math.max(1,width),Math.max(1,o.size/18));c.restore()}
 });c.restore();
}
function drawLayer(c,o){
 if(o.visible===false)return;c.save();c.globalAlpha=o.opacity??1;c.globalCompositeOperation=o.blendMode||'source-over';
 if(o.type!=='stroke'){
  const r=layerRect(o),cx=r.x+r.w/2,cy=r.y+r.h/2;
  c.translate(cx,cy);c.rotate((o.rotation||0)*Math.PI/180);c.scale(o.flipX?-1:1,o.flipY?-1:1);c.translate(-cx,-cy);
 }
 if(o.type==='shape')drawShape(c,o);
 else if(o.type==='text')paintTextLayer(c,o);
 else if(o.type==='image'&&o.image){
  c.drawImage(processImageLayer(o),o.x,o.y,o.w,o.h);
  if(o.borderWidth){c.strokeStyle=o.borderColor||'#ffffff';c.lineWidth=o.borderWidth;c.strokeRect(o.x+o.borderWidth/2,o.y+o.borderWidth/2,o.w-o.borderWidth,o.h-o.borderWidth)}
 }else if(o.type==='stroke'){
  c.lineWidth=o.size;c.lineCap='round';c.lineJoin='round';c.strokeStyle=o.color;c.fillStyle=o.color;c.beginPath();
  o.points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));
  if(o.points.length===1){c.arc(o.points[0].x,o.points[0].y,o.size/2,0,Math.PI*2);c.fill()}else c.stroke();
 }
 c.restore();
}
function backgroundFill(c,w,h){
 if(!canvasBackground)return;
 let fill=canvasBackground.color;
 if(canvasBackground.kind==='gradient'){fill=c.createLinearGradient(0,0,w,h);fill.addColorStop(0,canvasBackground.color);fill.addColorStop(1,canvasBackground.color2||'#6044b8')}
 c.fillStyle=fill;c.fillRect(0,0,w,h);
}
function processedBase(){
 const key=JSON.stringify([values,preset,filterAmount,maskRevision]);
 if(baseCache?.base===base&&baseCache.mask===mask&&baseCache.key===key)return baseCache.image;
 const image=composeBase();baseCache={base,mask,key,image};return image;
}
function composeBase(){
 const w=base.width,h=base.height,work=clone(base),wc=work.getContext('2d',{willReadFrequently:true}),v=effective();
 let data=wc.getImageData(0,0,w,h),out=wc.createImageData(w,h);tone(data.data,out.data,v);wc.putImageData(out,0,0);
 const alpha=mask.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 if(alpha.some((v,i)=>i%4===3&&v>0)){
  const blurred=makeCanvas(w,h),bc=blurred.getContext('2d');bc.filter='blur('+Math.max(12,Math.round(Math.min(w,h)*.018))+'px)';bc.drawImage(work,0,0);
  const bd=bc.getImageData(0,0,w,h).data;
  for(let i=0;i<out.data.length;i+=4){const mix=alpha[i+3]/255;for(let j=0;j<3;j++)out.data[i+j]=out.data[i+j]*(1-mix)+bd[i+j]*mix}wc.putImageData(out,0,0);
 }
 applySpecial(work,preset,filterAmount);applyDetail(work,v);return work;
}
function compose(options={}){
 if(!base)return null;const w=base.width,h=base.height,work=makeCanvas(w,h),wc=work.getContext('2d',{willReadFrequently:true});
 if(!options.skipBase)wc.drawImage(processedBase(),0,0);
 for(let i=options.fromLayer||0;i<Math.min(overlays.length,options.toLayer??overlays.length);i++){
  if(i!==options.skipLayer)drawLayer(wc,i===options.layerOverride?.index?{...overlays[i],...options.layerOverride.rect}:overlays[i]);
 }
if(options.drawFrame!==false&&frame.style!=='none'){
  wc.save();wc.strokeStyle=frame.color;wc.lineWidth=frame.width;
  if(frame.style==='polaroid'){wc.fillStyle=frame.color;const p=frame.width;wc.fillRect(0,0,w,p);wc.fillRect(0,0,p,h);wc.fillRect(w-p,0,p,h);wc.fillRect(0,h-p*2,w,p*2)}
  else if(frame.style==='double'){wc.strokeRect(frame.width/2,frame.width/2,w-frame.width,h-frame.width);wc.lineWidth=Math.max(2,frame.width/5);wc.strokeRect(frame.width*1.3,frame.width*1.3,w-frame.width*2.6,h-frame.width*2.6)}
  else if(frame.style==='rounded'){wc.beginPath();wc.roundRect(frame.width/2,frame.width/2,w-frame.width,h-frame.width,Math.max(15,frame.width*2));wc.stroke()}
  else if(frame.style==='neon'){wc.shadowColor=frame.color;wc.shadowBlur=frame.width*2;wc.strokeRect(frame.width/2,frame.width/2,w-frame.width,h-frame.width)}
  else if(frame.style==='shadow'){wc.shadowColor='#000';wc.shadowBlur=frame.width*3;wc.strokeRect(frame.width/2,frame.width/2,w-frame.width,h-frame.width)}
  else {if(frame.style==='dashed')wc.setLineDash([frame.width*2,frame.width]);wc.strokeRect(frame.width/2,frame.width/2,w-frame.width,h-frame.width)}
  wc.restore();
}
if(options.includeBackground&&canvasBackground){
 wc.save();wc.globalCompositeOperation='destination-over';backgroundFill(wc,w,h);wc.restore();
}
return work}
// UI interaction preview: work at a fraction of the original pixels during dragging.
// A single full-quality composition is performed when the gesture completes.
let sliderPreviewActive=false,sliderPreviewFrame=0;
let quickPreviewBase=null,quickPreviewPixels=null,quickPreviewTone=null,quickPreviewToken=0;
function makeQuickPreviewBase(){
 if(!base)return;
 const scale=Math.min(1,520/Math.max(base.width,base.height));
 const c=makeCanvas(Math.max(1,Math.round(base.width*scale)),Math.max(1,Math.round(base.height*scale)));
 const cx=c.getContext('2d',{willReadFrequently:true});
 cx.drawImage(base,0,0,c.width,c.height);
 quickPreviewBase=c;quickPreviewPixels=cx.getImageData(0,0,c.width,c.height);
 quickPreviewTone=makeCanvas(c.width,c.height);
}
function drawQuickComposite(skipLayer=-1,layerOverride=null){
 if(!base)return;positionGestureCanvas();
 let image;
 if(sliderPreviewActive&&!editTarget()&&quickPreviewBase){
  const originalBase=base,originalMask=mask,originalCache=baseCache;
  try{base=quickPreviewBase;const scaledMask=makeCanvas(base.width,base.height);scaledMask.getContext('2d').drawImage(originalMask,0,0,base.width,base.height);mask=scaledMask;baseCache=null;image=processedBase()}
  finally{base=originalBase;mask=originalMask;baseCache=originalCache}
  // Base adjustments use a small processed photo; all other layers retain their exact renderer.
  const small=makeCanvas(gestureCanvas.width,gestureCanvas.height),sc=small.getContext('2d');sc.drawImage(image,0,0,small.width,small.height);
  sc.scale(small.width/base.width,small.height/base.height);
  for(let i=0;i<overlays.length;i++)if(i!==skipLayer)drawLayer(sc,i===layerOverride?.index?{...overlays[i],...layerOverride.rect}:overlays[i]);
  if(frame.style!=='none'){const top=compose({skipBase:true,fromLayer:overlays.length});sc.drawImage(top,0,0)}
  image=small;
 }else image=compose({skipLayer,layerOverride});
 const c=gestureContext;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,gestureCanvas.width,gestureCanvas.height);c.drawImage(image,0,0,gestureCanvas.width,gestureCanvas.height);
 gestureCanvas.hidden=false;canvas.style.opacity='0';
}
function queueQuickPreview(){
 if(sliderPreviewFrame)return;
 sliderPreviewFrame=requestAnimationFrame(()=>{
  sliderPreviewFrame=0;
  if(!sliderPreviewActive||!base)return;
  try{drawQuickComposite()}catch(e){console.warn('Preview failed',e)}
 });
}
function stopQuickPreview(){
 sliderPreviewActive=false;
 if(sliderPreviewFrame){cancelAnimationFrame(sliderPreviewFrame);sliderPreviewFrame=0}
 quickPreviewBase=null;quickPreviewPixels=null;quickPreviewTone=null;quickPreviewToken++;
 hideGesturePreview();
 render();
}
let lastRenderedComposite=null;
function render(){if(!base)return;if(dirty){$('saveState').textContent=autosaveEnabled?'Saving on this device…':'Unsaved edits';scheduleAutosave()}if(painting&&activeStroke){queueStrokePreview();return}if(painting&&retouchPreview){queueRetouchPreview();return}if(sliderPreviewActive){++renderToken;queueQuickPreview();return}let token=++renderToken;requestAnimationFrame(()=>{
 if(token!==renderToken||!base)return;
 // Do not interrupt a live photo drag or pinch with an older heavy redraw.
 // A new full-quality frame is requested once all pointers are released.
 if(photoGesture||activePhotoPointers.size||photoResizeDrag||activeTextGesture)return;
 try{const image=compose();lastRenderedComposite=image;
 if(canvas.width!==image.width||canvas.height!==image.height){canvas.width=image.width;canvas.height=image.height}
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0);layoutCanvas();
 hideGesturePreview();guides.hidden=true;
 }catch(e){hideGesturePreview();console.error(e);setStatus('Rendering failed — try a smaller image.')}
})}
function syncCanvas(){cancelTextInteraction();cancelPhotoInteraction();sliderPreviewActive=false;quickPreviewBase=null;quickPreviewPixels=null;quickPreviewTone=null;hideGesturePreview();lastRenderedComposite=null;canvas.width=base.width;canvas.height=base.height;$('dimensions').textContent=base.width+' × '+base.height;$('empty').hidden=true;$('empty').style.display='none';canvas.style.display='block';layoutCanvas()}
function layoutCanvas(){if(!base)return;const vp=$('dropzone'),maxW=Math.max(1,vp.clientWidth-36),maxH=Math.max(1,vp.clientHeight-36);fitScale=Math.min(maxW/base.width,maxH/base.height);const s=fitScale*zoom;canvas.style.width=Math.max(1,Math.round(base.width*s))+'px';canvas.style.height=Math.max(1,Math.round(base.height*s))+'px';$('zoomLabel').textContent=Math.round(s*100)+'%';positionCanvasBackdrop();positionCrop();positionPhotoSelection(photoGesture?.last||photoResizeDrag?.next||undefined);positionTextSelection(activeTextGesture?.next&&textLayerBounds({...overlays[activeTextGesture.index],...activeTextGesture.next}));positionInlineTextEditor();positionGrid();if(activeTextGesture&&!photoLayoutMatches(activeTextGesture.layout))cancelTextInteraction();const interaction=photoGesture||photoResizeDrag;if(interaction&&!photoLayoutMatches(interaction.layout))cancelPhotoInteraction()}
const floatingCropCancel=$('cropCancelFloating'),floatingCropApply=$('cropApplyFloating');
const photoCropActions=document.createElement('div');photoCropActions.className='photo-crop-actions';photoCropActions.setAttribute('aria-label','Crop actions');document.querySelector('.stage-head').append(photoCropActions);photoCropActions.append(floatingCropCancel,floatingCropApply);
function positionCropActions(){const visible=!!(crop&&base);floatingCropCancel.hidden=!visible;floatingCropApply.hidden=!visible;photoCropActions.hidden=!visible}

function cancelCrop(){
 if(!crop)return;finishCropDrag(null,true);
 crop=null;cropTarget='canvas';cropIndex=-1;
 positionCrop();showPanel();setStatus('Crop cancelled');
}
function positionCrop(){
 positionCropActions();
 if(!crop||!base){$('cropOverlay').hidden=true;return}
 const b=canvas.getBoundingClientRect(),v=$('dropzone').getBoundingClientRect(),el=$('cropOverlay');
 el.hidden=false;
 Object.assign(el.style,{left:b.left-v.left+$('dropzone').scrollLeft+'px',
 top:b.top-v.top+$('dropzone').scrollTop+'px',width:b.width+'px',height:b.height+'px'});
 const c=$('cropBox'),sx=b.width/base.width,sy=b.height/base.height;
 c.classList.toggle('compact',crop.w*sx<90||crop.h*sy<90);
 Object.assign(c.style,{left:crop.x*sx+'px',top:crop.y*sy+'px',
 width:crop.w*sx+'px',height:crop.h*sy+'px'});
}

// Main photo and imported overlays share the same selection and sizing controls.
// Resizing commits once on release, rather than continuously reprocessing large images.
function selectedPhotoRect(){
 if(!base||!selectedPhoto)return null;
 if(selectedPhoto.kind==='base')return photoBounds?{...photoBounds}:{x:0,y:0,w:base.width,h:base.height};
 const o=overlays[selectedPhoto.index];
 return o?.type==='image'&&!o.locked&&o.visible!==false?{x:o.x,y:o.y,w:o.w,h:o.h}:null;
}
function basePixelAt(p){
 if(!base)return false;
 const b=photoBounds||{x:0,y:0,w:base.width,h:base.height};
 if(p.x<b.x||p.x>=b.x+b.w||p.y<b.y||p.y>=b.y+b.h)return false;
 const x=Math.min(base.width-1,Math.max(0,Math.floor(p.x))),y=Math.min(base.height-1,Math.max(0,Math.floor(p.y)));
 return base.getContext('2d',{willReadFrequently:true}).getImageData(x,y,1,1).data[3]>8;
}
function positionPhotoSelection(preview){
 const el=$('photoSelection');if(!el)return;
 const r=preview||selectedPhotoRect();
 if(!base||!r||crop||brushActive||tab==='draw'||tab==='retouch'||r.w<=0||r.h<=0){el.hidden=true;return}
 const b=canvas.getBoundingClientRect(),v=$('dropzone').getBoundingClientRect();
 if(!b.width||!b.height){el.hidden=true;return}
 el.hidden=false;
 el.classList.toggle('compact',r.w*b.width/base.width<90||r.h*b.height/base.height<90);
 Object.assign(el.style,{
  left:(b.left-v.left+$('dropzone').scrollLeft+r.x*b.width/base.width)+'px',
  top:(b.top-v.top+$('dropzone').scrollTop+r.y*b.height/base.height)+'px',
  width:(r.w*b.width/base.width)+'px',
  height:(r.h*b.height/base.height)+'px',transform:'rotate('+(selectedPhoto?.kind==='overlay'?(overlays[selectedPhoto.index]?.rotation||0):0)+'deg)'
 });
 $('photoSizeBadge').textContent=Math.round(r.w)+' × '+Math.round(r.h)+' px';
}
function fitPhotoRect(r){
 if(!base)return r;
 const minW=Math.min(12,base.width),minH=Math.min(12,base.height);
 // The photo can extend beyond the canvas when enlarged, but keep a visible area to grab.
 const w=clamp(Math.round(r.w),minW,base.width*4),h=clamp(Math.round(r.h),minH,base.height*4);
 const display=canvas.getBoundingClientRect();
 const visibleX=Math.min(w/2,32*base.width/Math.max(1,display.width)),visibleY=Math.min(h/2,32*base.height/Math.max(1,display.height));
 const x=clamp(Math.round(r.x),visibleX-w,base.width-visibleX);
 const y=clamp(Math.round(r.y),visibleY-h,base.height-visibleY);
 return {x,y,w,h};
}
// Keep magnetic snapping within 3 visible screen pixels at any canvas zoom or image resolution.
function photoSnapTolerance(){
 const bounds=canvas.getBoundingClientRect();
 return {
  x:3*base.width/Math.max(1,bounds.width||base.width),
  y:3*base.height/Math.max(1,bounds.height||base.height)
 };
}
// Magnetic canvas-edge snapping for selected photos (base or photo overlays).
// Works from below and above canvas size, without changing the canvas dimensions.
// Uniform scaling keeps aspect ratio; freeform handles can snap each axis.
function snapPhotoRect(request,uniform=false){
 if(!base)return request;
 const wCanvas=base.width,hCanvas=base.height;
 const {x:tolX,y:tolY}=photoSnapTolerance();
 let r=fitPhotoRect(request);
 const nearLeft=Math.abs(r.x)<=tolX;
 const nearRight=Math.abs(r.x+r.w-wCanvas)<=tolX;
 const nearTop=Math.abs(r.y)<=tolY;
 const nearBottom=Math.abs(r.y+r.h-hCanvas)<=tolY;
 // When the four edges approach the canvas together, align all four precisely.
 if(nearLeft&&nearRight&&nearTop&&nearBottom)
  return {x:0,y:0,w:wCanvas,h:hCanvas};
 if(uniform){
  // Cover-snap to the matching axis while preserving the photo's aspect ratio.
  // The other axis can continue beyond the canvas if the photo is a different shape.
  if(nearLeft&&nearRight&&r.h>=hCanvas-tolY){
   const scale=wCanvas/r.w,h=r.h*scale,midY=r.y+r.h/2;
   return fitPhotoRect({x:0,y:midY-h/2,w:wCanvas,h});
  }
  if(nearTop&&nearBottom&&r.w>=wCanvas-tolX){
   const scale=hCanvas/r.h,w=r.w*scale,midX=r.x+r.w/2;
   return fitPhotoRect({x:midX-w/2,y:0,w,h:hCanvas});
  }
  return r;
 }
 // Handles are freeform: snap the edge currently near the canvas boundary.
 if(nearLeft&&nearRight){r.x=0;r.w=wCanvas}
 else if(nearLeft){r.w+=r.x;r.x=0}
 else if(nearRight){r.w=wCanvas-r.x}
 if(nearTop&&nearBottom){r.y=0;r.h=hCanvas}
 else if(nearTop){r.h+=r.y;r.y=0}
 else if(nearBottom){r.h=hCanvas-r.y}
 return fitPhotoRect(r);
}
// Magnetic snapping while MOVING: each canvas edge is independent.
// Unlike resize snapping, moving never changes photo width or height.
function snapMovedPhotoRect(request){
 if(!base)return request;
 const r=core.snapCenter(fitPhotoRect(request),base.width,base.height,photoSnapTolerance()).rect;
 const {x:tolX,y:tolY}=photoSnapTolerance();
 const leftDistance=Math.abs(r.x);
 const rightDistance=Math.abs(r.x+r.w-base.width);
 const topDistance=Math.abs(r.y);
 const bottomDistance=Math.abs(r.y+r.h-base.height);
 // If both sides are close (e.g. nearly canvas-sized photo), use the nearest.
 if(leftDistance<=tolX||rightDistance<=tolX){
  r.x=leftDistance<=tolX&&(leftDistance<=rightDistance||rightDistance>tolX)
   ?0:base.width-r.w;
 }
 if(topDistance<=tolY||bottomDistance<=tolY){
  r.y=topDistance<=tolY&&(topDistance<=bottomDistance||bottomDistance>tolY)
   ?0:base.height-r.h;
 }
 return fitPhotoRect(r);
}
// The original pixels stay immutable while resizing/moving a photo.
// Restoring 1276px after reducing to 73px now reads the original 1276px pixels.
function ensurePhotoTransformSource(){
 if(photoTransformSource)return;
 photoTransformSource=clone(base);photoTransformMask=clone(mask);
 photoTransformSourceRect=photoBounds?{...photoBounds}:{x:0,y:0,w:base.width,h:base.height};
}
function drawPhotoTransform(next){
 ensurePhotoTransformSource();
 const r=photoTransformSourceRect;
 const resized=makeCanvas(base.width,base.height),resizedMask=makeCanvas(mask.width,mask.height);
 const dc=resized.getContext('2d'),mc=resizedMask.getContext('2d');
 dc.imageSmoothingEnabled=true;dc.imageSmoothingQuality='high';
 mc.imageSmoothingEnabled=true;mc.imageSmoothingQuality='high';
 dc.drawImage(photoTransformSource,r.x,r.y,r.w,r.h,next.x,next.y,next.w,next.h);
 mc.drawImage(photoTransformMask,r.x,r.y,r.w,r.h,next.x,next.y,next.w,next.h);
 base=resized;mask=resizedMask;photoBounds={...next};
 resizeAnchor=null;resizePlacement=null;resizeLast=null;
}
function applyPhotoRect(next,record=true,rebuildPanel=true){
 const original=selectedPhotoRect();if(!base||!original||crop||!selectedPhoto)return false;
 next=fitPhotoRect(next);
 if(['x','y','w','h'].every(k=>Math.abs(next[k]-original[k])<.5))return false;
 if(selectedPhoto.kind==='base'){
  if(record)saveHistory();
  drawPhotoTransform(next);
 }else{
  const o=overlays[selectedPhoto.index];if(!o||o.type!=='image'||o.locked)return false;
  if(record)saveHistory();Object.assign(o,next);
 }
 render();positionPhotoSelection();
 if(rebuildPanel&&tab==='tools')showPanel();
 if(rebuildPanel)setStatus('Photo updated to '+next.w+' × '+next.h+' px · canvas unchanged');
 return true;
}
function commitPhotoSize(request){const changed=applyPhotoRect(snapPhotoRect(request));if(!changed)positionPhotoSelection();return changed}
function photoSizeFields(){
 const r=selectedPhotoRect();if(!r)return;
 heading(selectedPhoto.kind==='base'?'Main photo dimensions':'Selected overlay dimensions');
 const wrap=document.createElement('div');wrap.className='crop-fields';
 for(const [label,key] of [['Width','w'],['Height','h']]){
  const row=document.createElement('label');row.textContent=label+' (px)';
  const input=document.createElement('input');input.type='number';input.min='1';input.step='1';input.max=String(key==='w'?base.width*4:base.height*4);input.value=String(Math.round(r[key]));
  input.addEventListener('change',()=>{const value=Number(input.value);if(!Number.isFinite(value)||value<1){input.value=String(Math.round(r[key]));return}commitPhotoSize({...r,[key]:value})});
  row.append(input);wrap.append(row);
 }
 panel.append(wrap);hint('Drag with one finger to move. Spread two fingers to enlarge; pinch together to shrink. Tap empty canvas to deselect.');
}
function photoScale(start,requested){
 const r=canvas.getBoundingClientRect();
 const minW=Math.min(base.width,24*base.width/Math.max(1,r.width)),minH=Math.min(base.height,24*base.height/Math.max(1,r.height));
 const maximum=Math.min(base.width*4/start.w,base.height*4/start.h);
 const minimum=Math.min(maximum,Math.max(minW/start.w,minH/start.h));
 return clamp(requested,minimum,maximum);
}
function resizeRectFromHandle(start,handle,dx,dy){
 const minW=Math.min(12,base.width),minH=Math.min(12,base.height);
 let left=start.x,top=start.y,right=start.x+start.w,bottom=start.y+start.h;
 if(handle.includes('w'))left=clamp(start.x+dx,right-base.width*4,right-minW);
 if(handle.includes('e'))right=clamp(start.x+start.w+dx,left+minW,left+base.width*4);
 if(handle.includes('n'))top=clamp(start.y+dy,bottom-base.height*4,bottom-minH);
 if(handle.includes('s'))bottom=clamp(start.y+start.h+dy,top+minH,top+base.height*4);
 if(handle.length===2){
  const ratio=start.w/start.h,changeX=Math.abs((right-left)/start.w-1),changeY=Math.abs((bottom-top)/start.h-1);
  if(changeX>=changeY){const h=(right-left)/ratio;if(handle.includes('n'))top=bottom-h;else bottom=top+h}
  else{const w=(bottom-top)*ratio;if(handle.includes('w'))left=right-w;else right=left+w}
  const scale=photoScale(start,(right-left)/start.w),w=start.w*scale,h=start.h*scale;
  left=handle.includes('w')?start.x+start.w-w:start.x;right=left+w;
  top=handle.includes('n')?start.y+start.h-h:start.y;bottom=top+h;
 }else{
  const r=canvas.getBoundingClientRect(),minW=Math.min(base.width,24*base.width/Math.max(1,r.width)),minH=Math.min(base.height,24*base.height/Math.max(1,r.height));
  if(right-left<minW){if(handle.includes('w'))left=right-minW;else right=left+minW}
  if(bottom-top<minH){if(handle.includes('n'))top=bottom-minH;else bottom=top+minH}
 }
 return snapPhotoRect({x:left,y:top,w:right-left,h:bottom-top},handle.length===2);
}
const photoSelectionBox=$('photoSelectionBox');
photoSelectionBox.addEventListener('pointerdown',e=>{
 const handle=e.target.closest('[data-photo-handle]');
 if(!handle||!selectedPhoto||!base||crop)return;
 e.preventDefault();e.stopPropagation();
 if(activePhotoPointers.size){startPhotoPointer(e,true);return}
 if(photoResizeDrag)return;
 const start=selectedPhotoRect();if(!start)return;
 cancelPhotoInteraction();
 const layout=canvas.getBoundingClientRect();
 photoResizeDrag={id:e.pointerId,handle:handle.dataset.photoHandle,start,layout,from:photoPoint(e,layout),next:start};
 prepareGesturePreview();
 handle.setPointerCapture(e.pointerId);
 setStatus('Drag to set photo width and height; release to apply');
});
function progressPhotoResize(e){
 const d=photoResizeDrag;if(!d||d.id!==e.pointerId||!base)return;
 e.preventDefault();if(!photoLayoutMatches(d.layout)){cancelPhotoInteraction();return}const p=photoPoint(e,d.layout);
 const angle=-(selectedPhoto?.kind==='overlay'?(overlays[selectedPhoto.index]?.rotation||0):0)*Math.PI/180,dx=p.x-d.from.x,dy=p.y-d.from.y;
 d.next=resizeRectFromHandle(d.start,d.handle,dx*Math.cos(angle)-dy*Math.sin(angle),dx*Math.sin(angle)+dy*Math.cos(angle));
 queueGesturePreview(d.next);
}
photoSelectionBox.addEventListener('pointermove',progressPhotoResize);
function finishPhotoResize(e,cancel=false){
 const d=photoResizeDrag;if(!d||e.pointerId!==d.id)return;
 e.preventDefault();if(!photoLayoutMatches(d.layout))cancel=true;if(!cancel)progressPhotoResize(e);photoResizeDrag=null;clearGesturePreview();
 if(!cancel&&commitPhotoSize(d.next))return;
 render();positionPhotoSelection();
}
photoSelectionBox.addEventListener('pointerup',e=>finishPhotoResize(e));
photoSelectionBox.addEventListener('pointercancel',e=>finishPhotoResize(e,true));
photoSelectionBox.addEventListener('lostpointercapture',e=>{if(photoResizeDrag?.id===e.pointerId)cancelPhotoInteraction()});
photoSelectionBox.addEventListener('keydown',e=>{
 const handle=e.target.closest('[data-photo-handle]');
 if(!handle||!selectedPhoto||!base)return;
 const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
 const delta=steps[e.key];if(!delta)return;
 e.preventDefault();
 const rect=selectedPhotoRect(),n=e.shiftKey?10:1;
 commitPhotoSize(resizeRectFromHandle(rect,handle.dataset.photoHandle,delta[0]*n,delta[1]*n));
});


/* Standard pinch scaling and one-finger move.
   Cache the preview, then draw it at DISPLAY resolution, not the full
   multi-megapixel output resolution, during touch movements. */
const activePhotoPointers=new Map();
let photoGesture=null,gesturePreview=null,photoGestureFrame=0,queuedGestureRect=null;
// Independent transparency checkerboard: stays visible when the image canvas
// is hidden for a lightweight drag/resize preview.
const canvasBackdrop=document.createElement('div');
canvasBackdrop.className='canvas-transparency-backdrop';
canvasBackdrop.hidden=true;
$('dropzone').prepend(canvasBackdrop);
function positionCanvasBackdrop(){
 if(!base||canvas.style.display==='none'){
  canvasBackdrop.hidden=true;return;
 }
 const r=canvas.getBoundingClientRect(),v=$('dropzone').getBoundingClientRect();
 if(!r.width||!r.height){canvasBackdrop.hidden=true;return}
 canvasBackdrop.hidden=false;
 canvasBackdrop.style.backgroundColor=canvasBackground?.color||'';
 canvasBackdrop.style.backgroundImage=canvasBackground?.kind==='gradient'?'linear-gradient(135deg,'+canvasBackground.color+','+canvasBackground.color2+')':canvasBackground?'none':'';
 Object.assign(canvasBackdrop.style,{
  left:(r.left-v.left+$('dropzone').scrollLeft)+'px',
  top:(r.top-v.top+$('dropzone').scrollTop)+'px',
  width:r.width+'px',height:r.height+'px'
 });
}
const gestureCanvas=document.createElement('canvas');
gestureCanvas.className='photo-gesture-preview';
gestureCanvas.hidden=true;
$('dropzone').append(gestureCanvas);
const gestureContext=gestureCanvas.getContext('2d',{alpha:true});
function positionGestureCanvas(){
 positionCanvasBackdrop();
 const b=canvas.getBoundingClientRect(),v=$('dropzone').getBoundingClientRect();
 const ratio=Math.min(1.6,1000/Math.max(1,b.width,b.height));
 const w=Math.max(1,Math.round(b.width*ratio)),h=Math.max(1,Math.round(b.height*ratio));
 if(gestureCanvas.width!==w||gestureCanvas.height!==h){gestureCanvas.width=w;gestureCanvas.height=h}
 Object.assign(gestureCanvas.style,{left:(b.left-v.left+$('dropzone').scrollLeft)+'px',
  top:(b.top-v.top+$('dropzone').scrollTop)+'px',width:b.width+'px',height:b.height+'px'});
 gestureContext.setTransform(w/base.width,0,0,h/base.height,0,0);
}
function prepareGesturePreview(){
 if(!base||!selectedPhoto)return;
 ++renderToken;
 const currentBase=base,currentMask=mask,currentCache=baseCache;
 try{
  if(selectedPhoto.kind==='base'){
   const currentRect=selectedPhotoRect();
   const hasTop=overlays.some(o=>o.visible!==false)||frame.style!=='none';
   let moving,sourceRect=currentRect;
   if(photoTransformSource&&photoTransformMask&&photoTransformSourceRect){
    // The displayed canvas clips off-canvas pixels. Preview from the retained
    // original so dragging back or enlarging does not reveal holes until release.
    const scale=Math.min(1,1000/Math.max(photoTransformSource.width,photoTransformSource.height));
    base=makeCanvas(Math.max(1,Math.round(photoTransformSource.width*scale)),Math.max(1,Math.round(photoTransformSource.height*scale)));
    base.getContext('2d').drawImage(photoTransformSource,0,0,base.width,base.height);
    mask=makeCanvas(base.width,base.height);mask.getContext('2d').drawImage(photoTransformMask,0,0,mask.width,mask.height);
    const sx=base.width/photoTransformSource.width,sy=base.height/photoTransformSource.height,r=photoTransformSourceRect;
    moving=processedBase();sourceRect={x:r.x*sx,y:r.y*sy,w:r.w*sx,h:r.h*sy};
    base=currentBase;mask=currentMask;baseCache=currentCache;
   }else moving=hasTop?compose({toLayer:0,drawFrame:false}):(lastRenderedComposite||currentBase);
   // The cached final render already includes the current tone settings.
   // Only create a separate overlay layer if the design actually has one.
   const top=hasTop?compose({skipBase:true}):null;
   gesturePreview={kind:'base',moving,top,sourceRect};
  }else{
   const index=selectedPhoto.index,o=overlays[index];
   if(!o||o.type!=='image')return;
   const under=compose({toLayer:index,drawFrame:false});
   const moving=processImageLayer(o);
   const top=(index+1<overlays.length||frame.style!=='none')?compose({skipBase:true,fromLayer:index+1}):null;
   gesturePreview={kind:'overlay',index,under,moving,top,opacity:o.opacity??1,border:o.borderWidth||0,borderColor:o.borderColor||'#ffffff'};
  }
  positionGestureCanvas();
  gestureCanvas.hidden=false;
  // The main canvas still handles touch events while transparent.
  canvas.style.opacity='0';
  paintGesturePreview(selectedPhotoRect());
 }catch(err){console.warn('Gesture preview unavailable',err);hideGesturePreview();gesturePreview=null}
 finally{base=currentBase;mask=currentMask;baseCache=currentCache}
}
function paintGesturePreview(rect){
 const p=gesturePreview;if(!p||!base||!rect)return;
 if(gestureCanvas.hidden)return;
 if(p.kind==='overlay'){drawQuickComposite(-1,{index:p.index,rect});return}
 const wc=gestureContext;
 wc.clearRect(0,0,base.width,base.height);
 if(p.under)wc.drawImage(p.under,0,0);
 if(p.kind==='base'){
  const src=p.sourceRect;
  wc.drawImage(p.moving,src.x,src.y,src.w,src.h,rect.x,rect.y,rect.w,rect.h);
 }else{
  wc.save();wc.globalAlpha=p.opacity;
  wc.drawImage(p.moving,rect.x,rect.y,rect.w,rect.h);
  if(p.border){wc.strokeStyle=p.borderColor;wc.lineWidth=p.border;
   wc.strokeRect(rect.x+p.border/2,rect.y+p.border/2,Math.max(1,rect.w-p.border),Math.max(1,rect.h-p.border))}
  wc.restore();
 }
 if(p.kind==='base'){for(const o of overlays)drawLayer(wc,o);if(frame.style!=='none')wc.drawImage(compose({skipBase:true,fromLayer:overlays.length}),0,0)}else if(p.top)wc.drawImage(p.top,0,0);
}
function queueGesturePreview(rect){
 queuedGestureRect=rect;
 if(photoGestureFrame)return;
 photoGestureFrame=requestAnimationFrame(()=>{
  photoGestureFrame=0;
  const next=queuedGestureRect;queuedGestureRect=null;
  if((!photoGesture&&!photoResizeDrag)||!next||!selectedPhoto)return;
  if(gesturePreview)paintGesturePreview(next);
  positionPhotoSelection(next);positionSmartGuides(next);
 });
}
function hideGesturePreview(){
 canvas.style.opacity='';
 gestureCanvas.hidden=true;
}
function clearGesturePreview(){
 if(photoGestureFrame)cancelAnimationFrame(photoGestureFrame);
 photoGestureFrame=0;queuedGestureRect=null;gesturePreview=null;
 // Keep the last preview visible until the full-resolution render completes.
}
// Map every sample against the same canvas geometry. A tray/viewport resize
// cancels the preview rather than interpreting layout movement as finger movement.
function photoPoint(e,r){return {x:(e.clientX-r.left)*base.width/Math.max(1,r.width),y:(e.clientY-r.top)*base.height/Math.max(1,r.height)}}
function photoLayoutMatches(layout){const r=canvas.getBoundingClientRect();return ['left','top','width','height'].every(k=>Math.abs(r[k]-layout[k])<=1)}
const gesturePoint=e=>photoPoint(e,photoGesture?.layout||canvas.getBoundingClientRect());
function cancelPhotoInteraction(){
 const ids=[...activePhotoPointers.keys()];const resizing=photoResizeDrag;
 const active=photoGesture||resizing||ids.length;
 activePhotoPointers.clear();photoGesture=null;photoResizeDrag=null;
 clearGesturePreview();hideGesturePreview();guides.hidden=true;
 for(const id of ids){try{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)}catch{}}
 if(resizing){for(const handle of photoSelectionBox.querySelectorAll('[data-photo-handle]')){try{if(handle.hasPointerCapture(resizing.id))handle.releasePointerCapture(resizing.id)}catch{}}}
 if(active&&base){render();positionPhotoSelection()}
}

const pointerDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function startPhotoPointer(e,keepSelection=false){
 if(!base||crop||brushActive||tab==='draw'||tab==='retouch'||!selectedPhoto||(selectedPhoto.kind==='base'&&!photoMoveEnabled))return false;
 const existing=activePhotoPointers.size;
 if(existing>=2||activePhotoPointers.has(e.pointerId)){e.preventDefault();return true}
 if(photoGesture&&!photoLayoutMatches(photoGesture.layout)){cancelPhotoInteraction();return false}
 // Invalidate a pending full-quality render before making the preview visible.
 ++renderToken;
 const previous=photoGesture;
 const previousRect=previous?(photoGestureRect(previous)||previous.last):null;
 activePhotoPointers.set(e.pointerId,{clientX:e.clientX,clientY:e.clientY});
 try{canvas.setPointerCapture(e.pointerId)}catch{}
 e.preventDefault();
 if(existing===0||!photoGesture){
  const layout=canvas.getBoundingClientRect();
  photoGesture={mode:'move',id:e.pointerId,layout,first:photoPoint(e,layout),start:selectedPhotoRect(),last:null};
  prepareGesturePreview();
 }
 if(activePhotoPointers.size>=2){
  const pts=[...activePhotoPointers.values()].slice(0,2).map(p=>gesturePoint(p));
  const r=previousRect||selectedPhotoRect();
  if(r){
   photoGesture={mode:'pinch',layout:previous.layout,start:r,distance:Math.max(12,pointerDistance(pts[0],pts[1])),
    midpoint:{x:(pts[0].x+pts[1].x)/2,y:(pts[0].y+pts[1].y)/2},last:r};
   queueGesturePreview(r);
  }
 }
 return true;
}
function photoGestureRect(g){
 if(!g||!base||!selectedPhoto||!photoLayoutMatches(g.layout))return null;
 if(g.mode==='move'){
  const p=activePhotoPointers.get(g.id);if(!p)return g.last;
  const now=gesturePoint(p);
  return snapMovedPhotoRect({...g.start,x:g.start.x+now.x-g.first.x,y:g.start.y+now.y-g.first.y});
 }
 const pts=[...activePhotoPointers.values()].slice(0,2).map(p=>gesturePoint(p));
 if(pts.length<2)return g.last;
 const mid={x:(pts[0].x+pts[1].x)/2,y:(pts[0].y+pts[1].y)/2};
 const ratio=photoScale(g.start,Math.max(1,pointerDistance(pts[0],pts[1]))/g.distance);
 const w=g.start.w*ratio,h=g.start.h*ratio;
 const fractionX=(g.midpoint.x-g.start.x)/Math.max(1,g.start.w);
 const fractionY=(g.midpoint.y-g.start.y)/Math.max(1,g.start.h);
 return snapPhotoRect({x:mid.x-w*fractionX,y:mid.y-h*fractionY,w,h},true);
}
function progressPhotoGesture(){
 const g=photoGesture;if(!g||!selectedPhoto||crop)return;
 if(!photoLayoutMatches(g.layout)){cancelPhotoInteraction();return}
 const next=photoGestureRect(g);if(!next)return;
 if(g.last&&['x','y','w','h'].every(k=>Math.abs(next[k]-g.last[k])<.5))return;
 g.last=next;
 queueGesturePreview(next);
}
function finishPhotoPointer(e){
 if(!activePhotoPointers.has(e.pointerId))return false;
 if(e.type==='pointercancel'||!photoLayoutMatches(photoGesture.layout)){cancelPhotoInteraction();return true}
 // Read final pointer position before releasing capture.
 activePhotoPointers.set(e.pointerId,{clientX:e.clientX,clientY:e.clientY});
 const g=photoGesture;
 const finalRect=g?(photoGestureRect(g)||g.last):null;
 activePhotoPointers.delete(e.pointerId);
 if(g){
  if(activePhotoPointers.size===1){
   const [id,p]=activePhotoPointers.entries().next().value;
   const r=finalRect||g.last||selectedPhotoRect();
   photoGesture={mode:'move',id,layout:g.layout,first:gesturePoint(p),start:r,last:r};
   queueGesturePreview(r);
  }else if(!activePhotoPointers.size){
   photoGesture=null;clearGesturePreview();
   // Keep the last preview on screen until the full-resolution canvas is painted.
   const before=selectedPhotoRect();
   const changed=finalRect&&before&&['x','y','w','h'].some(k=>Math.abs(finalRect[k]-before[k])>=1);
   if(changed){
    applyPhotoRect(finalRect,true,false);
    if(tab==='tools')showPanel();
    setStatus('Photo moved or resized · one undo step');
   }else{
    render();positionPhotoSelection();
   }
  }
 }
 return true;
}

function isImageFile(file){return !!file&&(file.type.startsWith('image/')||!file.type&&/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name))}
function load(file){if(!file)return;
 if(dirty&&!confirm('Replace this photo and discard unsaved edits?'))return;
 const loadToken=++loadingToken;
 if(filterSession)finishFilters(false);
 if(!isImageFile(file)){setStatus('Please choose an image file');
 return}if(file.size>80*1024*1024){setStatus('Image is larger than 80 MB');
 return}const url=URL.createObjectURL(file),img=new Image();
 img.onload=()=>{URL.revokeObjectURL(url);
 if(loadToken!==loadingToken)return;
 if(img.naturalWidth*img.naturalHeight>24000000){setStatus('Image exceeds the 24-megapixel editor limit');
 return}let imported,importedBase,importedMask;
 try{imported=makeCanvas(img.naturalWidth,img.naturalHeight);
 const c=imported.getContext('2d');
 c.drawImage(img,0,0);
 c.getImageData(0,0,1,1);
 importedBase=clone(imported);
 importedMask=makeCanvas(imported.width,imported.height);
 if(!importedMask.getContext('2d'))throw Error('Canvas unavailable')}catch{setStatus('Could not open this image. Try a smaller JPEG or PNG.');
 return}cancelTextInteraction();cancelPhotoInteraction();
 finishCropDrag(null,true);
 closeInlineTextEditor();
 viewPointers.clear();
 panDrag=null;
 viewPinch=null;
 painting=false;
 paintPointerId=null;
 activeStroke=null;
 activePaintTarget=null;
 lastPoint=null;
 overlayDrag=null;
 clearStrokePreview();
 clearRetouchPreview();
 brushActive=false;
 tab='tools';
 document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab==='tools'));
 source=imported;
 base=importedBase;
 mask=importedMask;
 values=adjustments();
 preset='original';
 frame={style:'none',color:'#ffffff',width:20};
 overlays=[];
 selectedOverlay=-1;
 selectedTextIndex=-1;
 history=[];
 future=[];
 resizeAnchor=null;
 resizePlacement=null;
 resizeLast=null;
 canvasBackground=null;
 resizeBackground='#ffffff';
 crop=null;
 cropTarget='canvas';
 cropIndex=-1;
 photoBounds=null;
 selectedPhoto=null;
 photoResizeDrag=null;
 photoTransformSource=null;
 photoTransformMask=null;
 photoTransformSourceRect=null;
 setPhotoMove(true);
 filterAmount=1;
 dirty=false;
 documentVersion++;
 baseCache=null;
 zoom=1;
 $('dropzone').scrollTo(0,0);
 if(innerWidth<768)closeDrawer();
 filename=file.name.replace(/\.[^.]+$/,'').replace(/[^a-z0-9-_ ]/gi,'_').slice(0,80)||'photo';
 $('fileName').textContent=file.name;
 syncCanvas();
 render();
 showPanel();
 updateHistory();
 $('recoveryBanner').hidden=true;
 setStatus('Image loaded · full resolution');
 scheduleAutosave()};
 img.onerror=()=>{URL.revokeObjectURL(url);
 if(loadToken===loadingToken)setStatus('Could not decode image')};
 img.src=url}
function triggerUpload(){$('fileInput').click()}
function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b}
function heading(s){const h=document.createElement('h3');h.textContent=s;panel.append(h)}
function hint(s){const p=document.createElement('p');p.className='hint';p.textContent=s;panel.append(p)}
function actions(items,cls='action-grid'){let g=document.createElement('div');g.className=cls;for(const [title,fn]of items)g.append(button(title,fn));panel.append(g);return g}
function control(name,min,max,step,value,onChange,resetValue=value){
 const wrap=document.createElement('label');wrap.className='field';
 const title=document.createElement('div');title.textContent=name;
 const row=document.createElement('div');row.className='slider-row';
 const range=document.createElement('input'),num=document.createElement('input');
 range.type='range';num.type='number';
 for(const e of [range,num]){e.min=min;e.max=max;e.step=step;e.value=value}
 let dragging=false,hasHistory=false,blockedClick=false,keyboardHistory=false;
 range.addEventListener('pointerdown',e=>{
  if(e.button>0)return;dragging=true;hasHistory=false;
  if(base){sliderPreviewActive=true;makeQuickPreviewBase()}
 });
 range.setAttribute('aria-label',name);num.setAttribute('aria-label',name+' value');
 function apply(v,save=true,force=false){
  const n=clamp(Number(v)||0,min,max);
  const current=Number(range.value);
  if(save&&base&&!hasHistory){saveHistory();hasHistory=true}
  range.value=n;num.value=n;
  if(force||n!==current||dragging)onChange(n);
 }
 range.addEventListener('input',()=>{
  if(!dragging&&!keyboardHistory&&base){saveHistory();keyboardHistory=true}
  apply(range.value,dragging,true);
 });
 const finish=()=>{
  if(!dragging)return;
  dragging=false;hasHistory=false;
  if(sliderPreviewActive)stopQuickPreview();
 };
 range.addEventListener('pointerup',finish);
 range.addEventListener('pointercancel',finish);
 range.addEventListener('lostpointercapture',finish);
 range.addEventListener('keydown',e=>{
  if(!keyboardHistory&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key)){
   if(base)saveHistory();keyboardHistory=true
  }
 });
 range.addEventListener('keyup',()=>keyboardHistory=false);
 range.addEventListener('blur',()=>{keyboardHistory=false;finish()});
 num.addEventListener('change',()=>{hasHistory=false;apply(num.value)});
 const reset=button('Reset',()=>{hasHistory=false;apply(resetValue);if(sliderPreviewActive)stopQuickPreview()});reset.className='reset-control';reset.setAttribute('aria-label','Reset '+name);title.append(reset);
 row.append(range,num);wrap.append(title,row);panel.append(wrap);
}
function showCropControls(){
 heading(cropTarget==='overlay'?'Crop selected overlay':cropTarget==='photo'?'Crop main photo':'Crop entire canvas');
 heading('Crop ratio');
 const ratios=['free','1:1','4:5','16:9','9:16','4:3','3:2','2:1','3:1'];
 const buttons=actions(ratios.map(r=>[r==='free'?'Freeform':r,()=>setCropRatio(r)]));
 [...buttons.children].forEach((button,i)=>button.classList.toggle('selected',ratios[i]===cropRatio));
 const custom=document.createElement('div');custom.className='dimension-row';const a=document.createElement('input'),b=document.createElement('input');for(const [el,label]of [[a,'Custom ratio width'],[b,'Custom ratio height']]){el.type='number';el.min='1';el.max='1000';el.value='1';el.setAttribute('aria-label',label)}custom.append(a,b,button('Apply custom ratio',()=>{const x=Number(a.value),y=Number(b.value);if(x>0&&y>0&&Number.isFinite(x/y))setCropRatio(x+':'+y);else setStatus('Enter positive numbers for the aspect ratio')}));panel.append(custom);if(cropRatio!=='free'){const parts=cropRatio.split(':');a.value=parts[0];b.value=parts[1]}
 hint('Drag inside the crop to move it, or drag an edge or corner to resize it.');
 cropFields();
 actions([['Apply crop',applyCrop],['Cancel',cancelCrop]]);
}
function showPanel(){
 positionPhotoSelection();
 const previousScroll=panel.scrollTop;
 panel.replaceChildren();$('panelTitle').textContent=tab==='crop'?'Crop Photo':tab.charAt(0).toUpperCase()+tab.slice(1);if(!base&&tab!=='tools'){hint('Open a photo to use these editing controls.');actions([['Open image',triggerUpload]]);return}if(['adjust','filters','retouch'].includes(tab)){if(selectedOverlay>=0&&!selectedImage()){hint('Select the main photo or a photo layer in Layers to edit its light, color or blur.');return}hint('Editing: '+(selectedImage()?.name||'Background photo'));if(selectedImage()?.locked||selectedImage()?.visible===false){hint('Unlock and show this layer in Layers before editing it.');return}}
 if(tab==='tools'){
  const picker=document.createElement('div');picker.className='studio-tool-picker';
  for(const [name,label]of [['crop','Crop'],['adjust','Adjust'],['filters','Effects'],['text','Text'],['elements','Add photo & shapes'],['retouch','Retouch'],['resize','Resize'],['draw','Draw'],['frames','Frames'],['layers','Layers']]){const b=button('',()=>selectTab(name));b.innerHTML=svgIcon(name)+'<span>'+label+'</span>';picker.append(b)}panel.append(picker);
  if(selectedPhoto&&!crop)photoSizeFields();
  heading('Transform');actions([[(photoMoveEnabled?'Lock photo position':'Unlock photo position'),()=>{setPhotoMove(!photoMoveEnabled);showPanel()}]]);hint('Drag the imported photo directly to reposition it. Lock photo position to prevent movement. Drawing and retouching always keep the photo fixed.');hint('Use Crop in the main toolbar to trim the photo. Crop canvas trims the full design, including overlays.');actions([['＋ Open photo',triggerUpload],['⌗ Crop canvas',()=>beginCrop('canvas')],['↻ Rotate 90°',()=>rotate(1)],['↺ Rotate −90°',()=>rotate(-1)],['⇄ Flip H',()=>flip(true)],['⇅ Flip V',()=>flip(false)]]);
  if(selectedImage()&&!selectedImage().locked&&selectedImage().visible!==false)actions([['⌗ Crop selected photo layer',()=>beginCrop('overlay')]]);
  if(crop)showCropControls();
  recoveryControls();heading('Quick actions');actions([['Fit canvas',()=>{zoom=1;layoutCanvas()}],['Reset photo',resetImage]]);hint('The image remains centered in a fixed editing workspace. Zoom only changes the preview.');
 }
 if(tab==='crop'){
  if(crop&&cropTarget==='photo')showCropControls();
  else{heading('Crop your photo');hint('Trim the main photo without changing the canvas size or other layers.');actions([['Start photo crop',()=>beginCrop('photo','crop')]]);}
 }
 if(tab==='resize'){
  heading('Social media sizes');hint('Fit keeps the whole photo; Fill crops the edges to fill the chosen size.');
  const mode=actions([['Fit image',()=>{resizeMode='fit';showPanel()}],['Fill canvas',()=>{resizeMode='fill';showPanel()}]]);
  [...mode.children].forEach((b,i)=>b.classList.toggle('selected',resizeMode===(i?'fill':'fit')));
  const sizes=[['YouTube thumbnail',1280,720],['YouTube banner',2560,1440],['TikTok / Reel',1080,1920],['Instagram post',1080,1080],['Instagram portrait',1080,1350],['Instagram story',1080,1920],['Facebook post',1200,630],['Facebook cover',820,312],['X header',1500,500],['Pinterest pin',1000,1500],['LinkedIn banner',1584,396],['Square avatar',800,800]];
  const g=actions(sizes.map(([name,w,h])=>[name+' · '+w+'×'+h,()=>resizeTo(w,h,name)]),'preset-grid');
  g.classList.add('size-grid');
  heading('Custom dimensions');const row=document.createElement('div');row.className='dimension-row';
  const w=document.createElement('input'),h=document.createElement('input');for(const [el,v]of [[w,base?.width||1280],[h,base?.height||720]]){el.type='number';el.min='1';el.max='8000';el.value=v;el.setAttribute('aria-label',el===w?'Width in pixels':'Height in pixels')}
  const apply=button('Apply size',()=>resizeTo(Number(w.value),Number(h.value)));row.append(w,h,apply);panel.append(row);
  hint('The photo stays separate from the canvas background. Applying another size replaces the previous preset, not the photo.');
  heading('Canvas background');
  if(canvasBackground)hint('Active: '+canvasBackground.preset+' · change its background color live.');
  else hint('Choose a preset to add an independent, editable background behind your photo.');
  const color=document.createElement('input');color.type='color';color.value=canvasBackground?.color||resizeBackground;
  color.setAttribute('aria-label','Canvas background color');
  const label=document.createElement('label');label.className='field';label.textContent='Background color ';label.append(color);panel.append(label);
  let savedColorHistory=false;
  color.oninput=()=>{
   if(canvasBackground&&!savedColorHistory){saveHistory();savedColorHistory=true}
   resizeBackground=color.value;
   if(canvasBackground){
    canvasBackground.color=resizeBackground;
    positionCanvasBackdrop(); // No expensive photo recomposition on color changes.
    ++renderToken;
    setStatus('Background color updated · photo unchanged');
   }
  };
  color.onchange=()=>savedColorHistory=false;
  actions([['Solid background',()=>{if(!base)return;saveHistory();canvasBackground={color:resizeBackground,preset:'Solid',kind:'solid'};positionCanvasBackdrop();render();showPanel()}],['Transparent',()=>{if(!base)return;saveHistory();canvasBackground=null;positionCanvasBackdrop();render();showPanel()}],['Gradient background',()=>{if(!base)return;saveHistory();canvasBackground={color:resizeBackground,color2:'#6044b8',kind:'gradient',preset:'Gradient'};positionCanvasBackdrop();render();showPanel()}]]);
  if(canvasBackground?.kind==='gradient')colorField('Gradient end color',canvasBackground.color2,v=>{canvasBackground.color2=v;positionCanvasBackdrop();render()});

 }
 if(tab==='adjust'){
  heading('Light');['exposure','brightness','contrast','highlights','shadows','gamma'].forEach(k=>addAdjustment(k));
  heading('Color');['temperature','tint','saturation','vibrance','fade'].forEach(k=>addAdjustment(k));
  heading('Detail');['sharpen','vignette','grain'].forEach(k=>addAdjustment(k));
  actions([['Auto enhance',()=>{if(!base)return;saveHistory();const target=editTarget();if(target){target.values={...target.values,contrast:14,shadows:18,highlights:-14,vibrance:22};target.cache=null}else values={...values,contrast:14,shadows:18,highlights:-14,vibrance:22};render();showPanel()}],['Reset adjustments',()=>{if(!base)return;saveHistory();const target=editTarget();if(target){target.values=adjustments();target.cache=null}else values=adjustments();render();showPanel()}]]);
 }
 if(tab==='filters'){
  heading('Filter library');hint('Choose a category in the bottom panel. ✓ applies, × cancels. Original clears the filter while keeping Adjust settings.');
 }
 if(tab==='retouch'){
  heading('Selective blur');hint('Paint directly on the photo. Erase restores only the masked blur.');
  const modes=actions([['Blur brush',()=>{brushActive=true;showPanel()}],['Erase blur',()=>{brushActive='erase';showPanel()}],['Stop painting',()=>{brushActive=false;showPanel()}]]);
  [...modes.children].forEach((b,i)=>b.classList.toggle('selected',brushActive===(i===0?true:i===1?'erase':false)));
  control('Brush size',10,100,1,brushSize,v=>brushSize=v);control('Blur intensity',10,100,1,intensity,v=>intensity=v);
  actions([['Clear blur',()=>{if(!base)return;saveHistory();const target=editTarget();const m=target?.blurMask||mask;maskRevision++;m.getContext('2d').clearRect(0,0,m.width,m.height);if(!target&&photoTransformMask)photoTransformMask=makeCanvas(photoTransformMask.width,photoTransformMask.height);if(target)target.cache=null;else if(resizeAnchor){resizeAnchor={...resizeAnchor,mask:makeCanvas(resizeAnchor.mask.width,resizeAnchor.mask.height)}}render()}]]);

 }
 if(tab==='text'){
  heading('Text');const textActions=actions([['＋ Add heading',()=>addText('Your heading',.09,'heading')],['＋ Add caption',()=>addText('Your caption',.04,'caption')],['＋ Add text',()=>addText('Your text',.05,'text')],['Remove selected',removeOverlay]]);['heading','caption','text'].forEach((k,i)=>textActions.children[i].disabled=!hasRoom(k));hint(['heading','caption','text'].map(countInfo).join(' · '));
  showLayerControls('text');
 }
 if(tab==='elements'){
  heading('Shapes & stickers');actions([['▢ Rectangle',()=>addShape('rect')],['◯ Circle',()=>addShape('circle')],['△ Triangle',()=>addShape('triangle')],['★ Star',()=>addShape('star')],['♥ Heart',()=>addShape('heart')],['➜ Arrow',()=>addShape('arrow')],['▢ Rounded',()=>addShape('rounded')],['╱ Line',()=>addShape('line')],['＋ Add photo',()=>$('overlayInput').click()]]);
  const stickers=['★','♥','✨','🔥','✓','☀','⚡','🌸','🎉','→','●','✦'];const g=actions(stickers.map(s=>[s,()=>addText(s,.10,'sticker')]),'sticker-grid');g.setAttribute('aria-label','Stickers');hint(['photo','shape','sticker'].map(countInfo).join(' · '));showLayerControls('elements');
 }
 if(tab==='layers'){heading('Overlay manager');const b=actions([['＋ Add photo overlay',()=>{if(requireRoom('photo'))$('overlayInput').click()}],['＋ Add text',()=>addText('Your text',.05,'text')]]);b.children[0].disabled=!hasRoom('photo');b.children[1].disabled=!hasRoom('text');hint(['photo','heading','caption','text'].map(countInfo).join(' · '));layerManager();}
 if(tab==='draw'){
  heading('Draw on image');hint('Choose a color and stroke width, then draw on the canvas with a mouse or finger.');
  const color=document.createElement('input');color.type='color';color.value=drawColor;color.oninput=()=>drawColor=color.value;const label=document.createElement('label');label.className='field';label.textContent='Stroke color ';label.append(color);panel.append(label);
  control('Stroke size',2,100,1,drawSize,v=>drawSize=v);control('Brush opacity',1,100,1,Math.round(drawOpacity*100),v=>drawOpacity=v/100);
  actions([[(brushActive==='draw'?'✓ ':'')+'Draw mode',()=>{brushActive=brushActive==='draw'?false:'draw';showPanel()}],['Remove last stroke',()=>{const i=overlays.findLastIndex(o=>o.type==='stroke');if(i>=0){saveHistory();overlays.splice(i,1);render()}}]]);
  showLayerControls('draw');
 }
 if(tab==='frames'){
  heading('Borders & frames');const names=['none','solid','double','dashed','polaroid','neon','rounded','shadow'];const g=actions(names.map(s=>[s.charAt(0).toUpperCase()+s.slice(1),()=>{if(!base)return;saveHistory();frame.style=s;render();showPanel()}]));[...g.children].forEach((b,i)=>b.classList.toggle('selected',names[i]===frame.style));
  control('Border width',2,150,1,frame.width,v=>{frame.width=v;render()});const color=document.createElement('input');color.type='color';color.value=frame.color;color.onfocus=()=>base&&saveHistory();color.oninput=()=>{frame.color=color.value;render()};const label=document.createElement('label');label.className='field';label.textContent='Frame color ';label.append(color);panel.append(label);
 }
 panel.scrollTop=previousScroll;
 if(tab==='export'){heading('Download');hint('PNG, JPEG and WebP at the edited canvas dimensions.');actions([['Export image',openExport],['Reset photo',resetImage]])}
}
function filterThumbnail(name){
 if(!base)return '';
 const size=110,thumb=makeCanvas(size,size),tc=thumb.getContext('2d',{willReadFrequently:true});
 const target=filterSession?.target||editTarget(),img=target?.image||base;
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,fit=Math.max(size/iw,size/ih);
 tc.drawImage(img,(size-iw*fit)/2,(size-ih*fit)/2,iw*fit,ih*fit);
 const input=tc.getImageData(0,0,size,size),out=tc.createImageData(size,size);
 const v=target?{...adjustments(),...(target.values||{})}:{...values};
 for(const [k,n] of Object.entries(presets[name]||{}))v[k]=(v[k]||0)+n;
 tone(input.data,out.data,v);tc.putImageData(out,0,0);applySpecial(thumb,name);applyDetail(thumb,v);
 return thumb.toDataURL('image/jpeg',.76);
}
function addAdjustment(k){const [name,min,max]=definitions[k],target=editTarget();control(name,min,max,k==='exposure'?.1:1,target?.values?.[k]??values[k],v=>{const current=editTarget();if(current){current.values={...current.values,[k]:v};current.cache=null}else values[k]=v;render()},definitions[k][3])}
function resetImage(){if(!source||!confirm('Reset the composition to the original photo? You can undo this.'))return;saveHistory();base=clone(source);mask=makeCanvas(base.width,base.height);photoBounds=null;selectedPhoto=null;photoResizeDrag=null;photoTransformSource=null;photoTransformMask=null;photoTransformSourceRect=null;values=adjustments();preset='original';frame={style:'none',color:'#ffffff',width:20};overlays=[];selectedOverlay=-1;selectedTextIndex=-1;resizeAnchor=null;resizePlacement=null;resizeLast=null;canvasBackground=null;resizeBackground='#ffffff';crop=null;zoom=1;syncCanvas();render();showPanel();setStatus('Original photo restored')}
// Tap a text/heading/caption on the canvas to type directly over it.
// Text updates the real layer; the textarea is a temporary editing control only.
// Text is selectable independently of the photo layer and stays crisp while resizing.
const textSelectionElement=document.createElement('div');
textSelectionElement.className='text-layer-selection';
textSelectionElement.hidden=true;
textSelectionElement.innerHTML='<div class="text-layer-frame"><span class="text-layer-size"></span>'+
 ['nw','n','ne','e','se','s','sw','w'].map(h=>
  '<span class="text-layer-handle '+h+'" data-text-handle="'+h+'" role="button" tabindex="0" aria-label="Resize text from '+h+'"></span>').join('')+'</div>';
$('dropzone').append(textSelectionElement);
const textQuickToolbar=document.createElement('div');
textQuickToolbar.className='text-quick-toolbar';
textQuickToolbar.hidden=true;
textQuickToolbar.setAttribute('role','toolbar');
textQuickToolbar.setAttribute('aria-label','Selected text shortcuts');
textQuickToolbar.innerHTML='<button type="button" data-text-action="edit" aria-label="Edit text" title="Edit text">✎<small>Edit</small></button>'+
 '<button type="button" data-text-action="duplicate" aria-label="Duplicate text" title="Duplicate text">▣<small>Copy</small></button>'+
 '<button type="button" data-text-action="delete" aria-label="Delete text" title="Delete text">⌫<small>Delete</small></button>'+
 '<button type="button" data-text-action="move" aria-label="Hold and drag to move text" title="Hold and drag to move text">✥<small>Move</small></button>';
$('dropzone').append(textQuickToolbar);
let selectedTextIndex=-1,activeTextGesture=null,textPreviewFrame=0,textPreviewBackground=null;
function positionTextSelection(preview){
 const o=overlays[selectedTextIndex],rect=preview||o&&o.type==='text'&&textLayerBounds(o);
 if(!base||!rect||crop||!o||o.type!=='text'||o.visible===false||o.locked){
  textSelectionElement.hidden=true;textQuickToolbar.hidden=true;return;
 }
 const b=canvas.getBoundingClientRect(),v=$('dropzone').getBoundingClientRect();
 if(!b.width||!b.height){textSelectionElement.hidden=true;textQuickToolbar.hidden=true;return}
 textSelectionElement.hidden=false;
 textSelectionElement.classList.toggle('compact',rect.w*b.width/base.width<90||rect.h*b.height/base.height<90);
 Object.assign(textSelectionElement.style,{
  left:(b.left-v.left+$('dropzone').scrollLeft+rect.x*b.width/base.width)+'px',
  top:(b.top-v.top+$('dropzone').scrollTop+rect.y*b.height/base.height)+'px',
  width:Math.max(1,rect.w*b.width/base.width)+'px',
  height:Math.max(1,rect.h*b.height/base.height)+'px',transform:'rotate('+(o.rotation||0)+'deg)'
 });
 textSelectionElement.querySelector('.text-layer-size').textContent=
  Math.round(rect.w)+' × '+Math.round(rect.h)+' px';
 textQuickToolbar.hidden=!inlineTextInput.hidden;
 if(!textQuickToolbar.hidden){
  const vp=$('dropzone'),w=Math.min(246,Math.max(160,vp.clientWidth-12));
  const x=b.left-v.left+vp.scrollLeft+rect.x*b.width/base.width;
  const y=b.top-v.top+vp.scrollTop+rect.y*b.height/base.height;
  const rectWidth=rect.w*b.width/base.width,rectHeight=rect.h*b.height/base.height;
  const left=clamp(x+rectWidth/2-w/2,vp.scrollLeft+6,Math.max(vp.scrollLeft+6,vp.scrollLeft+vp.clientWidth-w-6));
  const proposed=y-66>=vp.scrollTop+6?y-66:y+rectHeight+10;
  const top=clamp(proposed,vp.scrollTop+6,Math.max(vp.scrollTop+6,vp.scrollTop+vp.clientHeight-64));
  Object.assign(textQuickToolbar.style,{left:left+'px',top:top+'px',width:w+'px'});
 }
}
function selectTextLayer(i){
 selectedTextIndex=i;
 selectedOverlay=i;
 selectedPhoto=null;
 positionPhotoSelection();
 positionTextSelection();
}
function textPreviewRect(layer){
 return textLayerBounds(layer);
}
function prepareTextPreview(){if(!activeTextGesture||!base)return;++renderToken;positionGestureCanvas()}
function paintTextPreview(next){const g=activeTextGesture;if(!g||!base)return;drawQuickComposite(-1,{index:g.index,rect:next})}
function queueTextPreview(next){
 if(!activeTextGesture)return;
 activeTextGesture.next=next;
 if(textPreviewFrame)return;
 textPreviewFrame=requestAnimationFrame(()=>{
  textPreviewFrame=0;
  const g=activeTextGesture;if(!g)return;
  paintTextPreview(g.next);
  positionTextSelection(textLayerBounds({...overlays[g.index],...g.next}));
 });
}
function textGestureValues(g,e){
 const p=photoPoint(e,g.layout),angle=-(overlays[g.index].rotation||0)*Math.PI/180,rawX=p.x-g.from.x,rawY=p.y-g.from.y,dx=g.mode==='move'?rawX:rawX*Math.cos(angle)-rawY*Math.sin(angle),dy=g.mode==='move'?rawY:rawX*Math.sin(angle)+rawY*Math.cos(angle);
 const o=overlays[g.index],r=g.bounds;
 if(g.mode==='move'){
  const x=clamp(g.original.x+dx,Math.min(20,base.width*.08)-r.w,base.width-Math.min(20,base.width*.08));
  const y=clamp(g.original.y+dy,Math.min(20,base.height*.08)-r.h,base.height-Math.min(20,base.height*.08));
  return {x:Math.round(x),y:Math.round(y)};
 }
 const h=g.mode,left0=r.x,top0=r.y,right0=r.x+r.w,bottom0=r.y+r.h;
 let left=left0,right=right0,top=top0,bottom=bottom0;
 if(h.includes('w'))left=clamp(left0+dx,right0-base.width*3,right0-12);
 if(h.includes('e'))right=clamp(right0+dx,left0+12,left0+base.width*3);
 if(h.includes('n'))top=clamp(top0+dy,bottom0-base.height*3,bottom0-12);
 if(h.includes('s'))bottom=clamp(bottom0+dy,top0+12,top0+base.height*3);
 const m=textMetrics(o);
 return {x:left,y:top,scaleX:clamp((right-left)/m.w,.15,12),
  scaleY:clamp((bottom-top)/m.h,.15,12)};
}
function startTextGesture(e,i,mode='move'){
 const o=overlays[i];
 if(activeTextGesture||photoGesture||photoResizeDrag){e.preventDefault();return}
 if(!base||crop||brushActive||e.button>0||!o||o.type!=='text'||o.locked||o.visible===false)return;
 if(!inlineTextInput.hidden)closeInlineTextEditor();
 e.preventDefault();e.stopPropagation();
 selectTextLayer(i);
 const start={x:o.x,y:o.y,scaleX:o.scaleX||1,scaleY:o.scaleY||1};
 activeTextGesture={id:e.pointerId,index:i,mode,owner:e.currentTarget,layout:canvas.getBoundingClientRect(),from:pointerPosition(e),
  startClient:{x:e.clientX,y:e.clientY},bounds:textLayerBounds(o),original:start,next:start,
  moved:false,previewReady:false};
 try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}
 if(tab==='text'||tab==='layers')showPanel();
}
function moveTextGesture(e){
 const g=activeTextGesture;if(!g||g.id!==e.pointerId)return false;
 e.preventDefault();
 if(!photoLayoutMatches(g.layout)||overlays[g.index]?.type!=='text'){cancelTextInteraction();return true}
 const distance=Math.hypot(e.clientX-g.startClient.x,e.clientY-g.startClient.y);
 if(!g.moved&&distance<4)return true;
 if(!g.previewReady){g.previewReady=true;prepareTextPreview()}
 g.moved=true;
 queueTextPreview(textGestureValues(g,e));
 return true;
}
function finishTextGesture(e,cancel=false){
 const g=activeTextGesture;if(!g||g.id!==e.pointerId)return false;
 e.preventDefault();
 const o=overlays[g.index];cancel=cancel||!photoLayoutMatches(g.layout);
 const next=g.moved&&!cancel&&o?textGestureValues(g,e):null;
 if(textPreviewFrame)cancelAnimationFrame(textPreviewFrame);
 textPreviewFrame=0;activeTextGesture=null;textPreviewBackground=null;
 hideGesturePreview();
 if(next){
  saveHistory();Object.assign(o,next);
  render();positionTextSelection();setStatus(g.mode==='move'?'Text moved':'Text resized');
  if(tab==='text'||tab==='layers')showPanel();
 }else{
  canvas.style.opacity='';gestureCanvas.hidden=true;
  render();positionTextSelection();
  if(!cancel&&g.mode==='move')setStatus('Text selected · tap Edit or drag Move');
 }
 return true;
}
function cancelTextInteraction(){
 const g=activeTextGesture;if(!g)return;
 if(textPreviewFrame)cancelAnimationFrame(textPreviewFrame);
 textPreviewFrame=0;activeTextGesture=null;textPreviewBackground=null;
 hideGesturePreview();
 try{if(g.owner?.hasPointerCapture(g.id))g.owner.releasePointerCapture(g.id)}catch{}
 if(base){render();positionTextSelection()}
}
for(const owner of [canvas,textSelectionElement,textQuickToolbar])owner.addEventListener('lostpointercapture',e=>{
 if(activeTextGesture?.id===e.pointerId)cancelTextInteraction();
});
textSelectionElement.addEventListener('pointerdown',e=>{
 const handle=e.target.closest('[data-text-handle]');
 if(!handle||selectedTextIndex<0)return;
 startTextGesture(e,selectedTextIndex,handle.dataset.textHandle);
});
textSelectionElement.addEventListener('pointermove',e=>moveTextGesture(e));
textSelectionElement.addEventListener('pointerup',e=>finishTextGesture(e));
textSelectionElement.addEventListener('pointercancel',e=>finishTextGesture(e,true));
textQuickToolbar.addEventListener('pointerdown',e=>{
 if(e.target.closest('[data-text-action="move"]'))startTextGesture(e,selectedTextIndex,'move');
});
textQuickToolbar.addEventListener('pointermove',moveTextGesture);
textQuickToolbar.addEventListener('pointerup',finishTextGesture);
textQuickToolbar.addEventListener('pointercancel',e=>finishTextGesture(e,true));
textQuickToolbar.addEventListener('click',e=>{
 const action=e.target.closest('[data-text-action]')?.dataset.textAction,index=selectedTextIndex,o=overlays[index];
 if(!action||!o||o.type!=='text'||o.locked||o.visible===false||crop)return;
 if(action!=='move')cancelTextInteraction();
 if(action==='edit'){editTextInline(index);return}
 if(action==='duplicate'){
  if(!requireRoom(layerKind(o)))return;
  saveHistory();const b=canvas.getBoundingClientRect();
  const dx=Math.max(1,Math.round(18*base.width/Math.max(1,b.width)));
  const dy=Math.max(1,Math.round(18*base.height/Math.max(1,b.height)));
  overlays.push({...cloneOverlay(o),x:Math.round(o.x+dx),y:Math.round(o.y+dy)});
  selectTextLayer(overlays.length-1);render();
  if(tab==='text'||tab==='layers')showPanel();setStatus('Text duplicated');return;
 }
 if(action==='delete'){
  saveHistory();overlays.splice(index,1);selectedTextIndex=-1;selectedOverlay=-1;
  positionTextSelection();render();if(tab==='text'||tab==='layers')showPanel();setStatus('Text deleted');return;
 }
 if(action==='move')setStatus('Hold and drag Move to reposition text');
});
textQuickToolbar.addEventListener('keydown',e=>{
 if(!e.target.closest('[data-text-action="move"]'))return;
 const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key],o=overlays[selectedTextIndex];
 if(!delta||!o||o.type!=='text')return;
 e.preventDefault();saveHistory();o.x+=delta[0]*(e.shiftKey?10:1);o.y+=delta[1]*(e.shiftKey?10:1);
 render();setStatus('Text moved');
});

const inlineTextInput=document.createElement('textarea');
inlineTextInput.className='photo-inline-text-editor';
inlineTextInput.hidden=true;
inlineTextInput.setAttribute('aria-label','Edit selected photo text');
inlineTextInput.setAttribute('spellcheck','true');
$('dropzone').append(inlineTextInput);
let inlineTextIndex=-1,inlineTextOriginal='',inlineTextSaved=false,inlineTextTimer=0;
function positionInlineTextEditor(){
 if(inlineTextInput.hidden||!base)return;
 const o=overlays[inlineTextIndex];if(!o||o.type!=='text'){closeInlineTextEditor();return}
 const b=canvas.getBoundingClientRect(),v=$('dropzone').getBoundingClientRect();
 const sx=b.width/base.width,sy=b.height/base.height;
 const lines=String(inlineTextInput.value).split('\n');
 const fontSize=Math.max(16,Math.min(68,o.size*sy*(o.scaleY||1)));
 const desiredWidth=Math.max(160,Math.max(...lines.map(l=>l.length),7)*fontSize*.62*(o.scaleX||1)/(o.scaleY||1)+24);
 const width=Math.min(Math.max(140,$('dropzone').clientWidth-20),desiredWidth);
 const height=Math.min(Math.max(44,$('dropzone').clientHeight-16),Math.max(54,lines.length*fontSize*1.32+18));
 const left=clamp(b.left-v.left+$('dropzone').scrollLeft+o.x*sx,6,Math.max(6,$('dropzone').clientWidth-width-6));
 const top=clamp(b.top-v.top+$('dropzone').scrollTop+o.y*sy,6,Math.max(6,$('dropzone').clientHeight-height-6));
 Object.assign(inlineTextInput.style,{left:left+'px',top:top+'px',
  width:width+'px',height:height+'px',fontSize:fontSize+'px',
  fontFamily:o.font||'system-ui,sans-serif',fontWeight:o.weight||'bold',color:o.color||'#fff'});
}
function closeInlineTextEditor(){
 clearTimeout(inlineTextTimer);inlineTextTimer=0;
 if(inlineTextInput.hidden)return;
 inlineTextIndex=-1;inlineTextInput.hidden=true;
 if(document.activeElement===inlineTextInput)inlineTextInput.blur();
 if(base)render();
 if(tab==='text'||tab==='layers')showPanel();
}
function editTextInline(index,selectAll=false){
 const o=overlays[index];
 if(!base||!o||o.type!=='text'||o.visible===false||o.locked||crop)return;
 if(!inlineTextInput.hidden&&inlineTextIndex===index){inlineTextInput.focus({preventScroll:true});return}
 if(!inlineTextInput.hidden)closeInlineTextEditor();
 inlineTextIndex=index;inlineTextOriginal=String(o.text||'');inlineTextSaved=false;
 selectTextLayer(index);
 inlineTextInput.value=inlineTextOriginal;
 inlineTextInput.hidden=false;
 positionInlineTextEditor();positionTextSelection();
 if(tab==='text'||tab==='layers')showPanel();
 inlineTextInput.focus({preventScroll:true});
 if(selectAll)inlineTextInput.select();
 setStatus('Type to edit the selected text · tap outside to finish');
}
inlineTextInput.addEventListener('input',()=>{
 const o=overlays[inlineTextIndex];if(!o||o.type!=='text')return;
 if(!inlineTextSaved){saveHistory();inlineTextSaved=true}
 o.text=inlineTextInput.value.slice(0,1200);
 positionInlineTextEditor();
 clearTimeout(inlineTextTimer);
 inlineTextTimer=setTimeout(()=>{if(base)render()},100);
});
inlineTextInput.addEventListener('blur',()=>closeInlineTextEditor());
inlineTextInput.addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();closeInlineTextEditor()}
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();closeInlineTextEditor()}
});

function addText(text,scale,textKind='text'){if(!base||!requireRoom(textKind))return;saveHistory();overlays.push({type:'text',textKind,text,x:Math.round(base.width*.12),y:Math.round(base.height*.2),size:Math.max(20,Math.round(base.width*scale)),color:'#ffffff',opacity:1,font:'system-ui,Arial,sans-serif',weight:'bold',outlineWidth:0,outlineColor:'#111111',shadowBlur:0,visible:true,locked:false});selectedOverlay=overlays.length-1;brushActive=false;render();showPanel();if(textKind!=='sticker')editTextInline(selectedOverlay,true)}
function addShape(shape){if(!base||!requireRoom('shape'))return;saveHistory();overlays.push({type:'shape',shape,x:Math.round(base.width*.3),y:Math.round(base.height*.3),w:Math.round(base.width*.35),h:Math.round(base.height*.25),color:'#ff62ad',opacity:1,visible:true,locked:false});selectedOverlay=overlays.length-1;brushActive=false;render();showPanel()}
function removeOverlay(){if(selectedOverlay<0||!overlays[selectedOverlay]||overlays[selectedOverlay].locked)return;saveHistory();overlays.splice(selectedOverlay,1);syncLayerSelection(-1)}
function layerName(o,i){return o.name||((o.type==='text'?String(o.text).slice(0,20):o.type==='stroke'?'Drawn stroke':o.type==='shape'?o.shape:'Photo overlay')+' '+(i+1))}
function syncLayerSelection(index){
 selectedOverlay=index;selectedTextIndex=-1;selectedPhoto=null;
 const o=overlays[index];if(o?.type==='text'&&!o.locked&&o.visible!==false)selectedTextIndex=index;
 else if(o?.type==='image'&&!o.locked&&o.visible!==false)selectedPhoto={kind:'overlay',index};
 positionTextSelection();positionPhotoSelection();render();showPanel();
}
function layerManager(){
 const list=document.createElement('div');list.className='layer-list';
 for(let i=overlays.length-1;i>=0;i--){
  const o=overlays[i],row=document.createElement('div');row.className='layer-row'+(selectedOverlay===i?' selected':'')+(o.visible===false?' is-hidden':'');row.draggable=true;row.dataset.layerIndex=i;
  row.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/x-loox-layer',String(i));e.dataTransfer.effectAllowed='move'});
  row.addEventListener('dragover',e=>{e.preventDefault();row.classList.add('drop-target')});row.addEventListener('dragleave',()=>row.classList.remove('drop-target'));
  row.addEventListener('drop',e=>{e.preventDefault();const raw=e.dataTransfer.getData('text/x-loox-layer');if(!/^\d+$/.test(raw))return;const from=Number(raw);if(from===i||!overlays[from])return;saveHistory();const selected=overlays[selectedOverlay],moved=overlays.splice(from,1)[0];overlays.splice(i,0,moved);syncLayerSelection(overlays.indexOf(selected))});
  const thumb=document.createElement('canvas');thumb.width=42;thumb.height=42;thumb.className='layer-thumb';
  const tc=thumb.getContext('2d'),r=layerRect(o);
  if(o.type==='stroke'){tc.strokeStyle=o.color;tc.lineWidth=3;tc.beginPath();tc.moveTo(7,30);tc.quadraticCurveTo(14,4,34,24);tc.stroke()}
  else{const scale=Math.min(34/r.w,34/r.h);tc.translate(21,21);tc.scale(scale,scale);tc.translate(-r.x-r.w/2,-r.y-r.h/2);drawLayer(tc,{...o,visible:true,opacity:1})}
  const select=button(layerName(o,i),()=>syncLayerSelection(i));select.className='layer-select';select.title='Select '+layerName(o,i);select.setAttribute('aria-pressed',String(selectedOverlay===i));
  const visible=button('',()=>{saveHistory();o.visible=o.visible===false;syncLayerSelection(selectedOverlay)});visible.innerHTML=svgIcon('eye');visible.title=o.visible===false?'Show layer':'Hide layer';visible.setAttribute('aria-label',visible.title);visible.setAttribute('aria-pressed',String(o.visible!==false));
  const lock=button('',()=>{saveHistory();o.locked=!o.locked;syncLayerSelection(selectedOverlay)});lock.innerHTML=svgIcon(o.locked?'lock':'unlock');lock.title=o.locked?'Unlock layer':'Lock layer';lock.setAttribute('aria-label',lock.title);
  const del=button('',()=>{saveHistory();overlays.splice(i,1);syncLayerSelection(-1)});del.innerHTML=svgIcon('close');del.setAttribute('aria-label','Delete '+layerName(o,i));
  row.append(thumb,select,visible,lock,del);list.append(row);
 }
 const baseRow=button('Main photo',()=>syncLayerSelection(-1));baseRow.className='layer-base'+(selectedOverlay<0?' selected':'');baseRow.setAttribute('aria-pressed',String(selectedOverlay<0));list.append(baseRow);
 if(canvasBackground){const bg=button('Canvas background · '+canvasBackground.preset,()=>selectTab('resize'));bg.className='layer-base';list.append(bg)}panel.append(list);
 if(selectedOverlay>=0){
  const o=overlays[selectedOverlay];hint(o.locked?'Unlock this layer to edit.':'Top of the list is the front of your composition. Drag rows or use Move forward/backward.');
  const label=document.createElement('label');label.className='field';label.textContent='Layer name';const name=document.createElement('input');name.type='text';name.value=layerName(o,selectedOverlay);name.maxLength=80;name.onchange=()=>{saveHistory();o.name=name.value.trim()||undefined;showPanel()};label.append(name);panel.append(label);
  if(!o.locked&&o.visible!==false){
   const blend=document.createElement('select');blend.className='text-select';blend.setAttribute('aria-label','Layer blend mode');for(const mode of ['source-over','multiply','screen','overlay','darken','lighten','difference']){const opt=document.createElement('option');opt.value=mode;opt.textContent=mode==='source-over'?'Normal':mode[0].toUpperCase()+mode.slice(1);blend.append(opt)}blend.value=o.blendMode||'source-over';blend.onchange=()=>{saveHistory();o.blendMode=blend.value;render()};panel.append(blend);
   actions([['Center horizontally',()=>{saveHistory();const r=layerRect(o);if(o.type==='stroke'){const xs=o.points.map(p=>p.x),dx=base.width/2-(Math.min(...xs)+Math.max(...xs))/2;o.points=o.points.map(p=>({...p,x:p.x+dx}))}else o.x=(base.width-r.w)/2;render()}],['Center vertically',()=>{saveHistory();const r=layerRect(o);if(o.type==='stroke'){const ys=o.points.map(p=>p.y),dy=base.height/2-(Math.min(...ys)+Math.max(...ys))/2;o.points=o.points.map(p=>({...p,y:p.y+dy}))}else o.y=(base.height-r.h)/2;render()}]]);
   showLayerControls('layers');
  }
 }
}
function moveLayer(dir){const i=selectedOverlay,j=i+dir;if(i<0||j<0||j>=overlays.length)return;saveHistory();[overlays[i],overlays[j]]=[overlays[j],overlays[i]];syncLayerSelection(j)}
function cropFields(){
 const b=cropBounds(),fields=document.createElement('div');fields.className='crop-fields';
 const specs=[['X','x',()=>crop.x],['Y','y',()=>crop.y],['Width','w',()=>crop.w],['Height','h',()=>crop.h],['Right inset','right',()=>b.x+b.w-crop.x-crop.w],['Bottom inset','bottom',()=>b.y+b.h-crop.y-crop.h]];
 for(const [name,key,get]of specs){const label=document.createElement('label');label.textContent=name+' (px)';const input=document.createElement('input');input.type='number';input.min=['w','h'].includes(key)?'1':'0';input.value=Math.round(get());input.dataset.cropField=key;
  input.onchange=()=>{if(!crop)return;const ratio=cropRatio==='free'?0:cropRatio.split(':').map(Number).reduce((a,b)=>a/b);const next=core.editCrop(crop,b,key,input.value,ratio);if(!next){input.value=Math.round(get());return}finishCropDrag(null,true);crop=next;positionCrop();showPanel()};label.append(input);fields.append(label)}panel.append(fields)
}

function showLayerControls(kind){
 if(!overlays.length){hint('Add an element to edit its position, color and layer order.');return}
 heading('Selected layer');const chooser=document.createElement('select');chooser.className='text-select';overlays.forEach((o,i)=>{const opt=document.createElement('option');opt.value=i;opt.textContent=(i+1)+'. '+layerName(o,i);chooser.append(opt)});const placeholder=document.createElement('option');placeholder.value='-1';placeholder.textContent='Choose a layer';chooser.prepend(placeholder);chooser.value=selectedOverlay;chooser.onchange=()=>syncLayerSelection(Number(chooser.value));panel.append(chooser);
 const o=overlays[selectedOverlay];if(!o){hint('Select a layer on the canvas or from the list.');return}if(o.locked||o.visible===false){hint(o.locked?'Unlock this layer in Layers to edit it.':'Show this layer in Layers to edit it.');return}
 if(o.type==='text'){
  const label=document.createElement('label');label.className='field';label.textContent='Text';const input=document.createElement('textarea');input.value=o.text;input.rows=2;let editingSaved=false;input.onblur=()=>editingSaved=false;input.oninput=()=>{if(!editingSaved){saveHistory();editingSaved=true}o.text=input.value.slice(0,1200);render()};label.append(input);panel.append(label);
  control('Font size',10,600,1,o.size,v=>{o.size=v;render()});
  const fonts=['system-ui,Arial,sans-serif','Georgia,serif','Impact,sans-serif','monospace','Trebuchet MS,sans-serif','Arial Black,sans-serif','Times New Roman,serif','Courier New,monospace'];
  const sel=document.createElement('select');sel.className='text-select';fonts.forEach((f,i)=>{const opt=document.createElement('option');opt.value=f;opt.textContent=['Modern','Editorial serif','Impact','Mono','Rounded','Heavy','Classic','Typewriter'][i];sel.append(opt)});sel.value=o.font||fonts[0];sel.onchange=()=>{saveHistory();o.font=sel.value;render()};panel.append(sel);
  control('Outline width',0,30,1,o.outlineWidth||0,v=>{o.outlineWidth=v;render()});colorField('Outline color',o.outlineColor||'#111111',v=>{o.outlineColor=v;render()});
  control('Text shadow',0,60,1,o.shadowBlur||0,v=>{o.shadowBlur=v;render()});
  control('Letter spacing',0,40,1,o.letterSpacing||0,v=>{o.letterSpacing=v;render()});
  control('Line height',.8,3,.05,o.lineHeight||1.25,v=>{o.lineHeight=v;render()});
  actions([['Italic',()=>{saveHistory();o.italic=!o.italic;render();showPanel()}],['Underline',()=>{saveHistory();o.underline=!o.underline;render();showPanel()}]]).childNodes.forEach((b,i)=>b.setAttribute('aria-pressed',String(i?!!o.underline:!!o.italic)));
  const align=actions(['left','center','right'].map(a=>[a[0].toUpperCase()+a.slice(1)+' align',()=>{saveHistory();o.align=a;render();showPanel()}]));align.classList.add('three-actions');
  colorField('Text background color',o.textBackground||'#142033',v=>{o.textBackground=v;render()});
  actions([['Clear text background',()=>{saveHistory();o.textBackground=null;render()}]]);

  const weights=actions([['Regular',()=>{saveHistory();o.weight='normal';render();showPanel()}],['Bold',()=>{saveHistory();o.weight='bold';render();showPanel()}]]);[...weights.children].forEach((b,i)=>b.classList.toggle('selected',(o.weight||'bold')===(i?'bold':'normal')));
 }
 if(o.type==='image'){actions([['⌗ Crop photo layer',()=>beginCrop('overlay')]]);control('Photo border',0,100,1,o.borderWidth||0,v=>{o.borderWidth=v;render()});colorField('Border color',o.borderColor||'#ffffff',v=>{o.borderColor=v;render()})}
 if(o.type==='shape'||o.type==='image'){control('Width',10,base.width*2,1,o.w,v=>{o.w=v;render()});control('Height',10,base.height*2,1,o.h,v=>{o.h=v;render()})}
 if(o.type!=='image'&&o.type!=='stroke')colorField('Color',o.color,v=>{o.color=v;render()});
 control('Opacity',0,100,1,Math.round((o.opacity??1)*100),v=>{o.opacity=v/100;render()});
 if(o.type!=='stroke'){control('Rotation',-180,180,1,o.rotation||0,v=>{o.rotation=v;render()});control('Horizontal position',-base.width,base.width,1,o.x,v=>{o.x=v;render()});control('Vertical position',-base.height,base.height,1,o.y,v=>{o.y=v;render()})}
 const duplicateButtons=actions([['Move forward',()=>moveLayer(1)],['Move backward',()=>moveLayer(-1)],['Duplicate',()=>{if(!requireRoom(layerKind(o)))return;saveHistory();const copy={...cloneOverlay(o),x:(o.x||0)+20,y:(o.y||0)+20};if(copy.points)copy.points=copy.points.map(p=>({x:p.x+20,y:p.y+20}));overlays.push(copy);selectedOverlay=overlays.length-1;render();showPanel()}],['Delete layer',removeOverlay]]);duplicateButtons.children[2].disabled=!hasRoom(layerKind(o));
}
function colorField(name,value,onChange){const color=document.createElement('input');color.type='color';color.value=value;let saved=false;color.oninput=()=>{if(!saved){saveHistory();saved=true}onChange(color.value)};color.onchange=()=>saved=false;const label=document.createElement('label');label.className='field';label.textContent=name+' ';label.append(color);if(window.EyeDropper){const pick=button('Pick screen color',async()=>{try{const result=await new EyeDropper().open();saveHistory();color.value=result.sRGBHex;onChange(result.sRGBHex)}catch(e){if(e.name!=='AbortError')setStatus('Could not pick a screen color')}});pick.className='color-pick';label.append(pick)}panel.append(label)}
function setBrush(s){brushSize=s;brushActive=true;showPanel();setStatus('Blur brush active')}

// Filter selection is temporary until confirmed. Only ✓ creates undo history.
let filterSession=null,filterCategory='Natural';
const filterSheet=$('filterSheet'),filterChoices=$('filterChoices'),filterCategories=$('filterCategories');
const filterDisplayName=id=>FILTER_LABELS[id]||id.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase());
function setPreviewPreset(target,name){
 if(target){target.preset=name;target.cache=null}else preset=name;
 render();
}
function renderFilterChoices(){
 if(!filterSession)return;
 filterCategories.replaceChildren();
 for(const category of Object.keys(FILTER_GROUPS)){
  const btn=button(category,()=>{filterCategory=category;renderFilterChoices()});
  btn.className='filter-category'+(category===filterCategory?' active':'');
  btn.setAttribute('aria-pressed',String(category===filterCategory));filterCategories.append(btn);
 }
 filterChoices.replaceChildren();
 for(const name of FILTER_GROUPS[filterCategory]){
  const b=button('',()=>previewFilter(name));
  b.className='filter-choice'+(name===filterSession.choice?' active':'');
  b.setAttribute('aria-label',filterDisplayName(name)+' filter');
  b.setAttribute('aria-pressed',String(name===filterSession.choice));
  const image=document.createElement('img');image.alt='';image.draggable=false;
  image.src=filterThumbnail(name);
  const label=document.createElement('span');label.textContent=filterDisplayName(name);
  b.append(image,label);filterChoices.append(b);
 }
 filterChoices.scrollLeft=0;
 $('filterHelp').textContent=filterSession.choice==='original'?
  'Original removes the filter; Adjust settings remain.':
  'Previewing '+filterDisplayName(filterSession.choice)+' · tap ✓ to apply';
}
function previewFilter(name){
 if(!filterSession||!Object.prototype.hasOwnProperty.call(presets,name))return;
 filterSession.choice=name;
 setPreviewPreset(filterSession.target,name);
 [...filterChoices.children].forEach((b,index)=>{
  const selected=FILTER_GROUPS[filterCategory][index]===name;
  b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));
 });
 $('filterHelp').textContent=name==='original'?'Original removes the filter; Adjust settings remain.':
  'Previewing '+filterDisplayName(name)+' · tap ✓ to apply';
}
function openFilters(){
 if(!base){setStatus('Open a photo before choosing filters');triggerUpload();return}
 if(selectedOverlay>=0&&!selectedImage()){setStatus('Select a photo in Layers before filtering');return}
 const selected=selectedImage();
 if(selected&&(selected.locked||selected.visible===false)){
  setStatus('Unlock and show this photo layer before filtering');return;
 }
 if(crop){crop=null;cropTarget='canvas';cropIndex=-1;positionCrop()}
 if(!inlineTextInput.hidden)closeInlineTextEditor();
 if(sliderPreviewActive)stopQuickPreview();
 closeDrawer();
 const target=editTarget(),original=target?(target.preset||'original'):preset;
 const found=Object.keys(FILTER_GROUPS).find(c=>FILTER_GROUPS[c].includes(original));
 filterSession={target,original,choice:original,originalAmount:target?.filterAmount??filterAmount,amount:target?.filterAmount??filterAmount,returnTab:tab};
 $('filterIntensity').value=Math.round(filterSession.amount*100);$('filterIntensityValue').textContent=Math.round(filterSession.amount*100)+'%';
 filterCategory=found||'Natural';
 filterSheet.hidden=false;document.querySelector('.app').classList.add('filter-open');
 tab='filters';
 document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab==='filters'));
 showPanel();renderFilterChoices();layoutCanvas();
}
function finishFilters(apply){
 const session=filterSession;if(!session)return;
 const next=session.choice;
 // Capture the pre-preview filter for undo, then set the confirmed filter.
 if(apply&&(next!==session.original||session.amount!==session.originalAmount)){
  if(session.target){session.target.preset=session.original;session.target.cache=null}
  else preset=session.original;
  if(session.target)session.target.filterAmount=session.originalAmount;else filterAmount=session.originalAmount;
  saveHistory();
 }
 if(session.target){session.target.preset=apply?next:session.original;session.target.cache=null}
 else preset=apply?next:session.original;
 if(session.target){session.target.filterAmount=apply?session.amount:session.originalAmount;session.target.cache=null}else filterAmount=apply?session.amount:session.originalAmount;
 filterSession=null;filterSheet.hidden=true;
 document.querySelector('.app').classList.remove('filter-open');
 tab=session.returnTab==='filters'?'tools':session.returnTab;
 document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab===tab));
 showPanel();layoutCanvas();render();
 setStatus(apply?(next==='original'?'Filter removed':filterDisplayName(next)+' filter applied'):'Filter preview cancelled');
}
$('filterApply').addEventListener('click',()=>finishFilters(true));
$('filterCancel').addEventListener('click',()=>finishFilters(false));

function selectTab(t){
 cancelTextInteraction();cancelPhotoInteraction();closeViewOptions();
 if(!inlineTextInput.hidden)closeInlineTextEditor();
 if(filterSession){if(t==='filters')return;finishFilters(false)}
 if(sliderPreviewActive)stopQuickPreview();
 if(t==='filters'){openFilters();return}
 if(t==='export'){openExport();return}
 if(t==='crop'){
  if(!base){setStatus('Open a photo before cropping');triggerUpload();return}
  beginCrop('photo','crop');
 }else{
  if(tab==='crop'&&crop){finishCropDrag(null,true);crop=null;cropTarget='canvas';cropIndex=-1;positionCrop()}
  tab=t;
  document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab===t));
  brushActive=false;
  showPanel();
 }
 positionPhotoSelection();positionTextSelection();
 document.querySelector('.app').classList.remove('inspector-collapsed');$('panelToggle').setAttribute('aria-expanded','true');
 if(innerWidth<768){$('inspector').classList.add('open');document.querySelector('.app').classList.add('drawer-open');layoutCanvas()}
}
function closeViewOptions(){document.querySelector('.stage-foot').classList.remove('view-options-open');$('viewOptions').setAttribute('aria-expanded','false')}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.stage-foot'))closeViewOptions()});
$('viewOptions').addEventListener('click',()=>{const open=document.querySelector('.stage-foot').classList.toggle('view-options-open');$('viewOptions').setAttribute('aria-expanded',String(open))});
$('finishTool').addEventListener('click',()=>{if(crop)applyCrop();brushActive=false;closeInlineTextEditor();tab='tools';document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab==='tools'));showPanel();closeDrawer();positionPhotoSelection();positionTextSelection()});
function closeDrawer(){if(innerWidth>=768){document.querySelector('.app').classList.add('inspector-collapsed');$('panelToggle').setAttribute('aria-expanded','false')}else $('panelToggle').setAttribute('aria-expanded','false');$('inspector').classList.remove('open');document.querySelector('.app').classList.remove('drawer-open');layoutCanvas()}
function transform(draw,w,h){if(!base)return;saveHistory();resizeAnchor=null;resizePlacement=null;resizeLast=null;for(const name of ['base','mask']){const old=name==='base'?base:mask,n=makeCanvas(w,h),c=n.getContext('2d');draw(c,old);if(name==='base')base=n;else mask=n}crop=null;photoBounds=null;photoTransformSource=null;photoTransformMask=null;photoTransformSourceRect=null;syncCanvas();render();setStatus('Transform applied')}
// Presets change the CANVAS and its independent background, never flatten color
// into the photo. Original photo pixels are retained for any subsequent preset.
function resizeTo(w,h,presetName='Custom size'){
 if(!base)return;
 w=Math.round(w);h=Math.round(h);
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w>8000||h>8000||w*h>24000000){
  setStatus('Choose dimensions from 1 to 8000 px and under 24 megapixels');return;
 }
 const key=[w,h,resizeMode,presetName].join('|');
 if(resizeLast===key&&base.width===w&&base.height===h&&canvasBackground){
  setStatus(presetName+' is already applied');return;
 }
 // Capture the unpadded photo ONCE, before replacing the previous preset.
 // If a photo has been independently resized/cropped, capture its actual pixels.
 saveHistory();
 if(!resizeAnchor){
  const bounds=photoBounds||{x:0,y:0,w:base.width,h:base.height};
  let original,srcMask;
  if(photoTransformSource&&photoTransformSourceRect){
   const r=photoTransformSourceRect;
   original=makeCanvas(Math.max(1,Math.round(r.w)),Math.max(1,Math.round(r.h)));
   srcMask=makeCanvas(original.width,original.height);
   original.getContext('2d').drawImage(photoTransformSource,r.x,r.y,r.w,r.h,0,0,original.width,original.height);
   srcMask.getContext('2d').drawImage(photoTransformMask,r.x,r.y,r.w,r.h,0,0,srcMask.width,srcMask.height);
  }else{
   original=makeCanvas(Math.max(1,Math.round(bounds.w)),Math.max(1,Math.round(bounds.h)));
   srcMask=makeCanvas(original.width,original.height);
   original.getContext('2d').drawImage(base,bounds.x,bounds.y,bounds.w,bounds.h,0,0,original.width,original.height);
   srcMask.getContext('2d').drawImage(mask,bounds.x,bounds.y,bounds.w,bounds.h,0,0,srcMask.width,srcMask.height);
  }
  resizeAnchor={base:original,mask:srcMask};
  resizePlacement={scale:1,dx:bounds.x,dy:bounds.y};
 }
 const original=resizeAnchor.base,srcMask=resizeAnchor.mask;
 const old=resizePlacement||{scale:1,dx:0,dy:0};
 const scale=resizeMode==='fill'?
  Math.max(w/original.width,h/original.height):
  Math.min(w/original.width,h/original.height);
 const drawW=original.width*scale,drawH=original.height*scale;
 const dx=(w-drawW)/2,dy=(h-drawH)/2;
 // Transparent photo layer: the canvas preset color is displayed behind it.
 const newBase=makeCanvas(w,h),bc=newBase.getContext('2d');
 bc.imageSmoothingEnabled=true;bc.imageSmoothingQuality='high';
 bc.drawImage(original,dx,dy,drawW,drawH);
 const newMask=makeCanvas(w,h),mc=newMask.getContext('2d');
 mc.imageSmoothingEnabled=true;mc.imageSmoothingQuality='high';
 mc.drawImage(srcMask,dx,dy,drawW,drawH);
 const factor=scale/old.scale;
 overlays=overlays.map(o=>{
  const n={...o,x:((o.x??0)-old.dx)*factor+dx,y:((o.y??0)-old.dy)*factor+dy};
  if(o.w!==undefined)n.w=o.w*factor;
  if(o.h!==undefined)n.h=o.h*factor;
  if(o.size!==undefined)n.size=o.size*factor;
  if(o.points)n.points=o.points.map(p=>({x:(p.x-old.dx)*factor+dx,y:(p.y-old.dy)*factor+dy}));
  return n;
 });
 frame.width=Math.max(1,Math.round(frame.width*factor));
 base=newBase;mask=newMask;
 // Exactly one background exists at a time. Switching the preset replaces its
 // geometry/name; the chosen color remains editable, not baked into the image.
 canvasBackground={color:canvasBackground?.color||resizeBackground,preset:presetName};
 resizeBackground=canvasBackground.color;
 resizePlacement={scale,dx,dy};resizeLast=key;
 photoBounds={x:dx,y:dy,w:drawW,h:drawH};
 photoTransformSource=original;photoTransformMask=srcMask;
 photoTransformSourceRect={x:0,y:0,w:original.width,h:original.height};
 selectedPhoto=null;selectedOverlay=-1;
 crop=null;zoom=1;syncCanvas();render();showPanel();
 setStatus(presetName+' · '+w+' × '+h+' · background and photo are separate');
}
function rotate(dir){
 if(!base)return;const w=base.width,h=base.height;
 const next=overlays.map(o=>core.rotateLayer(o,dir,w,h,layerRect(o)));
 transform((c,old)=>{c.translate(dir>0?old.height:0,dir>0?0:old.width);c.rotate(dir*Math.PI/2);c.drawImage(old,0,0)},h,w);
 overlays=next;selectedPhoto=null;selectedTextIndex=-1;showPanel();render();
}
function flip(horizontal){
 if(!base)return;const next=overlays.map(o=>core.flipLayer(o,horizontal,base.width,base.height,layerRect(o)));
 transform((c,old)=>{c.translate(horizontal?old.width:0,horizontal?0:old.height);c.scale(horizontal?-1:1,horizontal?1:-1);c.drawImage(old,0,0)},base.width,base.height);
 overlays=next;selectedPhoto=null;selectedTextIndex=-1;showPanel();render();
}
function beginCrop(target='canvas',panelTab='tools'){
 if(!base)return;cancelTextInteraction();cancelPhotoInteraction();finishCropDrag(null,true);viewPointers.clear();panDrag=null;viewPinch=null;setViewMode('select');if(!inlineTextInput.hidden)closeInlineTextEditor();selectedTextIndex=-1;positionTextSelection();brushActive=false;selectedPhoto=null;positionPhotoSelection();cropTarget=target==='overlay'&&selectedImage()&&!selectedImage().locked&&selectedImage().visible!==false?'overlay':target==='photo'?'photo':'canvas';
 cropIndex=cropTarget==='overlay'?selectedOverlay:-1;cropRatio='free';
 const b=cropBounds();if(!b){crop=null;positionCrop();setStatus('Move the photo onto the canvas before cropping.');return}crop={...b};
 positionCrop();tab=panelTab;document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab===panelTab));showPanel();setStatus('Drag inside the crop or its handles; outside clicks are ignored');
}
function setCropRatio(ratio){
 if(!crop||!base)return;finishCropDrag(null,true);cropRatio=ratio;
 if(ratio!=='free'){const b=cropBounds(),[a,d]=ratio.split(':').map(Number);let w=Math.min(b.w,b.h*a/d),h=w*d/a;if(h>b.h){h=b.h;w=h*a/d}crop={x:Math.round(b.x+(b.w-w)/2),y:Math.round(b.y+(b.h-h)/2),w:Math.max(1,Math.round(w)),h:Math.max(1,Math.round(h))}}
 positionCrop();showPanel();
}
function applyCrop(){
 if(!crop||!base)return;finishCropDrag(null,false);const b=cropBounds(),x=Math.round(clamp(crop.x,b.x,b.x+b.w-1)),y=Math.round(clamp(crop.y,b.y,b.y+b.h-1));
 const w=Math.max(1,Math.round(Math.min(crop.w,b.x+b.w-x))),h=Math.max(1,Math.round(Math.min(crop.h,b.y+b.h-y))),r={x,y,w,h};
 if(cropTarget==='overlay'){
  const o=overlays[cropIndex];if(!o?.image)return;const edited=cropPhoto(o,r);if(!edited){setStatus('Crop does not overlap photo layer');return}
  saveHistory();overlays[cropIndex]=edited;selectedOverlay=cropIndex;crop=null;cropTarget='canvas';cropIndex=-1;positionCrop();render();showPanel();setStatus('Photo overlay cropped');return;
 }
 if(cropTarget==='photo'){
  // Preserve the high-resolution source region when cropping an already resized photo.
  const previous=photoBounds||{x:0,y:0,w:base.width,h:base.height};
  const src=photoTransformSourceRect&&photoTransformSource
   ?{x:photoTransformSourceRect.x+(x-previous.x)/previous.w*photoTransformSourceRect.w,
     y:photoTransformSourceRect.y+(y-previous.y)/previous.h*photoTransformSourceRect.h,
     w:w/previous.w*photoTransformSourceRect.w,h:h/previous.h*photoTransformSourceRect.h}:null;
  saveHistory();
  const cropped=makeCanvas(base.width,base.height),croppedMask=makeCanvas(mask.width,mask.height);
  if(src){
   cropped.getContext('2d').drawImage(photoTransformSource,src.x,src.y,src.w,src.h,x,y,w,h);
   croppedMask.getContext('2d').drawImage(photoTransformMask,src.x,src.y,src.w,src.h,x,y,w,h);
   photoTransformSourceRect=src;
  }else{
   cropped.getContext('2d').drawImage(base,x,y,w,h,x,y,w,h);
   croppedMask.getContext('2d').drawImage(mask,x,y,w,h,x,y,w,h);
  }
  base=cropped;mask=croppedMask;photoBounds={...r};
  resizeAnchor=null;resizePlacement=null;resizeLast=null;
  crop=null;cropTarget='canvas';cropIndex=-1;positionCrop();render();showPanel();
  setStatus('Main photo cropped · canvas and overlays preserved');return;
 }
 saveHistory();const newBase=makeCanvas(w,h),newMask=makeCanvas(w,h);newBase.getContext('2d').drawImage(base,x,y,w,h,0,0,w,h);newMask.getContext('2d').drawImage(mask,x,y,w,h,0,0,w,h);
 const previousSelected=selectedOverlay,next=[];let nextSelected=-1;
 overlays.forEach((o,i)=>{let layer;if(o.type==='image')layer={...o,x:o.x-x,y:o.y-y};else if(o.type==='stroke'){layer=cloneOverlay(o);layer.points=(o.points||[]).map(p=>({x:p.x-x,y:p.y-y}))}else layer={...o,x:(o.x||0)-x,y:(o.y||0)-y};
 if(layer){if(i===previousSelected)nextSelected=next.length;next.push(layer)}});
 base=newBase;mask=newMask;overlays=next;selectedOverlay=nextSelected;
 if(photoBounds){
  const previous=photoBounds,px=Math.max(previous.x,x),py=Math.max(previous.y,y),pr=Math.min(previous.x+previous.w,x+w),pb=Math.min(previous.y+previous.h,y+h);
  if(pr>px&&pb>py){
   if(photoTransformSourceRect){
    const src=photoTransformSourceRect;
    photoTransformSourceRect={x:src.x+(px-previous.x)/previous.w*src.w,y:src.y+(py-previous.y)/previous.h*src.h,w:(pr-px)/previous.w*src.w,h:(pb-py)/previous.h*src.h};
   }
   photoBounds={x:px-x,y:py-y,w:pr-px,h:pb-py};
  }else{photoBounds=null;photoTransformSource=null;photoTransformMask=null;photoTransformSourceRect=null}
 }else{photoTransformSource=null;photoTransformMask=null;photoTransformSourceRect=null}
 resizeAnchor=null;resizePlacement=null;resizeLast=null;crop=null;cropTarget='canvas';cropIndex=-1;syncCanvas();render();showPanel();setStatus('Canvas and photo overlays cropped');
}
function pointerPosition(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*base.width/r.width,y:(e.clientY-r.top)*base.height/r.height}}
let painting=false,lastPoint=null,activeStroke=null,activePaintTarget=null,paintPointerId=null;
let strokePreviewFrame=0,strokeBackground=null,strokeFrameOverlay=null;
function startStrokePreview(){
 ++renderToken;positionGestureCanvas();
 const width=gestureCanvas.width,height=gestureCanvas.height;
 const scaled=image=>{const out=makeCanvas(width,height);out.getContext('2d').drawImage(image,0,0,width,height);return out};
 strokeBackground=scaled(compose({skipLayer:selectedOverlay,drawFrame:false}));
 strokeFrameOverlay=frame.style==='none'?null:scaled(compose({skipBase:true,fromLayer:overlays.length}));
 canvas.style.opacity='0';gestureCanvas.hidden=false;queueStrokePreview();
}
function queueStrokePreview(){
 if(strokePreviewFrame||!painting||!activeStroke)return;
 strokePreviewFrame=requestAnimationFrame(()=>{
  strokePreviewFrame=0;if(!painting||!activeStroke||!strokeBackground)return;
  const c=gestureContext;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,gestureCanvas.width,gestureCanvas.height);c.drawImage(strokeBackground,0,0);
  c.save();c.scale(gestureCanvas.width/base.width,gestureCanvas.height/base.height);drawLayer(c,activeStroke);c.restore();
  if(strokeFrameOverlay)c.drawImage(strokeFrameOverlay,0,0);
 });
}
function appendStrokePoint(e){
 const p=pointerPosition(e),last=activeStroke.points.at(-1);
 if(!last||Math.hypot(p.x-last.x,p.y-last.y)>.15)activeStroke.points.push(p);
}
function clearStrokePreview(){if(strokePreviewFrame)cancelAnimationFrame(strokePreviewFrame);strokePreviewFrame=0;strokeBackground=null;strokeFrameOverlay=null}

// Retouch shares the bounded brush-preview path: cache tone/blur once per stroke,
// update only the mask while moving, and process native pixels on release.
let retouchPreview=null,retouchPreviewFrame=0;
function startRetouchPreview(){
 ++renderToken;positionGestureCanvas();
 const target=activePaintTarget,image=target?.image||base,m=target?.blurMask||mask;
 const iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height,scale=Math.min(1,640/Math.max(iw,ih));
 const w=Math.max(1,Math.round(iw*scale)),h=Math.max(1,Math.round(ih*scale));
 const small=makeCanvas(w,h),c=small.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0,w,h);
 const v=target?{...adjustments(),...(target.values||{})}:effective();
 const name=target?(target.preset||'original'):preset,amount=target?(target.filterAmount??1):filterAmount;
 if(target)for(const [key,n]of Object.entries(presets[name]||{}))v[key]+=n*amount;
 const input=c.getImageData(0,0,w,h),clean=c.createImageData(w,h);tone(input.data,clean.data,v);c.putImageData(clean,0,0);
 const blurred=makeCanvas(w,h),bc=blurred.getContext('2d',{willReadFrequently:true});
 const radius=Math.max(12,Math.round(Math.min(iw,ih)*(target ? .025 : .018)))*scale;
 bc.filter='blur('+radius+'px)';bc.drawImage(small,0,0);bc.filter='none';
 const previewMask=makeCanvas(w,h);previewMask.getContext('2d',{willReadFrequently:true}).drawImage(m,0,0,w,h);
 const downsample=img=>{const out=makeCanvas(gestureCanvas.width,gestureCanvas.height);out.getContext('2d').drawImage(img,0,0,out.width,out.height);return out};
 retouchPreview={target,image:small,mask:previewMask,clean:clean.data,blurred:bc.getImageData(0,0,w,h).data,output:c.createImageData(w,h),values:v,name,amount,sx:w/m.width,sy:h/m.height,
  under:target?downsample(compose({toLayer:overlays.indexOf(target),drawFrame:false})):null,
  frame:frame.style==='none'?null:downsample(compose({skipBase:true,fromLayer:overlays.length}))};
 canvas.style.opacity='0';gestureCanvas.hidden=false;
}
function queueRetouchPreview(){
 if(retouchPreviewFrame||!painting||!retouchPreview)return;
 retouchPreviewFrame=requestAnimationFrame(()=>{
  retouchPreviewFrame=0;const p=retouchPreview;if(!p||!painting)return;
  const alpha=p.mask.getContext('2d',{willReadFrequently:true}).getImageData(0,0,p.mask.width,p.mask.height).data,d=p.output.data;
  d.set(p.clean);
  for(let i=0;i<d.length;i+=4){const mix=alpha[i+3]/255;for(let j=0;j<3;j++)d[i+j]=p.clean[i+j]*(1-mix)+p.blurred[i+j]*mix}
  p.image.getContext('2d').putImageData(p.output,0,0);applySpecial(p.image,p.name,p.amount);applyDetail(p.image,p.values);
  const c=gestureContext;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,gestureCanvas.width,gestureCanvas.height);
  if(p.under)c.drawImage(p.under,0,0);
  else c.drawImage(p.image,0,0,gestureCanvas.width,gestureCanvas.height);
  c.save();c.scale(gestureCanvas.width/base.width,gestureCanvas.height/base.height);
  const index=p.target?overlays.indexOf(p.target):-1;
  for(let i=Math.max(0,index);i<overlays.length;i++)drawLayer(c,i===index?{...overlays[i],cache:p.image}:overlays[i]);
  c.restore();if(p.frame)c.drawImage(p.frame,0,0);
 });
}
function clearRetouchPreview(){if(retouchPreviewFrame)cancelAnimationFrame(retouchPreviewFrame);retouchPreviewFrame=0;retouchPreview=null}
function stampBlurMask(c,from,to,size,erase,opacity){
 c.lineCap='round';c.lineJoin='round';c.lineWidth=size;c.globalCompositeOperation=erase?'destination-out':'source-over';
 c.strokeStyle='rgba(255,255,255,'+opacity+')';c.fillStyle=c.strokeStyle;
 c.beginPath();c.moveTo(from?.x??to.x,from?.y??to.y);c.lineTo(to.x,to.y);c.stroke();
 c.beginPath();c.arc(to.x,to.y,size/2,0,Math.PI*2);c.fill();c.globalCompositeOperation='source-over';
}

function hitOverlay(p,imagesOnly=false){
 for(let i=overlays.length-1;i>=0;i--){const o=overlays[i];if(o.visible===false||o.locked||o.type==='stroke'||(imagesOnly&&o.type!=='image'))continue;
 const rect=o.type==='text'?textLayerBounds(o):
  {x:o.x,y:o.y,w:o.w||String(o.text||'').length*o.size*.65,h:o.h||o.size*1.3};
 const point=core.localPoint(p,o,rect);if(point.x>=rect.x&&point.x<=rect.x+rect.w&&point.y>=rect.y&&point.y<=rect.y+rect.h)return i}
 return -1
}
function paint(p){
 maskRevision++;
 const target=activePaintTarget,m=target?.blurMask||mask;
 const local=target?core.localPoint(p,target,layerRect(target)):p;
 if(target&&(local.x<target.x||local.x>target.x+target.w||local.y<target.y||local.y>target.y+target.h)){lastPoint=null;return}
 const q=target?{x:(local.x-target.x)*m.width/target.w,y:(local.y-target.y)*m.height/target.h}:p;
 const scale=canvas.width/Math.max(1,canvas.getBoundingClientRect().width),s=Math.max(3,brushSize*scale*(target?m.width/base.width*base.width/target.w:1));
 const erase=brushActive==='erase',opacity=intensity/100;
 stampBlurMask(m.getContext('2d'),lastPoint,q,s,erase,opacity);
 if(retouchPreview){const p=retouchPreview;stampBlurMask(p.mask.getContext('2d'),lastPoint?{x:lastPoint.x*p.sx,y:lastPoint.y*p.sy}:null,{x:q.x*p.sx,y:q.y*p.sy},s*p.sx,erase,opacity)}
 if(!target&&resizeAnchor&&resizePlacement){
  const r=resizePlacement,a={x:(q.x-r.dx)/r.scale,y:(q.y-r.dy)/r.scale},b=lastPoint?{x:(lastPoint.x-r.dx)/r.scale,y:(lastPoint.y-r.dy)/r.scale}:null;
  stampBlurMask(resizeAnchor.mask.getContext('2d'),b,a,s/r.scale,erase,opacity);
 }
 lastPoint=q;if(target)target.cache=null;
}
// Drag shapes/elements at display resolution. Commit once on release.
let overlayDragFrame=0,overlayDragBackground=null;
function startOverlayDrag(e,index,p){
 ++renderToken; // Drop a pending expensive render before starting the object preview.
 const o=overlays[index];if(!o||o.locked||o.visible===false)return false;
 e.preventDefault();
 overlayDrag={id:e.pointerId,index,dx:p.x-o.x,dy:p.y-o.y,
  origin:{x:o.x,y:o.y},next:{x:o.x,y:o.y},moved:false};
 try{canvas.setPointerCapture(e.pointerId)}catch{}
 positionPhotoSelection();
 return true;
}
function paintOverlayDrag(){if(overlayDrag&&base)drawQuickComposite(-1,{index:overlayDrag.index,rect:overlayDrag.next})}
function progressOverlayDrag(e){
 const g=overlayDrag;if(!g||e.pointerId!==g.id||!base)return false;
 e.preventDefault();const p=pointerPosition(e),o=overlays[g.index];if(!o)return true;
 g.next={x:Math.round(clamp(p.x-g.dx,Math.min(16,base.width*.05)-(o.w||0),base.width-12)),
  y:Math.round(clamp(p.y-g.dy,Math.min(16,base.height*.05)-(o.h||0),base.height-12))};
 const snapped=core.snapCenter({...g.next,w:o.w,h:o.h},base.width,base.height,photoSnapTolerance());g.next={x:snapped.rect.x,y:snapped.rect.y};positionSmartGuides({...snapped.rect});
 g.moved=g.moved||Math.abs(g.next.x-g.origin.x)>2||Math.abs(g.next.y-g.origin.y)>2;
 if(!g.moved)return true;
 if(!overlayDragFrame)overlayDragFrame=requestAnimationFrame(()=>{overlayDragFrame=0;paintOverlayDrag()});
 return true;
}
function finishOverlayDrag(e,cancel=false){
 const g=overlayDrag;if(!g||e.pointerId!==g.id)return false;
 if(overlayDragFrame)cancelAnimationFrame(overlayDragFrame);
 overlayDragFrame=0;overlayDrag=null;overlayDragBackground=null;
 hideGesturePreview();
 quickPreviewBase=null;quickPreviewPixels=null;quickPreviewTone=null;
 const o=overlays[g.index];
 if(!cancel&&g.moved&&o){saveHistory();Object.assign(o,g.next);render();setStatus('Element moved')}
 else{hideGesturePreview();if(g.moved)render()}
 return true;
}

canvas.addEventListener('pointerdown',e=>{
 if(activeTextGesture||photoResizeDrag){e.preventDefault();return}
 if(!base)return;const p=pointerPosition(e);
 if(viewMode==='pan')return;
 if(crop){e.preventDefault();return}
 if(!brushActive&&!activePhotoPointers.size){
  const candidate=hitOverlay(p,false);
  if(candidate>=0&&overlays[candidate]?.type==='text'){
   startTextGesture(e,candidate);return;
  }
 }
 if(e.pointerType==='touch'&&activePhotoPointers.size&&selectedPhoto&&!brushActive){
  startPhotoPointer(e,true);return;
 }
 const hit=hitOverlay(p,!!brushActive);
 if(selectedTextIndex>=0){selectedTextIndex=-1;positionTextSelection()}
 const paintSelection=selectedOverlay;
 const previous=selectedOverlay,oldPhoto=selectedPhoto?selectedPhoto.kind+':'+(selectedPhoto.index??-1):'';
 if(!brushActive)selectedOverlay=hit;
 if(!brushActive){
  const picked=hit>=0&&overlays[hit]?.type==='image'&&!overlays[hit].locked?{kind:'overlay',index:hit}:hit<0&&basePixelAt(p)?{kind:'base'}:null;
  selectedPhoto=picked;
  positionPhotoSelection();
 }
 const nextPhoto=selectedPhoto?selectedPhoto.kind+':'+(selectedPhoto.index??-1):'';
 if(!brushActive&&(previous!==hit||oldPhoto!==nextPhoto)){render();showPanel()}
 if(!brushActive&&selectedPhoto){
  startPhotoPointer(e);return;
 }
 if(hit>=0&&!brushActive&&overlays[hit]?.type==='shape'){startOverlayDrag(e,hit,p);return}
 if(!brushActive)return;
 e.preventDefault();if(painting||e.button>0)return;if(brushActive==='draw'&&!requireRoom('drawing'))return;saveHistory();painting=true;paintPointerId=e.pointerId;lastPoint=null;try{canvas.setPointerCapture(e.pointerId)}catch{};
 if(brushActive==='draw'){activeStroke={type:'stroke',points:[p],size:drawSize*base.width/Math.max(1,canvas.getBoundingClientRect().width),color:drawColor,opacity:drawOpacity,visible:true,locked:false};overlays.push(activeStroke);selectedOverlay=overlays.length-1;selectedPhoto=null;selectedTextIndex=-1;positionPhotoSelection();positionTextSelection();startStrokePreview()}
 else{activePaintTarget=paintSelection>=0?overlays[paintSelection]:null;if(activePaintTarget&&(activePaintTarget.type!=='image'||activePaintTarget.locked||activePaintTarget.visible===false)){painting=false;history.pop();updateHistory();return}if(!activePaintTarget&&resizeAnchor)resizeAnchor={...resizeAnchor,mask:clone(resizeAnchor.mask)};startRetouchPreview();paint(p)}
 render();
});
canvas.addEventListener('pointermove',e=>{
 if(moveTextGesture(e))return;
 if(activePhotoPointers.has(e.pointerId)){
  activePhotoPointers.set(e.pointerId,{clientX:e.clientX,clientY:e.clientY});
  e.preventDefault();progressPhotoGesture();return;
 }
 if(progressOverlayDrag(e))return;
 if(!painting||!base||e.pointerId!==paintPointerId)return;e.preventDefault();if(activeStroke){const samples=e.getCoalescedEvents?.()||[];for(const sample of samples.length?samples:[e])appendStrokePoint(sample);queueStrokePreview()}else{const samples=e.getCoalescedEvents?.()||[];for(const sample of samples.length?samples:[e])paint(pointerPosition(sample));queueRetouchPreview()}
});
const endPaint=e=>{
 if(finishTextGesture(e,e.type==='pointercancel'))return;if(finishPhotoPointer(e))return;if(finishOverlayDrag(e,e.type==='pointercancel'))return;
 if(!painting||e.pointerId!==paintPointerId)return;
 const cancelled=e.type==='pointercancel';if(!cancelled){if(activeStroke)appendStrokePoint(e);else paint(pointerPosition(e))}
 if(!activeStroke&&!activePaintTarget&&photoTransformSource&&photoTransformMask&&photoBounds&&photoTransformSourceRect){const nextMask=clone(photoTransformMask),r=photoTransformSourceRect,b=photoBounds,mc=nextMask.getContext('2d');mc.clearRect(r.x,r.y,r.w,r.h);mc.drawImage(mask,b.x,b.y,b.w,b.h,r.x,r.y,r.w,r.h);photoTransformMask=nextMask}
 painting=false;paintPointerId=null;activeStroke=null;activePaintTarget=null;lastPoint=null;clearStrokePreview();clearRetouchPreview();
 if(cancelled){const previous=history.pop();if(previous)restore(previous);setStatus('Stroke cancelled');return}
 render();if(tab==='draw'||tab==='layers')showPanel();setStatus('Edit applied');
};
canvas.addEventListener('pointerup',endPaint);canvas.addEventListener('pointercancel',endPaint);
canvas.addEventListener('lostpointercapture',e=>{if(activePhotoPointers.has(e.pointerId))cancelPhotoInteraction();if(painting&&e.pointerId===paintPointerId)endPaint({...e,pointerId:e.pointerId,type:'pointercancel'})});
$('cropBox').addEventListener('pointerdown',e=>{
 if(!crop||!base||drag||e.button!==0)return;
 e.preventDefault();e.stopPropagation();const layout=canvas.getBoundingClientRect(),p=pointerPosition(e),b=cropBounds(),r={x:(crop.x-b.x)/b.w,y:(crop.y-b.y)/b.h,w:crop.w/b.w,h:crop.h/b.h},from={x:(p.x-b.x)/b.w,y:(p.y-b.y)/b.h};
 const mode=window.LOOXCrop.hit(r,from.x,from.y,layout.width*b.w/base.width,layout.height*b.h/base.height,{radius:e.pointerType==='touch'?18:12})||e.target.dataset.handle||'move';
 drag={pointerId:e.pointerId,pointerType:e.pointerType,mode,from,start:r,original:{...crop},bounds:{...b},layout:{left:layout.left,top:layout.top,width:layout.width,height:layout.height}};
 $('cropBox').setPointerCapture(e.pointerId)
});
// Move only the overlay during a crop gesture; keep the photo pixels unchanged.
let cropMoveFrame=0,queuedCropPointer=null;
function applyPendingCropPointer(){
 if(!queuedCropPointer||!drag||!crop||!base)return true;
 const r=canvas.getBoundingClientRect(),initial=drag.layout;if(['left','top','width','height'].some(key=>Math.abs(r[key]-initial[key])>1))return false;
 const b=drag.bounds,p={x:(queuedCropPointer.clientX-initial.left)*base.width/initial.width,y:(queuedCropPointer.clientY-initial.top)*base.height/initial.height};
 const ratio=cropRatio==='free'?0:Number(cropRatio.split(':')[0])/Number(cropRatio.split(':')[1]);
 const next=window.LOOXCrop.drag(drag.start,drag.mode,drag.from,{x:(p.x-b.x)/b.w,y:(p.y-b.y)/b.h},initial.width*b.w/base.width,initial.height*b.h/base.height,ratio,{minPixels:drag.pointerType==='touch'?40:16});
 crop={x:b.x+next.x*b.w,y:b.y+next.y*b.h,w:next.w*b.w,h:next.h*b.h};positionCrop();return true;
}
$('cropBox').addEventListener('pointermove',e=>{
 if(!drag||!crop||e.pointerId!==drag.pointerId)return;e.preventDefault();queuedCropPointer={clientX:e.clientX,clientY:e.clientY};if(cropMoveFrame)return;
 cropMoveFrame=requestAnimationFrame(()=>{cropMoveFrame=0;if(!applyPendingCropPointer())finishCropDrag(null,true);queuedCropPointer=null});
});
function finishCropDrag(e,cancel=false){
 if(!drag||e&&e.pointerId!==drag.pointerId)return;
 if(cropMoveFrame)cancelAnimationFrame(cropMoveFrame);cropMoveFrame=0;
 if(!cancel){if(e)queuedCropPointer={clientX:e.clientX,clientY:e.clientY};if(!applyPendingCropPointer())cancel=true}
 const previous=drag,box=$('cropBox');queuedCropPointer=null;drag=null;if(cancel&&crop)crop={...previous.original};
 try{if(box.hasPointerCapture(previous.pointerId))box.releasePointerCapture(previous.pointerId)}catch{}
 positionCrop();if(crop)showPanel();
}
$('cropBox').addEventListener('pointerup',e=>finishCropDrag(e));
$('cropBox').addEventListener('pointercancel',e=>finishCropDrag(e,true));
$('cropBox').addEventListener('lostpointercapture',e=>finishCropDrag(e,true));
$('cropBox').addEventListener('keydown',e=>{const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!move||!crop)return;e.preventDefault();const step=e.shiftKey?10:1;const b=cropBounds();crop.x=clamp(crop.x+move[0]*step,b.x,b.x+b.w-crop.w);crop.y=clamp(crop.y+move[1]*step,b.y,b.y+b.h-crop.h);positionCrop();showPanel()});
let exportPreview=null,exportPreviewKey='',exportTimer=0,exportToken=0;
const fileSizeLabel=bytes=>bytes>=1048576?(bytes/1048576).toFixed(2)+' MB':(bytes/1024).toFixed(1)+' KB';
function exportSettings(){return [$('format').value,$('quality').value,$('exportSize').value,$('customExportWidth').value,$('customExportHeight').value,documentVersion].join('|')}
function outputCanvas(type){
 const composed=compose({includeBackground:true}),edge=$('exportSize').value;let w=composed.width,h=composed.height;
 ({w,h}=core.outputSize(w,h,edge,$('customExportWidth').value,$('customExportHeight').value));
 const out=makeCanvas(w,h),c=out.getContext('2d');c.imageSmoothingQuality='high';
 if(type==='image/jpeg'){c.fillStyle='#ffffff';c.fillRect(0,0,w,h)}
 c.drawImage(composed,0,0,w,h);return out
}
function prepareExport(){
 if(!base||!$('exportDialog').open)return;
 clearTimeout(exportTimer);const token=++exportToken,key=exportSettings();exportPreview=null;
 $('exportFileSize').textContent='File size: calculating…';$('download').disabled=true;
 exportTimer=setTimeout(()=>{try{const type=$('format').value,q=Number($('quality').value)/100,out=outputCanvas(type);$('exportInfo').textContent=out.width+' × '+out.height+' px · '+(type==='image/png'?'PNG is lossless; quality has no effect.':'Quality changes compression and file size.');
 out.toBlob(blob=>{if(token!==exportToken)return;exportPreview=blob;exportPreviewKey=key;$('download').disabled=!blob;$('exportFileSize').textContent=blob?'File size: '+fileSizeLabel(blob.size):'File size: unavailable';},type,q)}
 catch(e){if(token===exportToken){$('exportInfo').textContent=e.message||'Could not prepare this image.';$('exportFileSize').textContent='File size: preview unavailable';$('download').disabled=true}}},180)
}
function openExport(){if(!inlineTextInput.hidden)closeInlineTextEditor();if(!base){setStatus('Open an image first');triggerUpload();return}if(filterSession)finishFilters(true);if(innerWidth<768)closeDrawer();$('exportFilename').value=filename+'-loox';$('customExportWidth').value=base.width;$('customExportHeight').value=base.height;$('quality').disabled=$('format').value==='image/png';if(!$('exportDialog').open)$('exportDialog').showModal();prepareExport()}
function download(){
 if(!base||busy)return;busy=true;const b=$('download');b.disabled=true;b.textContent='Preparing image…';
 const type=$('format').value,key=exportSettings();
 if(exportPreview&&exportPreviewKey===key){finishBlob(exportPreview,type);return}
 try{outputCanvas(type).toBlob(blob=>finishBlob(blob,type),type,Number($('quality').value)/100)}
 catch(e){console.error(e);setStatus('Export failed');busy=false;b.disabled=false;b.textContent='Download image ↓'}
}
function finishBlob(blob,type){if(blob?.type)type=blob.type;busy=false;const b=$('download');b.disabled=false;b.textContent='Download image ↓';if(!blob){setStatus('Export failed — image may be too large');return}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=($('exportFilename').value.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||filename+'-loox')+'.'+({ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[type]||'png');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);dirty=false;$('exportDialog').close();setStatus('Image exported · '+fileSizeLabel(blob.size))}
$('overlayInput').addEventListener('change',e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file||!base||!requireRoom('photo'))return;
 if(file.size>80*1024*1024){setStatus('Photo layer exceeds 80 MB');return}const documentBase=source;const url=URL.createObjectURL(file),img=new Image();
 img.onload=()=>{URL.revokeObjectURL(url);if(source!==documentBase)return;if(img.width*img.height>24000000){setStatus('Photo layer exceeds 24 megapixels');return}if(!requireRoom('photo'))return;saveHistory();const scale=Math.min(base.width*.55/img.width,base.height*.55/img.height,1);overlays.push({type:'image',image:img,name:file.name,visible:true,locked:false,values:adjustments(),preset:'original',blurMask:makeCanvas(img.width,img.height),cache:null,x:Math.round(base.width*.2),y:Math.round(base.height*.2),w:Math.round(img.width*scale),h:Math.round(img.height*scale),opacity:1,borderWidth:0,borderColor:'#ffffff'});selectedOverlay=overlays.length-1;render();showPanel();setStatus('Photo layer added')};
 img.onerror=()=>{URL.revokeObjectURL(url);setStatus('Could not open photo layer')};img.src=url;
});
$('fileInput').addEventListener('change',e=>{load(e.target.files[0]);e.target.value=''});['openImage','chooseImage'].forEach(id=>$(id).addEventListener('click',triggerUpload));
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{if(innerWidth<768&&b.dataset.tab===tab&&$('inspector').classList.contains('open'))closeDrawer();else selectTab(b.dataset.tab)}));
floatingCropCancel.addEventListener('click',cancelCrop);
floatingCropApply.addEventListener('click',applyCrop);
$('drawerBackdrop').addEventListener('click',closeDrawer);
$('undo').addEventListener('click',undo);$('redo').addEventListener('click',redo);$('exportTop').addEventListener('click',openExport);$('closeExport').addEventListener('click',()=>$('exportDialog').close());$('download').addEventListener('click',download);
const qualityRange=$('quality');
qualityRange.addEventListener('input',e=>{$('qualityValue').textContent=e.target.value+'%'});
qualityRange.addEventListener('change',prepareExport);$('format').addEventListener('change',e=>{$('quality').disabled=e.target.value==='image/png';prepareExport()});$('exportSize').addEventListener('change',()=>{$('customExportFields').hidden=$('exportSize').value!=='custom';prepareExport()});
 ['customExportWidth','customExportHeight'].forEach(id=>$(id).addEventListener('input',prepareExport));
$('zoomIn').addEventListener('click',()=>{zoom=clamp(zoom*1.25,.2,8);layoutCanvas()});$('zoomOut').addEventListener('click',()=>{zoom=clamp(zoom/1.25,.2,8);layoutCanvas()});$('fit').addEventListener('click',()=>{zoom=1;layoutCanvas()});
const zone=$('dropzone');zone.addEventListener('pointerdown',e=>{if(e.target!==zone||crop||!base)return;if(selectedTextIndex>=0){selectedTextIndex=-1;positionTextSelection()}if(selectedPhoto){selectedPhoto=null;positionPhotoSelection();if(tab==='tools')showPanel()}});zone.addEventListener('dragover',e=>{e.preventDefault();zone.style.outline='2px dashed #a979ff'});zone.addEventListener('dragleave',()=>zone.style.outline='');zone.addEventListener('drop',e=>{e.preventDefault();zone.style.outline='';load([...e.dataTransfer.files].find(isImageFile))});window.addEventListener('resize',layoutCanvas);
document.addEventListener('keydown',e=>{if(e.target?.matches?.('input,textarea,select,[contenteditable]'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo()}if(e.key==='Escape'&&filterSession){e.preventDefault();finishFilters(false)}else if(e.key==='Escape'&&crop){crop=null;positionCrop();showPanel()}else if(e.key==='Escape'&&selectedPhoto){selectedPhoto=null;positionPhotoSelection();if(tab==='tools')showPanel()}});
// Optional local recovery stores pixels in IndexedDB, never on a server.
let autosaveEnabled=false,autosaveTimer=0,autosaveRunning=false,autosaveAgain=false,projectEpoch=0;
try{autosaveEnabled=localStorage.getItem('loox-photo-autosave')==='1'}catch{}
function projectDB(){return new Promise((resolve,reject)=>{const request=indexedDB.open('loox-photo-studio',1);request.onupgradeneeded=()=>request.result.createObjectStore('projects');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function projectStore(mode,value){
 const db=await projectDB();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('projects',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('projects');
  const req=mode==='get'?store.get('current'):mode==='delete'?store.delete('current'):store.put(value,'current');let result;
  req.onsuccess=()=>result=req.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 })}finally{db.close()}
}
const canvasBlob=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not save image pixels')),'image/png'));
async function packProject(){
 const state=snapshot(),assets=[],seen=new Map();
 async function asset(image){if(!image)return null;if(seen.has(image))return seen.get(image);const id=assets.length;seen.set(image,id);assets.push(null);const c=typeof image.getContext==='function'?image:(()=>{const c=makeCanvas(image.naturalWidth||image.width,image.naturalHeight||image.height);c.getContext('2d').drawImage(image,0,0);return c})();assets[id]=await canvasBlob(c);return id}
 const originalSource=source;
 const packed={...state,base:await asset(state.base),mask:await asset(state.mask),photoTransformSource:await asset(state.photoTransformSource),photoTransformMask:await asset(state.photoTransformMask),resizeAnchor:state.resizeAnchor?{base:await asset(state.resizeAnchor.base),mask:await asset(state.resizeAnchor.mask)}:null,overlays:[]};
 for(const o of state.overlays)packed.overlays.push({...o,cache:null,image:await asset(o.image),blurMask:await asset(o.blurMask)});
 return {schema:1,filename,title:$('fileName').textContent,source:await asset(originalSource),state:packed,assets,savedAt:Date.now()};
}
async function unpackProject(project){
 if(project.schema!==1||!Array.isArray(project.assets))throw Error('Unsupported saved project');
 const assets=[];
 for(const blob of project.assets){
  const url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();if(image.width*image.height>24000000)throw Error('Saved image exceeds editor limit');const c=makeCanvas(image.width,image.height);c.getContext('2d').drawImage(image,0,0);assets.push(c)}finally{URL.revokeObjectURL(url)}
 }
 const read=id=>id===null||id===undefined?null:assets[id],s=project.state;
 return {source:read(project.source),state:{...s,base:read(s.base),mask:read(s.mask),photoTransformSource:read(s.photoTransformSource),photoTransformMask:read(s.photoTransformMask),resizeAnchor:s.resizeAnchor?{base:read(s.resizeAnchor.base),mask:read(s.resizeAnchor.mask)}:null,overlays:s.overlays.map(o=>({...o,image:read(o.image),blurMask:read(o.blurMask),cache:null}))}};
}
function scheduleAutosave(){
 if(!autosaveEnabled||!base)return;clearTimeout(autosaveTimer);autosaveTimer=setTimeout(saveProject,1800);
}
async function saveProject(){
 if(!autosaveEnabled||!base)return;if(filterSession||painting||photoGesture||sliderPreviewActive||activeTextGesture){scheduleAutosave();return}
 if(autosaveRunning){autosaveAgain=true;return}
 autosaveRunning=true;const epoch=projectEpoch,version=documentVersion;
 try{const project=await packProject();if(epoch===projectEpoch&&autosaveEnabled){await projectStore('put',project);if(version!==documentVersion)scheduleAutosave();else $('saveState').textContent='Saved on this device'}}
 catch(e){$('saveState').textContent='Local save failed';setStatus('Could not save this project on your device. Export a copy to keep your work.');console.warn('Local project save failed',e.message)}
 finally{autosaveRunning=false;if(autosaveAgain){autosaveAgain=false;scheduleAutosave()}}
}
function recoveryControls(){
 heading('Project recovery');const label=document.createElement('label');label.className='autosave-option';const check=document.createElement('input');check.type='checkbox';check.checked=autosaveEnabled;
 check.onchange=()=>{autosaveEnabled=check.checked;projectEpoch++;try{localStorage.setItem('loox-photo-autosave',check.checked?'1':'0')}catch{}if(check.checked)scheduleAutosave();else{clearTimeout(autosaveTimer);$('saveState').textContent='Local saving off'}};
 label.append(check,document.createTextNode('Save project on this device'));panel.append(label);
 hint('Optional recovery uses this browser’s storage. Shared device? Leave it off. Export images separately.');
 actions([['Clear saved project',async()=>{projectEpoch++;await projectStore('delete').catch(()=>setStatus('Could not clear saved project'));$('recoveryBanner').hidden=true;$('saveState').textContent='Saved project cleared'}]]);
}
$('restoreProject').addEventListener('click',async()=>{
 if(dirty&&!confirm('Replace unsaved edits with the saved project?'))return;
 try{const project=await projectStore('get');if(!project)return;const restored=await unpackProject(project);source=restored.source;filename=project.filename;history=[];future=[];restore(restored.state);$('fileName').textContent=project.title||filename;$('recoveryBanner').hidden=true;dirty=false;setStatus('Project recovered from this device')}
 catch(e){setStatus('Could not recover the saved project. Open a new image to continue.');console.warn('Recovery failed',e.message)}
});
$('dismissRecovery').addEventListener('click',()=>$('recoveryBanner').hidden=true);
projectStore('get').then(project=>{if(project&&!base)$('recoveryBanner').hidden=false}).catch(()=>{});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});

// Canvas view mode is separate from photo transformations.
let viewMode='select',spacePan=false,panDrag=null,viewPointers=new Map(),viewPinch=null;
function setViewMode(mode){if(mode!==viewMode){cancelTextInteraction();cancelPhotoInteraction();viewPointers.clear();panDrag=null;viewPinch=null}viewMode=mode;$('panView').setAttribute('aria-pressed',String(mode==='pan'));$('dropzone').classList.toggle('pan-view',mode==='pan');setStatus(mode==='pan'?'Pan view · drag to navigate, pinch to zoom the canvas':'Select mode · drag photos or use their handles')}
$('panelToggle').addEventListener('click',()=>{const app=document.querySelector('.app');if(innerWidth>=768){const collapsed=app.classList.toggle('inspector-collapsed');$('panelToggle').setAttribute('aria-expanded',String(!collapsed));layoutCanvas()}else if($('inspector').classList.contains('open'))closeDrawer();else selectTab(tab)});
function setPhotoMove(enabled){photoMoveEnabled=!!enabled;$('movePhoto').setAttribute('aria-pressed',String(photoMoveEnabled));if(photoMoveEnabled){setViewMode('select');brushActive=false;setStatus('Move main photo enabled · drag the image, then switch off to keep it fixed')}else if(selectedPhoto?.kind==='base')cancelPhotoInteraction();positionPhotoSelection()}
$('movePhoto').addEventListener('click',()=>{if(!base){setStatus('Open an image first');return}setPhotoMove(!photoMoveEnabled);if(photoMoveEnabled)selectTab('tools')});
$('panView').addEventListener('click',()=>setViewMode(viewMode==='pan'?'select':'pan'));
function setViewZoom(value){zoom=clamp(value,.2,8);layoutCanvas()}
const viewZone=$('dropzone');
viewZone.addEventListener('pointerdown',e=>{
 if(crop||viewMode!=='pan'||!base||e.target.closest('button'))return;e.preventDefault();e.stopPropagation();
 viewPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});viewZone.setPointerCapture(e.pointerId);
 panDrag={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewZone.scrollLeft,top:viewZone.scrollTop};
 if(viewPointers.size===2){const [a,b]=[...viewPointers.values()];viewPinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom}}
},true);
viewZone.addEventListener('pointermove',e=>{
 if(!viewPointers.has(e.pointerId))return;e.preventDefault();e.stopPropagation();viewPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(viewPinch&&viewPointers.size>=2){const [a,b]=[...viewPointers.values()];setViewZoom(viewPinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/viewPinch.distance)}
 else if(panDrag){viewZone.scrollLeft=panDrag.left-e.clientX+panDrag.x;viewZone.scrollTop=panDrag.top-e.clientY+panDrag.y}
},true);
function endPan(e){if(!viewPointers.has(e.pointerId))return;e.stopPropagation();viewPointers.delete(e.pointerId);viewPinch=null;panDrag=null;if(viewPointers.size===1){const [id,p]=[...viewPointers][0];panDrag={id,x:p.x,y:p.y,left:viewZone.scrollLeft,top:viewZone.scrollTop}}}
viewZone.addEventListener('pointerup',endPan,true);viewZone.addEventListener('pointercancel',endPan,true);viewZone.addEventListener('lostpointercapture',endPan,true);
viewZone.addEventListener('wheel',e=>{if(!base||(!e.ctrlKey&&!e.metaKey))return;e.preventDefault();setViewZoom(zoom*Math.exp(-e.deltaY*.002))},{passive:false});
$('gridView').addEventListener('click',()=>{const active=viewZone.classList.toggle('show-grid');$('gridView').setAttribute('aria-pressed',String(active));positionGrid()});
const guides=document.createElement('div');guides.className='smart-guides';guides.innerHTML='<i class=vertical></i><i class=horizontal></i>';viewZone.append(guides);
function positionSmartGuides(rect){const snap=core.snapCenter(rect,base.width,base.height,photoSnapTolerance()),r=canvas.getBoundingClientRect(),v=viewZone.getBoundingClientRect();Object.assign(guides.style,{left:r.left-v.left+viewZone.scrollLeft+'px',top:r.top-v.top+viewZone.scrollTop+'px',width:r.width+'px',height:r.height+'px'});guides.querySelector('.vertical').hidden=!snap.vertical;guides.querySelector('.horizontal').hidden=!snap.horizontal;guides.hidden=false}
const grid=document.createElement('div');grid.className='composition-grid';viewZone.append(grid);
function positionGrid(){if(!base)return;const r=canvas.getBoundingClientRect(),v=viewZone.getBoundingClientRect();Object.assign(grid.style,{left:r.left-v.left+viewZone.scrollLeft+'px',top:r.top-v.top+viewZone.scrollTop+'px',width:r.width+'px',height:r.height+'px'})}
$('compareView').addEventListener('pointerdown',e=>{if(!base)return;e.preventDefault();$('compareView').setPointerCapture(e.pointerId);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);$('compareView').setAttribute('aria-pressed','true');setStatus('Original photo · release to return')});
const endCompare=()=>{$('compareView').setAttribute('aria-pressed','false');if(base)render()};
$('compareView').addEventListener('lostpointercapture',endCompare);$('compareView').addEventListener('pointerup',endCompare);$('compareView').addEventListener('pointercancel',endCompare);
$('compareView').addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(base){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height)}}});
$('compareView').addEventListener('keyup',endCompare);$('compareView').addEventListener('blur',endCompare);
$('filterIntensity').addEventListener('input',e=>{if(!filterSession)return;filterSession.amount=Number(e.target.value)/100;$('filterIntensityValue').textContent=e.target.value+'%';if(filterSession.target){filterSession.target.filterAmount=filterSession.amount;filterSession.target.cache=null}else filterAmount=filterSession.amount;render()});

// Fit calculations follow the actual stage after tool trays, navigation and keyboard resize.
let viewportFrame=0;
function refreshViewport(){
 if(viewportFrame)return;viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;
  const app=document.querySelector('.app'),offset=app.getBoundingClientRect().top+scrollY;
  const keyboard=window.visualViewport;document.documentElement.style.setProperty('--studio-height',(keyboard?.height||innerHeight)+'px');
  document.documentElement.style.setProperty('--studio-offset',offset+'px');
  if(innerWidth>=768){$('inspector').classList.remove('open');app.classList.remove('drawer-open')}
  layoutCanvas();positionGrid();
 });
}
new ResizeObserver(refreshViewport).observe($('dropzone'));
new ResizeObserver(refreshViewport).observe(document.body);
window.visualViewport?.addEventListener('resize',refreshViewport);
window.addEventListener('resize',refreshViewport);refreshViewport();
$('dropzone').addEventListener('scroll',()=>{positionPhotoSelection();positionTextSelection();positionCropActions()},{passive:true});
document.addEventListener('keydown',e=>{
 if(e.target.matches('input,textarea,select,[contenteditable]'))return;
 if(e.code==='Space'&&!e.repeat&&!$('exportDialog').open){e.preventDefault();spacePan=viewMode!=='pan';setViewMode('pan')}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();openExport()}
 if(e.key==='0'){setViewZoom(1);viewZone.scrollTo(0,0)}
 if((e.key==='Delete'||e.key==='Backspace')&&selectedOverlay>=0){e.preventDefault();if(!overlays[selectedOverlay].locked)removeOverlay()}
});
document.addEventListener('keyup',e=>{if(e.code==='Space'&&spacePan){spacePan=false;setViewMode('select')}});
window.addEventListener('blur',()=>{cancelTextInteraction();cancelPhotoInteraction();viewPointers.clear();panDrag=null;viewPinch=null;if(spacePan){spacePan=false;setViewMode('select')}});

// One SVG vocabulary for editor navigation and common actions.
const iconPaths={tools:'<path d="m14 6 4-4 4 4-4 4M10 18l-4 4-4-4 4-4M9 9l6 6M4 4l16 16"/>',crop:'<path d="M6 3v15h15M3 6h15v15"/>',resize:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M4 4l6 6m10 10-6-6"/>',adjust:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',filters:'<circle cx="9" cy="9" r="6"/><circle cx="15" cy="15" r="6"/>',retouch:'<path d="m15 3 6 6-11 11-7-7zM9 11l6 6"/>',text:'<path d="M4 6V3h16v3M12 3v18m-4 0h8"/>',elements:'<circle cx="8" cy="8" r="5"/><path d="M12 12h9v9h-9z"/>',layers:'<path d="m12 3 10 6-10 6L2 9zM2 13l10 6 10-6M2 17l10 6 10-6"/>',draw:'<path d="m16 3 5 5-12 12-7 2 2-7zM13 6l5 5"/>',frames:'<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="10" height="10" rx="1"/>',export:'<path d="M12 15V3m-5 5 5-5 5 5M4 14v7h16v-7"/>',undo:'<path d="M9 4 3 10l6 6M3 10h11a7 7 0 0 1 0 14"/>',redo:'<path d="m15 4 6 6-6 6m6-6H10a7 7 0 0 0 0 14"/>',plus:'<path d="M12 5v14M5 12h14"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',check:'<path d="m4 12 5 5L20 6"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0"/>',pan:'<path d="M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v10c0 4-3 5-7 5-3 0-5-2-6-4l-4-5a2 2 0 0 1 3-2l2 2"/>',grid:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>'};
function svgIcon(name){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(iconPaths[name]||iconPaths.tools)+'</svg>'}
function setupEditorIcons(){
 document.querySelectorAll('[data-tab]').forEach(b=>{b.querySelector('span').innerHTML=svgIcon(b.dataset.tab);b.title=b.textContent.trim();b.setAttribute('aria-label',b.textContent.trim())});
 for(const [id,name]of Object.entries({movePhoto:'resize',viewOptions:'adjust',panelToggle:'adjust',undo:'undo',redo:'redo',openImage:'plus',exportTop:'export',cropCancelFloating:'close',cropApplyFloating:'check',closeExport:'close',panView:'pan',gridView:'grid',compareView:'eye',filterApply:'check',filterCancel:'close'})){
  const b=$(id),label=b.querySelector('span');if(label){b.replaceChildren();b.insertAdjacentHTML('beforeend',svgIcon(name));b.append(label)}else if(['openImage','exportTop'].includes(id)){const text=id==='openImage'?'Open image':'Export';b.innerHTML=svgIcon(name)+'<span>'+text+'</span>'}else if(['movePhoto','panView','gridView','compareView'].includes(id)){const labels={movePhoto:'Move photo',panView:'Pan canvas',gridView:'Grid',compareView:'Compare'};b.innerHTML=svgIcon(name)+'<span>'+labels[id]+'</span>'}else b.innerHTML=svgIcon(name);
 }
}
setupEditorIcons();

updateHistory();showPanel();})();