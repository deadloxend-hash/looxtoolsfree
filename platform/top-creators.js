import {cloudRequest,cloudImage} from './profile-cloudflare.js?v=settings-2-20261124';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
export function creatorRows(data){
 if(!data||!Array.isArray(data.items)||!/^\d{4}-\d{2}$/.test(data.month)||typeof data.has_more!=='boolean')throw Error('Creator rankings are temporarily unavailable.');
 const seen=new Set();return data.items.filter(r=>uuid.test(r.user_id)&&Number.isInteger(r.monthly_creations)&&r.monthly_creations>0&&!seen.has(r.user_id)&&seen.add(r.user_id));
}
export function mountTopCreators({host,state,auth,request=cloudRequest,image=cloudImage}){
 const section=node('section','loox-top-creators');section.setAttribute('aria-labelledby','top-creators-title');
 const head=node('div','loox-top-creators-head'),titles=node('div');
 titles.append(node('h2','','Top Creators of the Month'));titles.firstChild.id='top-creators-title';
 const period=node('p','loox-top-creators-period','Public creations this calendar month · UTC');titles.append(period);
 const all=node('button','loox-top-creators-all','See all');all.type='button';all.disabled=true;all.setAttribute('aria-haspopup','dialog');all.setAttribute('aria-controls','top-creators-dialog');
 head.append(titles,all);
 const rail=node('ul','loox-top-creators-rail');rail.setAttribute('aria-label','Top creators this month');
 const status=node('p','loox-top-creators-status','Loading this month’s creators…');status.setAttribute('role','status');
 section.append(head,status,rail);const toolbar=host.querySelector('.loox-discovery-toolbar');if(toolbar)toolbar.before(section);else host.append(section);
 const followed=new Map(),pending=new Set();let epoch=0,owner=state.user?.id||null,dialog=null;
 const nameOf=r=>String(r.display_name||r.username||'LOOX creator');
 const monthLabel=value=>new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z'));
 const sync=id=>{section.querySelectorAll('[data-follow-creator]').forEach(b=>updateButton(b));dialog?.querySelectorAll('[data-follow-creator]').forEach(b=>updateButton(b));};
 function updateButton(b){const id=b.dataset.followCreator,on=followed.get(id)===true;b.textContent=on?'Following':'Follow';b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',(on?'Unfollow ':'Follow ')+b.dataset.creatorName);b.disabled=pending.has(id);}
 function card(r){
  if(!followed.has(r.user_id))followed.set(r.user_id,r.followed===true);
  const item=node('li','loox-top-creator-card'),profile=node('a','loox-top-creator-profile');profile.href='creator.html?id='+encodeURIComponent(r.user_id);
  const avatar=node('span','loox-top-creator-avatar',nameOf(r).trim().slice(0,1).toUpperCase());avatar.setAttribute('aria-hidden','true');
  if(r.has_avatar){const turn=epoch;image(state,r.user_id,'avatar').then(url=>{if(turn!==epoch||!avatar.isConnected)return;const img=node('img');img.alt='';img.width=48;img.height=48;img.loading='lazy';img.src=url;img.addEventListener('error',()=>img.remove(),{once:true});avatar.append(img);}).catch(()=>{});}
  const copy=node('span','loox-top-creator-copy');copy.append(node('strong','',nameOf(r)),node('span','',r.monthly_creations.toLocaleString()+' '+(r.monthly_creations===1?'creation':'creations')));
  profile.append(avatar,copy);item.append(profile);
  if(r.user_id===state.user?.id){const own=node('a','loox-top-creator-own','Your profile');own.href=profile.href;item.append(own);}
  else{const follow=node('button','loox-top-creator-follow');follow.type='button';follow.dataset.followCreator=r.user_id;follow.dataset.creatorName=nameOf(r);updateButton(follow);
   follow.addEventListener('click',async()=>{
    if(!state.user){auth('login');return;}if(pending.has(r.user_id))return;
    const who=state.user.id,turn=epoch,on=followed.get(r.user_id)!==true;pending.add(r.user_id);sync(r.user_id);
    try{await request(state,'follow',{method:'POST',data:{creator_id:r.user_id,follow:on}});if(turn!==epoch||state.user?.id!==who)return;followed.set(r.user_id,on);status.textContent=on?'Following '+nameOf(r)+'.':'Unfollowed '+nameOf(r)+'.';if(dialog)dialog.querySelector('[role="status"]').textContent=status.textContent;}
    catch(error){if(turn===epoch){status.textContent=error.message||'Could not update follow. Try again.';if(dialog)dialog.querySelector('[role="status"]').textContent=status.textContent;}}
    finally{if(turn===epoch){pending.delete(r.user_id);sync(r.user_id);}}
   });item.append(follow);
  }return item;
 }
 function errorMessage(target,error,retry){target.replaceChildren(node('span','',error.message||'Could not load creators.'));const b=node('button','loox-top-creators-retry','Try again');b.type='button';b.addEventListener('click',retry);target.append(b);}
 async function loadRail(){
  const turn=++epoch;followed.clear();pending.clear();rail.replaceChildren();status.textContent='Loading this month’s creators…';all.disabled=true;section.setAttribute('aria-busy','true');
  try{const data=await request(state,'top-creators');if(turn!==epoch)return;const rows=creatorRows(data);period.textContent=monthLabel(data.month)+' · Approved public creations · UTC';rail.replaceChildren(...rows.slice(0,8).map(card));status.textContent=rows.length?'':'No public creations yet this month. Share an approved creation to appear here.';all.disabled=!rows.length;}
  catch(error){if(turn===epoch)errorMessage(status,error,loadRail);}
  finally{if(turn===epoch)section.setAttribute('aria-busy','false');}
 }
 async function openAll(){
  if(dialog){dialog.focus();return;}
  const turn=epoch,d=node('dialog','community-dialog loox-top-creators-dialog');dialog=d;d.id='top-creators-dialog';d.setAttribute('aria-labelledby','top-creators-dialog-title');
  const heading=node('div','loox-top-creators-head'),title=node('h2','','Top Creators of the Month');title.id='top-creators-dialog-title';
  const close=node('button','loox-top-creators-close','×');close.type='button';close.setAttribute('aria-label','Close top creators');close.addEventListener('click',()=>d.close());heading.append(title,close);
  const note=node('p','loox-top-creators-period','Ranked by approved, visible creations from public profiles this month. Counts use UTC calendar dates.'),feedback=node('p','loox-top-creators-status');feedback.setAttribute('role','status');
  const list=node('ul','loox-top-creators-list'),more=node('button','loox-top-creators-more','Load more creators');more.type='button';more.hidden=true;
  d.append(heading,note,feedback,list,more);document.body.append(d);let offset=0,loading=false,month=null;
  const load=async()=>{if(loading)return;loading=true;more.disabled=true;feedback.textContent='Loading creators…';try{const data=await request(state,'top-creators',{query:{offset}});if(turn!==epoch||dialog!==d||!d.open)return;const rows=creatorRows(data);if(month&&month!==data.month){list.replaceChildren();offset=0;feedback.textContent='A new month has started. Close and reopen to see the current ranking.';more.hidden=true;return;}month=data.month;note.textContent=monthLabel(month)+' · Ranked by approved public creations · UTC';for(const r of rows){if(!list.querySelector('[data-creator-id="'+r.user_id+'"]')){const row=card(r);row.dataset.creatorId=r.user_id;list.append(row);}}offset+=data.items.length;more.hidden=!data.has_more;feedback.textContent=rows.length?'':'No public creations yet this month.';}catch(error){if(dialog===d&&turn===epoch)errorMessage(feedback,error,load);}finally{loading=false;more.disabled=false;}};
  more.addEventListener('click',load);d.addEventListener('close',()=>{if(dialog===d)dialog=null;d.remove();if(all.isConnected)all.focus({preventScroll:true});},{once:true});
  d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
  d.showModal();await load();
 }
 all.addEventListener('click',openAll);
 document.addEventListener('loox-user',()=>{const next=state.user?.id||null;if(next===owner)return;owner=next;dialog?.close();loadRail();});
 loadRail();return {refresh:loadRail,section};
}
