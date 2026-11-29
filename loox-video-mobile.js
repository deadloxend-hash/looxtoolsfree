/* Touch workspace shell. Existing editor controls and project data stay authoritative. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),mq=matchMedia('(max-width:900px)'),sheet=$('mobileSheet'),content=$('mobileSheetContent');
 const feedback=document.createElement('div');feedback.className='video-mobile-feedback';feedback.hidden=true;feedback.setAttribute('role','status');document.querySelector('.studio-stage').append(feedback);let feedbackTimer;new MutationObserver(()=>{const message=$('status').textContent;if(!/select|fail|unsupported|unavailable|unlock|no recorded|relink|cannot|need/i.test(message))return;feedback.textContent=message;feedback.hidden=false;clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>feedback.hidden=true,4000)}).observe($('status'),{childList:true});
 let moved=null,anchor=null,returnFocus=null,dockMoved=null,dockAnchor=null,currentState={},dockMode='';
 const dock=document.createElement('section');dock.id='mobileQuickPanel';dock.className='video-mobile-only';dock.hidden=true;dock.innerHTML='<header class="video-quick-head"><h2 id="mobileQuickTitle">Edit clip</h2><button id="mobileCropApply" hidden>Apply crop</button><button id="mobileQuickClose">Done</button></header><div id="mobileQuickContent"></div>';document.querySelector('.studio-workspace').append(dock);
 const send=(action,value,live=false)=>document.dispatchEvent(new CustomEvent('loox:video-edit',{detail:{action,value,live}}));
 const quick=document.createElement('div');quick.className='mobile-quick-tools';quick.hidden=true;
 function closeDock(cancelCrop=true){if(dockMoved===quick)quick.hidden=true;if(dockMoved&&dockAnchor){dockAnchor.replaceWith(dockMoved);dockMoved=null;dockAnchor=null}dock.hidden=true;document.body.classList.remove('video-quick-open');if(dockMode==='crop'&&cancelCrop)send('cancel-crop');dockMode='';document.dispatchEvent(new Event('loox:video-tracks'))}
 $('mobileQuickClose').onclick=closeDock;
 $('mobileCropApply').onclick=()=>{$('applyVideoCrop')?.click();dockMode='';closeDock()};
 function openDock(node,title,mode='clip'){close();closeDock(mode!=='crop');dockMode=mode;dockAnchor=document.createComment('Touch panel position');if(node.parentNode)node.before(dockAnchor);else document.body.append(dockAnchor);dockMoved=node;if(node===quick)quick.hidden=false;$('mobileQuickContent').replaceChildren(node);$('mobileQuickTitle').textContent=title;dock.hidden=false;document.body.classList.add('video-quick-open');$('mobileCropApply').hidden=mode!=='crop';$('mobileQuickClose').textContent=mode==='crop'?'Cancel':'Done';document.dispatchEvent(new Event('loox:video-state'))}
 const canvasDialog=document.createElement('dialog');canvasDialog.id='videoCanvasDialog';canvasDialog.className='studio-export-dialog';canvasDialog.setAttribute('aria-label','Canvas settings');canvasDialog.innerHTML='<div class="video-quick-head"><h2>Canvas settings</h2><button id="desktopCanvasClose">Done</button></div><div id="desktopCanvasContent"></div>';document.body.append(canvasDialog);$('desktopCanvasClose').onclick=()=>canvasDialog.close();canvasDialog.addEventListener('close',()=>{quick.hidden=true;document.body.append(quick)});
 function canvasTools(){quick.innerHTML='<p class="video-gesture-tip">Canvas size</p><div class="video-ratio-choices">'+['9:16','16:9','1:1','4:5'].map(r=>'<button data-ratio="'+r+'"><i style="aspect-ratio:'+r.replace(':','/')+'"></i>'+r+'</button>').join('')+'</div><p class="video-gesture-tip">Background</p><div class="video-backgrounds">'+['#000000','#ffffff','#101b2c','#6b7280','#2563eb','#f59e0b'].map(c=>'<button aria-label="Background '+c+'" data-bg="'+c+'" style="--swatch:'+c+'"></button>').join('')+'<label class="video-custom-color">Custom<input type="color" id="mobileBackground" aria-label="Custom background color"></label></div><div class="video-framing"><button data-frame="contain">Fit clip</button><button data-frame="cover">Fill canvas</button><button data-action="center">Center</button></div>';if(mq.matches)openDock(quick,'Canvas','canvas');else{quick.hidden=false;$('desktopCanvasContent').replaceChildren(quick);canvasDialog.showModal();document.dispatchEvent(new Event('loox:video-state'))}$('mobileBackground').value=currentState.bg||'#000000';$('mobileBackground').onchange=e=>send('background',e.target.value)}
 function clipTools(){const c=currentState.clip;if(!c)return;quick.innerHTML=(c.kind!=='audio'?'<div class="video-framing"><button data-frame="contain">Fit</button><button data-frame="cover">Fill</button><button data-action="rotate">Rotate</button><button data-action="flip">Mirror</button><button data-action="reset">Reset</button></div><label class="video-quick-range">Scale <input type="range" min=".05" max="4" step=".01" value="'+c.scale+'" data-edit="scale"></label><label class="video-quick-range">Rotate <input type="range" min="-180" max="180" step="1" value="'+c.angle+'" data-edit="angle"></label>':'')+(['video','audio'].includes(c.kind)?'<label class="video-quick-range">Volume <input type="range" min="0" max="2" step=".01" value="'+c.volume+'" data-edit="volume"></label><div class="video-speeds" aria-label="Clip speed">'+[.5,1,1.5,2,4].map(n=>'<button data-speed="'+n+'">'+n+'×</button>').join('')+'</div>':'')+'<button id="mobileMoreProperties">More clip settings</button>';openDock(quick,'Edit clip');$('mobileMoreProperties').onclick=()=>openDock(document.querySelector('.studio-inspector'),'Clip settings','inspector');quick.querySelectorAll('[data-edit]').forEach(input=>{input.onpointerdown=()=>send('begin');input.onkeydown=e=>{if(e.key.startsWith('Arrow'))send('begin')};input.oninput=()=>send(input.dataset.edit,input.value,true)})}
 quick.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.ratio)send('aspect',b.dataset.ratio);else if(b.dataset.bg)send('background',b.dataset.bg);else if(b.dataset.frame)send('frame',b.dataset.frame);else if(b.dataset.action)send(b.dataset.action);else if(b.dataset.speed)send('speed',b.dataset.speed)};
 function close(){if(sheet.open)sheet.close()}
 function restore(){if(moved&&anchor){anchor.replaceWith(moved);moved=null;anchor=null}document.body.classList.remove('video-sheet-open');returnFocus?.focus({preventScroll:true})}
 sheet.addEventListener('close',restore);
 sheet.addEventListener('click',e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right)close()}});
 $('mobileSheetClose').onclick=close;
 document.querySelector('.studio-workspace').append(document.querySelector('.video-clip-actions'));
 const playhead=document.createElement('div');playhead.id='mobileTimelinePlayhead';playhead.setAttribute('aria-hidden','true');document.querySelector('.studio-timeline').append(playhead);
 const addMedia=document.createElement('button');addMedia.id='mobileTimelineAdd';addMedia.className='video-mobile-only';addMedia.textContent='+';addMedia.setAttribute('aria-label','Add media to timeline');addMedia.onclick=()=>$('fileVideo').click();document.querySelector('.studio-timeline-head').append(addMedia);
 const allTracks=document.createElement('label');allTracks.className='video-mobile-only';allTracks.innerHTML='<input type="checkbox" id="mobileAllTracks"> All tracks & controls';document.querySelector('.studio-timeline-head .studio-button-row').append(allTracks);
 $('mobileAllTracks').onchange=()=>{document.body.classList.toggle('video-all-tracks',$('mobileAllTracks').checked);document.dispatchEvent(new Event('loox:video-tracks'))};
 function openPanel(node,title){
  if(!mq.matches||!node)return;closeDock();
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
 $('addTitle').addEventListener('click',()=>{if(mq.matches)openDock(document.querySelector('.studio-inspector'),'Edit text','inspector')});
 $('mobileEditClip').onclick=clipTools;
 $('mobileSplitClip').onclick=()=>$('split').click();
 $('mobileDeleteClip').onclick=()=>$('deleteClip').click();
 $('mobileDuplicateClip').onclick=()=>$('duplicate')?.click();
 document.addEventListener('loox:video-selection',e=>{currentState=e.detail;if(dockMode==='crop'&&!e.detail.crop)closeDock(false);quick.querySelectorAll('[data-edit]').forEach(input=>{if(document.activeElement!==input&&e.detail.clip)input.value=e.detail.clip[input.dataset.edit]});if($('mobileBackground')&&document.activeElement!==$('mobileBackground'))$('mobileBackground').value=e.detail.bg||'#000000';quick.querySelectorAll('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.speed)===e.detail.clip?.rate)));$('toolCrop').disabled=!e.detail.selected||!['video','image'].includes(e.detail.kind);quick.querySelectorAll('[data-ratio]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ratio===e.detail.aspect)));quick.querySelectorAll('[data-frame],[data-action],[data-edit],[data-speed]').forEach(b=>b.disabled=!e.detail.selected||(e.detail.kind==='audio'&&(b.dataset.frame||['center','rotate','flip','reset'].includes(b.dataset.action))));for(const id of ['mobileEditClip','mobileSplitClip','mobileDuplicateClip','mobileDeleteClip'])$(id).disabled=!e.detail.selected});
 // Tool handlers update the existing library before opening the mobile sheet.
 document.querySelector('.studio-toolrail').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;if(!mq.matches){if(b.id==='toolProject')canvasTools();return;}
  if(b.id==='toolText')openDock(document.querySelector('.studio-inspector'),'Edit text','inspector');
  else if(b.id==='toolCrop'){if(currentState.selected&&['video','image'].includes(currentState.kind))openDock(document.querySelector('.studio-inspector'),'Crop clip','crop')}
  else if(b.id==='toolProject')canvasTools();
  else openPanel(document.querySelector('.studio-assets'),$('libraryTitle').textContent);
 });
 $('toggleLibrary').addEventListener('click',()=>{if(mq.matches)openPanel(document.querySelector('.studio-assets'),'Your media')});
 $('toggleInspector').addEventListener('click',()=>{if(mq.matches)openDock(document.querySelector('.studio-inspector'),'Clip settings','inspector')});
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
 mq.addEventListener('change',()=>{close();closeDock();if(canvasDialog.open)canvasDialog.close()});
 document.dispatchEvent(new Event('loox:video-state'));
})();
