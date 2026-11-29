/* Touch workspace shell. Existing editor controls and project data stay authoritative. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),mq=matchMedia('(max-width:900px)'),sheet=$('mobileSheet'),content=$('mobileSheetContent');
 let moved=null,anchor=null,returnFocus=null;
 function close(){if(sheet.open)sheet.close()}
 function restore(){if(moved&&anchor){anchor.replaceWith(moved);moved=null;anchor=null}document.body.classList.remove('video-sheet-open');returnFocus?.focus({preventScroll:true})}
 sheet.addEventListener('close',restore);
 sheet.addEventListener('click',e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right)close()}});
 $('mobileSheetClose').onclick=close;
 document.querySelector('.studio-workspace').append(document.querySelector('.video-clip-actions'));
 const allTracks=document.createElement('label');allTracks.className='video-mobile-only';allTracks.innerHTML='<input type="checkbox" id="mobileAllTracks"> All tracks & controls';document.querySelector('.studio-timeline-head .studio-button-row').append(allTracks);
 $('mobileAllTracks').onchange=()=>{document.body.classList.toggle('video-all-tracks',$('mobileAllTracks').checked);document.dispatchEvent(new Event('loox:video-tracks'))};
 function openPanel(node,title){
  if(!mq.matches||!node)return;
  const wasOpen=sheet.open;
  if(moved&&anchor){anchor.replaceWith(moved);moved=null;anchor=null}
  if(!wasOpen)returnFocus=document.activeElement;
  anchor=document.createComment('Mobile panel position');node.before(anchor);moved=node;
  content.replaceChildren(node);$('mobileSheetTitle').textContent=title;
  document.body.classList.add('video-sheet-open');if(!wasOpen)sheet.showModal();
 }
 $('mobileProjectMenu').onclick=()=>openPanel(document.querySelector('.video-project-bar'),'Your project');
 $('mobileTimelineOptions').onclick=()=>openPanel(document.querySelector('.studio-timeline-head .studio-button-row'),'Timeline options');
 $('mobileImport').onclick=()=>$('fileVideo').click();
 $('addTitle').addEventListener('click',()=>{if(mq.matches)openPanel(document.querySelector('.studio-inspector'),'Edit text')});
 $('mobileEditClip').onclick=()=>openPanel(document.querySelector('.studio-inspector'),'Edit clip');
 $('mobileSplitClip').onclick=()=>$('split').click();
 $('mobileDeleteClip').onclick=()=>$('deleteClip').click();
 $('mobileDuplicateClip').onclick=()=>$('duplicate')?.click();
 document.addEventListener('loox:video-selection',e=>{for(const id of ['mobileEditClip','mobileSplitClip','mobileDuplicateClip','mobileDeleteClip'])$(id).disabled=!e.detail.selected});
 // Tool handlers update the existing library before opening the mobile sheet.
 document.querySelector('.studio-toolrail').addEventListener('click',e=>{
  if(!mq.matches)return;const b=e.target.closest('button');if(!b)return;
  if(['toolText','toolCrop'].includes(b.id))openPanel(document.querySelector('.studio-inspector'),b.id==='toolText'?'Edit text':'Crop clip');
  else if(b.id==='toolProject')$('exportTop').click();
  else openPanel(document.querySelector('.studio-assets'),$('libraryTitle').textContent);
 });
 $('toggleLibrary').addEventListener('click',()=>{if(mq.matches)openPanel(document.querySelector('.studio-assets'),'Your media')});
 $('toggleInspector').addEventListener('click',()=>{if(mq.matches)openPanel(document.querySelector('.studio-inspector'),'Edit clip')});
 for(const id of ['fileVideo','fileOverlay','fileImage','fileAudio'])$(id).addEventListener('change',()=>{if(mq.matches)close()});
 // SVGs remain sharp on small screens; play state is set by the editor.
 const icon=(id,paths,label)=>{const b=$(id);b.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';b.setAttribute('aria-label',label)};
 icon('undo','<path d="M9 5 4 10l5 5M4 10h9a6 6 0 0 1 6 6"/>','Undo');
 icon('toStart','<path d="M5 5v14m13-14-9 7 9 7z"/>','Go to beginning');
 icon('toEnd','<path d="M19 5v14M6 5l9 7-9 7z"/>','Go to end');
 icon('redo','<path d="m15 5 5 5-5 5m5-5h-9a6 6 0 0 0-6 6"/>','Redo');
 const play=$('play');play.setAttribute('aria-label','Play or pause');
 const syncPlay=()=>{const paused=play.textContent.includes('Pause');play.dataset.playing=String(paused);play.setAttribute('aria-label',paused?'Pause':'Play')};
 new MutationObserver(syncPlay).observe(play,{childList:true});syncPlay();
 mq.addEventListener('change',()=>{close()});
})();
