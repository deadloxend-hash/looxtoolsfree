/* Image landing draft composer: no generation, authentication or credit writes. */
(async()=>{
 const hero=document.getElementById('image-hero');
 if(!hero)return;
 const form=hero.querySelector('form'),prompt=hero.querySelector('textarea');
 const model=document.getElementById('creative-model'),ratio=document.getElementById('muse-ratio');
 const trigger=document.getElementById('muse-model-trigger'),menu=document.getElementById('muse-model-menu');
 const customButton=hero.querySelector('.muse-custom'),customBox=document.getElementById('muse-custom-panel');
 const status=document.getElementById('creative-landing-status'),error=document.getElementById('muse-draft-error');
 let models=[],customControls=null,customLoading=null;
 const defaults=['1:1','16:9','9:16','4:3','3:4'];
 const supported=()=>models.find(m=>m.id===model.value)?.capabilities?.ratios?.length?models.find(m=>m.id===model.value).capabilities.ratios:defaults;
 function close(focus=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus({preventScroll:true});}
 function sync(){
  trigger.firstElementChild.textContent=model.selectedOptions[0]?.textContent||'Choose in Studio';
  trigger.setAttribute('aria-label','AI model: '+trigger.firstElementChild.textContent);
  customControls?.update();
 }
 function render(){
  menu.replaceChildren();
  for(const item of [...models].sort((a,b)=>Number(b.available)-Number(a.available))){
   const button=document.createElement('button');button.type='button';button.className='loox-dropdown-option';button.role='option';button.disabled=!item.available;
   button.setAttribute('aria-selected',String(model.value===item.id));
   const name=document.createElement('span');name.textContent=item.name;
   const badge=document.createElement('small');badge.textContent=item.status==='coming_soon'?'Coming Soon':item.available?'Available':item.status==='unchecked'?'Status not checked':'Unavailable';
   button.append(name,badge);
   button.addEventListener('click',()=>{model.value=item.id;model.dispatchEvent(new Event('change',{bubbles:true}));close(true);});menu.append(button);
  }
 }
 trigger.addEventListener('click',()=>{if(!menu.hidden){close();return;}render();menu.hidden=false;trigger.setAttribute('aria-expanded','true');});
 trigger.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(menu.hidden)trigger.click();const options=[...menu.querySelectorAll('button:not(:disabled)')];(e.key==='ArrowUp'?options.at(-1):options[0])?.focus();}});
 menu.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
  if(e.key==='Tab'){close();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const buttons=[...menu.querySelectorAll('button:not(:disabled)')];if(!buttons.length)return;
  e.preventDefault();const at=buttons.indexOf(document.activeElement);
  buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(at+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();
 });
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.muse-model'))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){e.preventDefault();close(true);}});
 model.addEventListener('change',sync);
 async function setCustom(){
  const custom=ratio.value==='custom';customBox.hidden=!custom;customButton.setAttribute('aria-expanded',String(custom));error.hidden=true;
  if(custom&&!customControls){
   customLoading||=import('./aspect-controls.js?v=settings-2-20261124').then(({mountAspectControls})=>{
    customControls=mountAspectControls(customBox,{kind:'image',supported});return customControls;
   }).catch(()=>{customLoading=null;error.textContent='Custom size could not load. Please try again or select an aspect ratio.';error.hidden=false;});
   await customLoading;
  }
 }
 ratio.addEventListener('change',setCustom);
 customButton.addEventListener('click',()=>{ratio.value=ratio.value==='custom'?'16:9':'custom';ratio.dispatchEvent(new Event('change',{bubbles:true}));});
 for(const chip of hero.querySelectorAll('[data-example]')){
  chip.setAttribute('aria-pressed','false');chip.addEventListener('click',()=>{prompt.value=chip.dataset.example;prompt.dispatchEvent(new Event('input',{bubbles:true}));prompt.focus({preventScroll:true});for(const other of hero.querySelectorAll('[data-example]'))other.setAttribute('aria-pressed',String(other===chip));});
 }
 prompt.addEventListener('input',()=>{error.hidden=true;for(const chip of hero.querySelectorAll('[data-example]'))chip.setAttribute('aria-pressed',String(chip.dataset.example===prompt.value));});
 window.addEventListener('pageshow',()=>{prompt.value='';prompt.dispatchEvent(new Event('input'));});
 form.addEventListener('submit',e=>{
  e.preventDefault();let settings={aspect_ratio:ratio.value};
  if(ratio.value==='custom'){
   const custom=customControls?.get();if(!custom){error.textContent='Enter dimensions and choose a compatible ratio before continuing.';error.hidden=false;customControls?.focus();return;}settings=custom;
  }
  const launch={kind:'image',prompt:prompt.value.trim(),model:model.value||'flux',settings};
  try{sessionStorage.setItem('loox-creative-launch-v1',JSON.stringify(launch));}catch{error.textContent='Your browser could not save this draft. Allow site storage and try again.';error.hidden=false;return;}
  location.assign('ai-text-to-image.html#generate');
 });
 async function refreshModels(){
  try{
   const response=await fetch('https://looxtoolfree-backend.vercel.app/api/loox?action=config',{credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('Unavailable');const config=await response.json();
   const previous=model.value;
   models=[{id:'flux',name:config.local?.name||'FLUX.1 Schnell',available:!!config.local?.available,status:config.local?.status},...(config.models||[])].map(m=>({...m,available:!!m.available&&m.status!=='coming_soon'}));
   model.replaceChildren(...models.map(m=>{const option=new Option(m.name,m.id);option.disabled=!m.available;return option;}));
   model.value=models.some(m=>m.id===previous&&m.available)?previous:models.find(m=>m.available)?.id||models[0]?.id||'flux';sync();if(!menu.hidden)render();
   const ready=models.filter(m=>m.available).length;
   status.textContent=(ready?ready+' image model'+(ready===1?'':'s')+' available':'Models temporarily unavailable — you can still explore Studio')+' · No credits used until you generate in Studio.';
  }catch{
   if(!models.length){models=[{id:'flux',name:'Choose in Studio',status:'unchecked',available:false}];model.replaceChildren(new Option('Choose in Studio','flux'));sync();}
   if(!menu.hidden)render();status.textContent='Model status could not load. You can still enter Studio. No credits used until you generate.';
  }
 }
 refreshModels();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshModels();});
})();
