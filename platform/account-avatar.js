import {cachedAvatar,saveAvatar,clearAvatarCache} from './avatar-cache.js';
import {cloudRequest,cloudImage,invalidateCloudImage} from './profile-cloudflare.js?v=settings-2-20261124';
let owner=null,url=null,task=null,checked=0,epoch=0,googleObjectURL=null;
let currentState=null,retryTimer=null,retryCount=0;
function cancelRetry(){if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null;}}
function retryAvatar(state){
 if(typeof window==='undefined'||retryTimer!==null||retryCount>=3||!owner||state.user?.id!==owner)return;
 const id=owner,delay=[1500,4000,10000][retryCount++];
 retryTimer=setTimeout(()=>{retryTimer=null;if(owner===id&&state.user?.id===id)void syncAccountAvatar(state,true);},delay);
}
if(typeof window!=='undefined')window.addEventListener('online',()=>{
 if(currentState?.user?.id&&currentState.user.id===owner){cancelRetry();retryCount=0;void syncAccountAvatar(currentState,true);}
});
async function googlePicture(state,id){if(!state.user?.identities?.some(i=>i.provider==='google'))return null;const {data,error}=await state.client.auth.getSession();if(error||!data?.session||data.session.user?.id!==id)return null;const r=await fetch('https://looxtoolfree-backend.vercel.app/api/loox?action=auth_avatar',{headers:{Authorization:'Bearer '+data.session.access_token},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok||state.user?.id!==id)return null;const blob=await r.blob();if(blob.size>524288||!['image/png','image/jpeg','image/webp'].includes(blob.type)||state.user?.id!==id)return null;return URL.createObjectURL(blob);}
const holders=()=>document.querySelectorAll('[data-loox-account] .lx-avatar,[data-loox-account] .loox-popover-avatar,.loox-sidebar-avatar');
export function paintAccountAvatar(){
 for(const host of holders()){
  host.classList.toggle('loox-avatar-loading',Boolean(owner&&task&&!url));
  if(!url||host.querySelector('img')?.src===url)continue;
  const img=new Image();img.alt='';img.decoding='async';img.className='loox-creator-avatar-img';
  img.onload=()=>{if(owner&&img.src===url&&host.isConnected){host.replaceChildren(img);host.classList.remove('loox-avatar-loading');cancelRetry();retryCount=0;}};
  img.onerror=()=>{host.classList.remove('loox-avatar-loading');if(owner&&img.src===url&&currentState?.user?.id===owner){clearAvatarCache();checked=0;retryAvatar(currentState);}};img.src=url;
 }
}
export async function syncAccountAvatar(state,force=false){
 currentState=state;
 const id=state.user?.id;
 if(id!==owner){cancelRetry();retryCount=0;if(id||!state.authRestoring)clearAvatarCache(id||null);for(const host of holders()){if(host.querySelector('img'))host.textContent=(state.account?.profile?.name||state.user?.user_metadata?.full_name||'L').slice(0,1).toUpperCase();}if(googleObjectURL){URL.revokeObjectURL(googleObjectURL);googleObjectURL=null;}owner=id||null;url=null;task=null;checked=0;epoch++;}
 if(!id){if(!state.authRestoring)for(const host of holders())host.classList.remove('loox-avatar-loading');return;}
 if(task&&!force){paintAccountAvatar();return task;}
 if(force){cancelRetry();epoch++;task=null;}
 if(!force&&Date.now()-checked<300000){paintAccountAvatar();return;}
 const seq=++epoch;
 if(!force){const cached=cachedAvatar(id);if(cached){url=cached;paintAccountAvatar();return;}}
 if(force){clearAvatarCache();invalidateCloudImage(state,id,'avatar');}
 task=(async()=>{
  // References and optional small raster previews are tab-local, owner-scoped and expire in five minutes.
  const key='loox-avatar-reference:'+id;let reference=null;
  try{reference=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
  if(force||!reference||Date.now()-reference.checked>300000){
   const google=state.user?.identities?.some(i=>i.provider==='google')?googlePicture(state,id).catch(()=>null):Promise.resolve(null);
   const early=google.then(next=>{if(next&&seq===epoch&&state.user?.id===id&&!url){googleObjectURL=next;url=next;paintAccountAvatar();}return next;});
   const profile=await cloudRequest(state,'profile',{query:{id},timeout:10000});
   if(seq!==epoch||state.user?.id!==id){const stale=await early;if(stale&&stale!==googleObjectURL)URL.revokeObjectURL(stale);return;}
   reference={path:profile.avatar_path||null,checked:Date.now()};
   reference.google=early;
   try{sessionStorage.setItem(key,JSON.stringify({path:reference.path,checked:reference.checked}));}catch{}
  }
  const next=reference.path?await cloudImage(state,id,'avatar'):reference.google?await reference.google:await googlePicture(state,id);
  if(reference.path&&reference.google)void reference.google.then(extra=>{if(extra&&extra!==googleObjectURL)URL.revokeObjectURL(extra);});
  if(seq!==epoch||state.user?.id!==id){if(!reference.path&&next)URL.revokeObjectURL(next);return;}
  if(googleObjectURL&&googleObjectURL!==next)URL.revokeObjectURL(googleObjectURL);googleObjectURL=reference.path?null:next;url=next;checked=Date.now();
  if(next)void saveAvatar(id,next,()=>seq===epoch&&state.user?.id===id);
  if(!next)for(const host of holders())if(host.querySelector('img'))host.textContent=(state.account?.profile?.name||'L').slice(0,1).toUpperCase();
 })().catch(()=>{if(seq===epoch){checked=0;retryAvatar(state);}}).finally(()=>{if(seq===epoch){task=null;paintAccountAvatar();}});
 paintAccountAvatar();return task;
}
