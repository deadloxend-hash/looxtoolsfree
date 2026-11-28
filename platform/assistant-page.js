/* Assistant presentation only. Existing form, session and request handlers stay in charge. */
(()=>{
 if(!document.body.classList.contains('loox-assistant-refined'))return;
 const body=document.body,thread=document.getElementById('aiThread');
 const prompt=document.getElementById('aiPrompt'),welcome=document.getElementById('assistantWelcome');
 const form=document.getElementById('aiForm'),wrap=form?.closest('.ai-composer-wrap');
 if(!thread||!prompt||!welcome||!form||!wrap)return;
 // A direct reload remains available when the browser does not offer pull-to-refresh.
 const tools=document.getElementById('aiToolsMenu');
 if(tools){
  const refresh=document.createElement('button');refresh.type='button';refresh.id='aiRefreshPage';
  refresh.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5 M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6 M4 12l2 6a7 7 0 0 0 12-1"/></svg><span>Refresh page</span>';
  refresh.addEventListener('click',()=>{
   if(document.getElementById('aiSend')?.disabled){
    const status=document.getElementById('aiStatus');if(status)status.textContent='Wait for the current reply to finish before refreshing.';
    return;
   }
   location.reload();
  });tools.append(refresh);
 }
 const ideas=document.createElement('section');ideas.className='assistant-starters';ideas.setAttribute('aria-label','Start a conversation');
 const specs=[
  ['Write & refine','Find the right words','Help me improve a piece of writing. Ask me to paste my draft and tell you the audience and tone.', '<path d="m15 5 4 4 M4 20l4-1 12-12a3 3 0 0 0-4-4L4 15v5Z"/>'],
  ['Brainstorm ideas','Find a fresh direction','Help me brainstorm original ideas for a project. Ask me about my goal, audience and constraints first.', '<path d="M9 18h6 M10 22h4 M8 14a7 7 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4Z"/>'],
  ['Code & explain','Work through a problem','Help me solve a coding problem. Ask for my code, the language and what I expected to happen.', '<path d="m8 6-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18"/>'],
  ['Make a plan','Turn an idea into steps','Help me turn a goal into a realistic step-by-step plan. Ask me what I want to achieve and how much time I have.', '<rect x="4" y="4" width="16" height="18" rx="3"/><path d="M9 4V2h6v2 M8 10h8 M8 14h8 M8 18h5"/>']
 ];
 for(const [title,description,value,path] of specs){
  const button=document.createElement('button');button.type='button';button.className='assistant-starter';
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.6');icon.setAttribute('stroke-linecap','round');icon.setAttribute('stroke-linejoin','round');icon.setAttribute('aria-hidden','true');icon.innerHTML=path;
  const copy=document.createElement('span'),strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=title;small.textContent=description;copy.append(strong,small);button.append(icon,copy);
  button.addEventListener('click',()=>{prompt.value=value;prompt.dispatchEvent(new Event('input',{bubbles:true}));prompt.focus({preventScroll:true});});ideas.append(button);
 }
 wrap.after(ideas);
 function sync(){
  const active=!!thread.querySelector('.ai-msg');
  body.classList.toggle('assistant-has-conversation',active);welcome.hidden=active;ideas.hidden=active;
  const model=document.getElementById('aiModelButton'),actions=form.querySelector('.ai-actions');
  // Move the original live control once unified layout has initialized.
  if(model&&actions&&wrap.querySelector('.loox-uc-agent-toolbar')&&model.parentElement!==actions)
   actions.insertBefore(model,actions.querySelector('.ai-spacer'));
 }
 const observer=new MutationObserver(sync);observer.observe(document.querySelector('.ai-chat-body'),{childList:true,subtree:true});sync();
})();
