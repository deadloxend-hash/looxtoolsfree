import {authFetch,verifiedStoredIdentity,createRestorationRecovery} from './auth-restoration.js?v=restore-20261128';
import {rememberChoice,authEventApplies,newOAuthAttempt,oauthAttemptKey,oauthVerifierStorage,googleAvailable,googleOAuthOptions,trustedOAuthURL,safeAuthReturn} from './auth-flow.js';
import {createAuthStorage} from './auth-storage.js';
import {billingURL} from './billing-url.js';
import {syncAccountAvatar} from './account-avatar.js?v=restore-20261127';
const endpoint='https://looxtoolfree-backend.vercel.app/api/loox';
export const terms='2026-11';
export const labels={fill:'Generative Fill',background:'Background removal',upscale2:'2× upscale',upscale4:'4× upscale',erase:'Object eraser',generate:'Text to image',generate_video:'Text to video',enhance:'Image enhancer',uncrop:'Generative uncrop',restore:'Old photo restorer',retouch:'Skin retoucher',face_restore:'Face restoration',face_swap:'Face swap'};
const proposal=[{id:'free',price_cents:0,credits:25},{id:'creator',price_cents:1200,credits:500},{id:'pro',price_cents:2900,credits:1500},{id:'business',price_cents:6900,credits:4000}];
const planName={basic:'LOOX Basic',free:'LOOX Basic',creator:'LOOX Creator',creator_yearly:'LOOX Creator',pro:'LOOX Pro',pro_yearly:'LOOX Pro',business:'LOOX Business',business_yearly:'LOOX Business',lifetime:'Legacy Lifetime'};
export const state={config:null,client:null,user:null,account:null};
let loading,library,clientReady,modal,refreshTask,previousIdentity=null,accountError='',googleCheck,refreshOwner,clientSetup,initializationTask,initialized=false;
export function el(tag,text,cls){
 const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;
}
export function button(label,fn,cls='lx-button'){
 const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;
}
function link(label,href){const a=el('a',label);a.href=href;return a;}
export function msg(node,text){if(!node)return;node.textContent=text;node.hidden=!text;}
export async function config(){
 if(!loading)loading=fetch(endpoint+'?action=config',{signal:AbortSignal.timeout(8000),credentials:'omit'}).then(async r=>{
  if(!r.ok)throw Object.assign(Error('Account configuration request failed.'),{status:r.status});state.config=await r.json();if(typeof document!=='undefined')document.dispatchEvent(new Event('loox-config'));return state.config;
 }).catch(cause=>{loading=null;throw Error('The LOOX account service is unavailable. Please try again later.',{cause});});
 return loading;
}
const rememberKey='loox-auth-storage',sessionKey='loox-account-v1',recentAccountsKey='loox-recent-accounts-v1';
function recentAccounts(){
 try{
  const parsed=JSON.parse(localStorage.getItem(recentAccountsKey)||'[]');
  if(!Array.isArray(parsed))return [];
  return [...new Set(parsed.filter(value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)).map(value=>value.toLowerCase()))].slice(0,5);
 }catch{return [];}
}
function rememberRecentAccount(email){
 const value=String(email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)||value.length>254)return;
 try{localStorage.setItem(recentAccountsKey,JSON.stringify([value,...recentAccounts().filter(e=>e!==value)].slice(0,5)));}
 catch{/* Blocked storage must not prevent a login. */}
}

const {storage:authStorage,hasStoredSession}=createAuthStorage();
const restoreRecovery=createRestorationRecovery({
 retry:()=>initialize({publicAccess:true,waitForAccount:true}),
 canRetry:()=>hasStoredSession()&&!state.identityVerified&&!state.identityCommit&&
  (typeof navigator==='undefined'||navigator.onLine!==false)&&
  (typeof document==='undefined'||!document.hidden)
});
export async function loadAuthSDK(){
 if(!library)library=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=new URL('../vendor/supabase-2.118.0.js',import.meta.url);const timer=setTimeout(()=>{library=null;s.remove();reject(Error('Account library timed out. Check your connection and retry.'));},15000);s.onload=()=>{clearTimeout(timer);resolve();};s.onerror=()=>{clearTimeout(timer);library=null;reject(Error('Account library could not load.'));};document.head.append(s);});
 await library;
}
async function client(restore=true){
 const [cfg]=await Promise.all([config(),loadAuthSDK()]);if(!cfg.auth)throw Error('Account setup is pending. Free browser tools are available.');
 if(!clientSetup)clientSetup=(()=>{
  const api=window.supabase.createClient(cfg.url,cfg.key,{global:{fetch:authFetch},auth:{storage:authStorage,storageKey:sessionKey,flowType:'pkce',detectSessionInUrl:false}});
  state.client=api;state.identityVerified=false;
  api.auth.onAuthStateChange((event,session)=>{
   if(!state.identityVerified&&!state.identityCommit&&event!=='SIGNED_OUT')return;
   if(!authEventApplies(event,session,authStorage.getItem(sessionKey),Boolean(state.identityCommit)))return;
   const changed=state.user?.id!==session?.user?.id;
   state.user=session?.user||null;
   if(changed){
    // Shared-device drafts must never transfer to the next signed-in account.
    if(previousIdentity && previousIdentity!==session?.user?.id){
     state.account=null;accountError='';state.accountError='';
     try{for(const key of ['loox-image-generator-draft-v2','loox-creative-launch-v1'])sessionStorage.removeItem(key);}catch{/* Reload still clears private in-memory state when storage is unavailable. */}
     if(!state.identityCommit)location.reload();
    }
    previousIdentity=session?.user?.id||null;
    state.account=null;accountError='';renderHeader();document.dispatchEvent(new Event('loox-user'));}
   if(event==='PASSWORD_RECOVERY'){state.recoveryReady=true;setTimeout(()=>auth('reset'),0);}
   if(session&&changed)setTimeout(()=>refresh().catch(()=>{}),0);
  });
  return api;
 })();
 if(!restore)return clientSetup;
 if(!clientReady)clientReady=(async()=>{
  const api=clientSetup;
  let verifiedSnapshot;
  const restored=await verifiedStoredIdentity(api,()=>{
   verifiedSnapshot=JSON.parse(authStorage.getItem(sessionKey)||'null');return verifiedSnapshot;
  });
  // Recheck after the awaited helper, immediately before committing visible identity.
  const currentSnapshot=JSON.parse(authStorage.getItem(sessionKey)||'null');
  if((currentSnapshot?.user?.id||null)!==(restored?.id||null))
   throw Error('Your account changed. Retry to restore the current account.');
  if(currentSnapshot?.access_token!==verifiedSnapshot?.access_token)
   throw Error('Your session refreshed during verification. Please retry.');
  state.user=restored;state.identityVerified=true;previousIdentity=state.user?.id||null;return api;
 })().catch(e=>{clientReady=null;throw e;});
 return clientReady;
}
export async function api(action,body,extra={}){
 const c=await client(),owner=state.user?.id,{data}=await c.auth.getSession();if(!data.session)throw Error('Sign in to continue.');if(data.session.user?.id!==owner)throw Error('Account changed. Please retry.');
 const r=await fetch(endpoint+'?'+new URLSearchParams({action,...extra}),{method:body==null?'GET':'POST',credentials:'omit',
  headers:{Authorization:'Bearer '+data.session.access_token,...(body==null?{}:{'Content-Type':'application/json'})},body:body==null?undefined:JSON.stringify(body),signal:AbortSignal.timeout(action==='cloud_job'?115000:action==='account'?20000:60000)});
 const result=await r.json().catch(()=>({}));if(state.user?.id!==owner)throw Error('Account changed. Please retry.');if(!r.ok){const e=Error(result.error||'Request failed. Please retry.');e.status=r.status;throw e;}return result;
}
export async function refresh(){
 if(!state.user)return;
 const id=state.user.id;if(refreshTask&&refreshOwner===id)return refreshTask;
 refreshOwner=id;
 const task=(async()=>{try{return await api('account');}catch(error){if(state.user?.id!==id||error.status&&error.status<500||typeof navigator!=='undefined'&&!navigator.onLine)throw error;await new Promise(resolve=>setTimeout(resolve,600));return api('account');}})()
 .then(data=>{if(state.user?.id!==id)return;state.account=data;accountError='';state.accountError='';renderHeader();document.dispatchEvent(new Event('loox-account'));})
 .catch(e=>{if(state.user?.id===id){accountError=e.message||'Could not load your account.';state.accountError=accountError;renderHeader();document.dispatchEvent(new Event('loox-account'));}throw e;})
 .finally(()=>{if(refreshTask===task){refreshTask=null;refreshOwner=null;}});
 refreshTask=task;return task;
}

export function dialog(title){
 modal?.close();const d=el('dialog',null,'lx lx-modal'),head=el('header',null,'lx-modal-head'),h=el('h2',title);h.id='lx-dialog-title';d.setAttribute('aria-labelledby',h.id);
 const close=button('×',()=>d.close(),'lx-close');close.setAttribute('aria-label','Close dialog');head.append(h,close);
 const box=el('div',null,'lx-stack');d.append(head,box);document.body.append(d);
 d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();modal=d;return {box,d};
}
export function field(parent,title,type='text',opts={}){
 const wrap=el('label',null,'lx-field'),caption=el('span',title),input=el('input');input.type=type;Object.assign(input,opts);wrap.append(caption,input);parent.append(wrap);return input;
}
export function friendlyAuthError(err){
 const code=String(err?.code||'').toLowerCase(),message=String(err?.message||'');
 if(code==='over_email_send_rate_limit'||/email rate limit exceeded/i.test(message))return 'The verification email limit for LOOX Tools has been reached. Please do not try another email or register repeatedly. If you already verified your account, use Sign in instead. Email delivery will resume when the provider limit resets or when LOOX configures custom email sending.';
 if(code==='email_address_not_authorized'||/email address not authorized/i.test(message))return 'Email signup is temporarily restricted by the email provider. LOOX must configure custom SMTP before registering other addresses.';
 if(['email_exists','user_already_exists'].includes(code))return 'Check your inbox for next steps, or sign in if you already have an account.';
 if(code==='invalid_credentials'||/invalid login credentials/i.test(message))return 'The email or password is incorrect. You can also request a recovery link.';
 if(/rate.limit|too.many/i.test(code+' '+message))return 'Too many attempts. Wait a moment before trying again.';
 if(/expired|otp_expired|flow_state/i.test(code+' '+message))return 'This sign-in or recovery link has expired. Request a new link from LOOX.';
 return 'The account request could not be completed. Check your details and try again.';
}
function withStatus(form,submit,status,call){
 let pending=false,nextAttempt=0,failures=0;
 form.onsubmit=async e=>{e.preventDefault();if(pending||Date.now()<nextAttempt)return;pending=true;submit.disabled=true;submit.setAttribute('aria-busy','true');msg(status,'');try{await call();failures=0;}catch(err){nextAttempt=Date.now()+Math.min(15000,1000*2**Math.min(failures++,4));msg(status,friendlyAuthError(err));}finally{pending=false;submit.disabled=false;submit.setAttribute('aria-busy','false');}};
}
export function auth(mode='login',options={}){
 if(mode==='reset'&&!state.recoveryReady){const {box}=dialog('Password recovery');box.append(el('p','Request a new recovery link to choose a password.'),button('Request recovery email',()=>auth('forgot')));return;}
 ensureAuthStyles();
 const titles={login:'Welcome back',register:'Create your LOOX account',forgot:'Forgot your password?',reset:'Choose a new LOOX password'};
 const switching=mode==='login'&&Boolean(options.switching);
 const previousUserId=state.user?.id||null;
 const previousUserEmail=state.user?.email||null;
 const previousRemembered=authStorage.getItem(rememberKey)!=='session';
 const {box,d}=dialog(switching?'Sign in to another account':titles[mode]);
 if(switching)box.append(el('p','Your current LOOX account stays signed in until the new account is verified.','lx-note'));
 d.classList?.add('lx-auth');box.append(el('p','LOOX AI · YOUR CREATIVE WORKSPACE','lx-auth-brand'));
 const form=el('form',null,'lx-stack');box.append(form);
 const reg=mode==='register', reset=mode==='reset', forgot=mode==='forgot';
 const full=reg&&field(form,'Full name','text',{required:true,maxLength:80,autocomplete:'name'});
 const email=!reset&&field(form,'Email address','email',{required:true,autocomplete:'email',maxLength:254});
 if(email&&mode==='login'&&typeof options.email==='string')email.value=options.email.slice(0,254);
 const pass=!forgot&&field(form,reset?'New password':'Password','password',{required:true,minLength:reg||reset?12:1,maxLength:128,autocomplete:reg||reset?'new-password':'current-password'});
 const confirm=(reg||reset)&&field(form,'Confirm password','password',{required:true,autocomplete:'new-password'});
 if(pass){
  const show=button('Show password',()=>{pass.type=pass.type==='text'?'password':'text';if(confirm)confirm.type=pass.type;show.textContent=pass.type==='text'?'Hide password':'Show password';},'lx-link');
  form.append(show);
 }
 if(confirm){const strength=el('small','Use at least 12 characters, including a letter and a number.');form.append(strength);pass.oninput=()=>{strength.textContent=strong(pass.value)?'Password meets the requirements.':'Use at least 12 characters, including a letter and a number.';};}
 function check(text,checked=false){const l=el('label',null,'lx-check'),c=el('input');c.type='checkbox';c.checked=checked;l.append(c,text);form.append(l);return c;}
 let agreement;
 if(reg){const span=el('span','I agree to the ');const t=link('Terms','terms.html'),p=link('Privacy Policy','privacy-policy.html');t.target=p.target='_blank';span.append(t,' and ',p,'.');agreement=check(span);agreement.required=true;}
 const remember=mode==='login'&&check('Remember me on this device',true);
 const submit=el('button',({register:'Create account',login:'Sign in',forgot:'Send recovery email',reset:'Save password'})[mode],'lx-button lx-primary');
 const note=el('p',null,'lx-note');note.setAttribute('role','status');form.append(submit,note);
 if(!reset){
  if(mode!=='login')box.append(button('Already have an account? Sign in',()=>auth(),'lx-link'));
  if(mode==='login')box.append(button('Create an account',()=>auth('register'),'lx-link'),button('Forgot password?',()=>auth('forgot'),'lx-link'));
 }
 if(mode==='login'||reg){
  const google=button('',async()=>{google.disabled=true;google.setAttribute('aria-busy','true');try{if(reg&&!agreement.checked){msg(note,'Accept the Terms and Privacy Policy before creating an account.');return;}await startGoogleSignIn({remember:remember?.checked??true});}catch(error){msg(note,error.message||'Google sign-in is unavailable.');}finally{google.disabled=false;google.setAttribute('aria-busy','false');}},'lx-button lx-google');
  const icon=el('img');icon.src=new URL('../assets/google-g.png',import.meta.url).href;icon.alt='';icon.width=20;icon.height=20;
  google.append(icon,el('span','Continue with Google'));google.disabled=true;
  const googleNote=el('p','Checking Google sign-in availability…','lx-note');googleNote.setAttribute('role','status');
  const divider=el('div','or continue with email','lx-auth-divider');box.insertBefore?.(google,form);box.insertBefore?.(googleNote,form);box.insertBefore?.(divider,form);
  googleAvailability().then(enabled=>{if(!d.isConnected)return;google.disabled=!enabled;googleNote.textContent=enabled?'Google shares only your basic identity. LOOX does not request Gmail access.':'Google sign-in is not configured yet. Use email sign-in below.';}).catch(()=>{googleNote.textContent='Google sign-in is temporarily unavailable. Email sign-in remains available.';});
 }
 const footer=el('nav',null,'lx-auth-footer');footer.setAttribute('aria-label','Sign-in information');
 for(const [label,url] of [['Home','index.html'],['Terms','terms.html'],['Privacy','privacy-policy.html'],['Cookie Settings','cookie-settings.html']])footer.append(link(label,new URL('../'+url,import.meta.url).href));box.append(footer);
 config().then(cfg=>{if(!cfg.auth){submit.disabled=true;msg(note,'Account setup is pending. You can still use all free browser tools.');}}).catch(e=>msg(note,e.message));
 withStatus(form,submit,note,async()=>{
  if(confirm&&(!strong(pass.value)||pass.value!==confirm.value))throw Error('Use a stronger password and make sure both passwords match.');
  // Commit persistence preferences only after credentials have been verified.
  const c=await client(mode==='reset'),redirect=new URL('../account.html',import.meta.url);
  let result;
  if(reg){result=await c.auth.signUp({email:email.value.trim(),password:pass.value,options:{emailRedirectTo:redirect.href,data:{full_name:full.value.trim(),loox_terms:terms}}});}
  else if(forgot){redirect.searchParams.set('flow','recovery');result=await c.auth.resetPasswordForEmail(email.value.trim(),{redirectTo:redirect.href});}
  else if(reset){result=await c.auth.updateUser({password:pass.value});}
  else {
   // An isolated client keeps failed credentials and MFA challenges from replacing the active account.
   const cfg=await config();
   const candidate=window.supabase.createClient(cfg.url,cfg.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
   let committed=false;
   d.addEventListener('close',()=>{if(!committed)candidate.auth.signOut?.({scope:'local'})?.catch(()=>{});},{once:true});
   result=await candidate.auth.signInWithPassword({email:email.value.trim(),password:pass.value});
   if(result.error)throw result.error;
   if(!result.data?.session)throw Error('Sign-in did not return a session.');
   const assurance=await candidate.auth.mfa.getAuthenticatorAssuranceLevel();
   if(assurance.error)throw assurance.error;
   if(assurance.data?.nextLevel==='aal2'){
    const factors=await candidate.auth.mfa.listFactors();
    if(factors.error)throw factors.error;
    const factor=factors.data?.totp?.find(f=>f.status==='verified');
    if(!factor)throw Error('Use your account recovery method to complete two-factor sign-in.');
    const verificationTitle=d.querySelector?.('h2');if(verificationTitle)verificationTitle.textContent='Two-step verification';
    form.replaceChildren();
    form.append(el('p','Verify your sign-in with the six-digit code from your authenticator app.'));
    submit.textContent='Verify and sign in';
    const code=field(form,'Authenticator code','text',{required:true,maxLength:6,pattern:'[0-9]{6}',inputMode:'numeric',autocomplete:'one-time-code'});
    form.append(submit,note);
    pass.value='';
    await new Promise((resolve,reject)=>{
     let verifying=false,nextAttempt=0;
     form.onsubmit=async event=>{event.preventDefault();if(verifying||Date.now()<nextAttempt)return;verifying=true;submit.disabled=true;try{
      const challenge=await candidate.auth.mfa.challengeAndVerify({factorId:factor.id,code:code.value.trim()});
      if(challenge.error)throw challenge.error;
      result={data:{session:challenge.data,user:result.data.user}};resolve();
     }catch(error){nextAttempt=Date.now()+2000;msg(note,'Code invalid or expired. Use the latest six-digit code and try again in a moment.');}finally{verifying=false;submit.disabled=false;}};
     msg(note,'Enter the six-digit code from your authenticator.');submit.disabled=false;code.focus();
     d.addEventListener('close',()=>reject(Error('Sign-in canceled.')),{once:true});
    });
   }
   const before=authStorage.getItem(rememberKey);
   try{
    if(remember)authStorage.setItem(rememberKey,remember.checked?'local':'session');
    state.identityCommit=true;
    try{const installed=await c.auth.setSession({access_token:result.data.session.access_token,refresh_token:result.data.session.refresh_token});
     if(installed.error)throw installed.error;state.identityVerified=true;state.authRestoreError='';clientReady=Promise.resolve(c);committed=true;
    }finally{state.identityCommit=false;}
   }catch(error){if(before===null)authStorage.removeItem(rememberKey);else authStorage.setItem(rememberKey,before);throw error;}
  }
  if(result.error&&!((forgot||reg)&&['email_exists','user_already_exists','user_not_found'].includes(result.error.code)))throw result.error;
  if(forgot||reg){
   form.replaceChildren(el('p',forgot?'If this email has an account, check your inbox for a recovery link. Only request another email if needed.':'Registration was submitted. Check your inbox for a verification link. After verifying, return to the LOOX website and choose Sign in with the same email and password. Do not register a second time.'));
   if(reg)form.append(button('I already verified my email · Sign in',()=>auth('login'),'lx-button lx-primary'));
   return;
  }
  if(reset){state.recoveryReady=false;state.identityCommit=true;const loggedOut=await c.auth.signOut({scope:'global'});state.identityCommit=false;if(loggedOut.error)throw loggedOut.error;location.replace(new URL('../settings.html#security',import.meta.url).href);return;}
  if(mode==='login'&&remember?.checked){
   if(switching&&previousRemembered&&previousUserEmail)rememberRecentAccount(previousUserEmail);
   rememberRecentAccount(result.data?.user?.email||email.value.trim());
  }
  d.close();
  // Reload creative workspaces after a successful switch to clear previous-user media.
  if(switching&&previousUserId!==(result.data?.user?.id||state.user?.id)){
   location.reload();return;
  }
  await refresh();
 });
}
export function ensureAuthStyles(){if(document.querySelector('link[data-loox-auth-style]'))return;const css=el('link');css.rel='stylesheet';css.href=new URL('./auth-ui.css?v=auth-20261127',import.meta.url).href;css.dataset.looxAuthStyle='';document.head.append(css);}
export function googleAvailability(){if(!googleCheck)googleCheck=config().then(cfg=>cfg.auth?googleAvailable(cfg):false).catch(e=>{googleCheck=null;throw e;});return googleCheck;}
export const getAuthClient=()=>client();
export function emailCallbackClient(cfg){const memory=new Map(),key=sessionKey+'-code-verifier';return window.supabase.createClient(cfg.url,cfg.key,{auth:{storageKey:'loox-email-callback-'+crypto.randomUUID(),storage:{getItem:k=>k.endsWith('-code-verifier')?authStorage.getItem(key):memory.get(k)??null,setItem:(k,v)=>k.endsWith('-code-verifier')?authStorage.setItem(key,v):memory.set(k,v),removeItem:k=>k.endsWith('-code-verifier')?authStorage.removeItem(key):memory.delete(k)},persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,flowType:'pkce'}});}
export async function installVerifiedSession(session,remember){state.identityCommit=true;state.account=null;state.accountError='';try{if(typeof remember==='boolean')authStorage.setItem(rememberKey,remember?'local':'session');const c=await client();const r=await c.auth.setSession(session);if(r.error)throw r.error;if(remember)rememberRecentAccount(state.user?.email);return c;}finally{state.identityCommit=false;}}

export function isolatedOAuthClient(cfg,nonce){return window.supabase.createClient(cfg.url,cfg.key,{auth:{storage:oauthVerifierStorage(nonce),storageKey:'loox-oauth-'+nonce,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,flowType:'pkce'}});}
export async function startGoogleSignIn({remember,reauth=false,returnTo=location.href}={}){
 if(!await googleAvailability())throw Error('Google sign-in is not configured yet. Use email sign-in.');
 await loadAuthSDK();const cfg=await config();
 const attempt=newOAuthAttempt({base:new URL('../index.html',import.meta.url).href,returnTo,owner:state.user?.id||null,remember:rememberChoice(remember,authStorage.getItem(rememberKey)),reauth});
 // Same-tab, short-lived correlation state. If storage is blocked, do not begin a broken redirect flow.
 try{sessionStorage.setItem(oauthAttemptKey,JSON.stringify(attempt));if(!sessionStorage.getItem(oauthAttemptKey))throw Error();}catch{throw Error('Google sign-in needs temporary browser storage. Allow site storage or use email sign-in.');}
 const callback=new URL('../auth-callback.html',import.meta.url);callback.searchParams.set('flow','google');callback.searchParams.set('attempt',attempt.nonce);
 const candidate=isolatedOAuthClient(cfg,attempt.nonce);
 try{const {data,error}=await candidate.auth.signInWithOAuth(googleOAuthOptions(callback.href));if(error)throw error;location.assign(trustedOAuthURL(data.url,cfg));}
 catch{sessionStorage.removeItem(oauthAttemptKey);throw Error('Google sign-in could not start. Please try again.');}
}
function ensureSwitcherStyles(){
 if(document.querySelector('link[data-loox-account-switcher]'))return;
 const style=el('link');style.rel='stylesheet';
 style.href=new URL('./account-switcher.css?v=1',import.meta.url).href;
 style.dataset.looxAccountSwitcher='';document.head.append(style);
}
export function switchAccount(){
 if(!state.user){auth('login');return;}
 document.querySelectorAll('.lx-profile-details[open]').forEach(node=>{node.open=false;});
 ensureSwitcherStyles();
 const currentEmail=String(state.user.email||'').trim().toLowerCase();
 const {box,d}=dialog('Switch account');
 d.classList.add('loox-switch-dialog');
 box.append(el('p','Choose an account. Your current account stays active unless another sign-in succeeds.','loox-switch-note'));
 const current=el('div',null,'loox-switch-current');
 const avatar=el('span',String(state.account?.profile?.name||state.user.user_metadata?.full_name||currentEmail||'L').slice(0,1).toUpperCase(),'loox-switch-avatar');
 avatar.setAttribute('aria-hidden','true');
 const identity=el('span',null,'loox-switch-copy');
 identity.append(el('strong',String(state.account?.profile?.name||state.user.user_metadata?.full_name||'Current account')));
 identity.append(el('small',currentEmail));
 const picture=document.querySelector('[data-loox-account] .lx-avatar img');if(picture){const image=picture.cloneNode();image.alt='';avatar.replaceChildren(image);}
 current.append(avatar,identity,el('span','Current','loox-switch-status'));
 box.append(link('Manage account','settings.html#security'),button('Sign out',signOut,'lx-link'));
 box.append(current);
 const others=recentAccounts().filter(email=>email!==currentEmail);
 if(others.length){
  box.append(el('strong','Other accounts on this device','loox-switch-heading'));
  const list=el('div',null,'loox-switch-list');
  for(const email of others){
   const option=button('',()=>auth('login',{switching:true,email}),'loox-switch-choice');
   const icon=el('span',email.slice(0,1).toUpperCase(),'loox-switch-avatar');icon.setAttribute('aria-hidden','true');
   const copy=el('span',null,'loox-switch-copy');
   copy.append(el('strong',email),el('small','Sign in to switch'));
   option.append(icon,copy);list.append(option);
  }
  box.append(list);
 }
 const another=button('',()=>auth('login',{switching:true}),'loox-switch-add');
 another.append(el('span','+','loox-switch-plus'),el('span','Use another account','loox-switch-copy'));
 box.append(another);
 box.append(el('p','Only previously used email addresses are remembered on this device. Passwords and extra login sessions are not saved by this account chooser.','loox-switch-privacy'));
 if(recentAccounts().length){
  const clear=button('Forget account suggestions',()=>{try{localStorage.removeItem(recentAccountsKey);}catch{}d.close();switchAccount();},'loox-switch-forget');
  box.append(clear);
 }
}
function strong(p){return p.length>=12&&/[a-z]/i.test(p)&&/\d/.test(p);}
function positionAccountMenu(details,menu){
 const rect=details.querySelector('summary').getBoundingClientRect();
 const width=Math.min(300,Math.max(240,window.innerWidth-24));
 menu.style.setProperty('position','fixed','important');
 menu.style.setProperty('inset','auto','important');
 menu.style.setProperty('margin','0','important');
 menu.style.setProperty('width',Math.min(width,window.innerWidth-24)+'px','important');
 menu.style.setProperty('left',Math.max(12,Math.min(rect.right-width,window.innerWidth-width-12))+'px','important');
 const top=Math.max(12,Math.min(rect.bottom+8,window.innerHeight-180));
 menu.style.setProperty('top',top+'px','important');
 menu.style.setProperty('max-height',Math.max(140,window.innerHeight-top-12)+'px','important');
 menu.style.setProperty('overflow-y','auto','important');
 menu.style.setProperty('overscroll-behavior','contain','important');
}
// Shared, compact account header for every LOOX page with [data-loox-account].
// Personal information is visible only after opening the profile avatar.
export function renderHeader(){
 for(const host of document.querySelectorAll('[data-loox-account]')){
  const menuWasOpen=Boolean(host.querySelector('.lx-profile-details[open]'));
  host.replaceChildren();
  host.classList.add('lx-controls','lx-account-header');
  const signedIn=Boolean(state.user);
  const restoring=Boolean(state.authRestoring&&!signedIn),restoreError=Boolean(state.authRestoreError&&!signedIn);
  const balance=state.account?.wallet?.balance;
  const credit=el('span',null,'lx-credit-chip lx-credit-readonly');
  credit.setAttribute('aria-label',signedIn?'Available AI credits':'Sign in to view your credits');
  credit.append(el('span','Credit','lx-credit-label'),
    el('span',' - ','lx-credit-divider'),
    el('strong',signedIn?(balance!=null&&Number.isFinite(Number(balance))?String(balance):state.accountError?'Unavailable':'Loading'):'0','lx-credit-value'));
  host.append(credit);
  const upgrade=button('Upgrade',pricing,'lx-button lx-primary lx-upgrade');
  upgrade.setAttribute('aria-label','View LOOX upgrade plans');
  host.append(upgrade);
  const rewardSlot=el('div',null,'lx-header-reward');rewardSlot.dataset.looxReward='';rewardSlot.hidden=true;host.append(rewardSlot);
  const details=el('details',null,'lx-details lx-profile-details');
  const summary=el('summary',null,'lx-profile-trigger');
  summary.setAttribute('aria-label',signedIn?'Open your account menu':restoring?'Restoring your account':'Sign in or create an account');
  summary.setAttribute('title',signedIn?'Account':'Sign in');
  const name=String(state.account?.profile?.name||state.user?.user_metadata?.full_name||state.user?.email?.split('@')[0]||'Account').trim()||'Account';
  const initial=(signedIn?name:'L').slice(0,1).toUpperCase();
  const avatar=el('span',initial,'lx-avatar');
  avatar.setAttribute('aria-hidden','true');
  if(state.authRestoring&&!signedIn)avatar.classList.add('loox-avatar-loading');
  summary.append(avatar);
  const menu=el('nav',null,'lx-menu lx-profile-menu');
  menu.setAttribute('aria-label','Account options');
  if(signedIn){
   const identity=el('div',null,'lx-profile-identity');
   identity.append(el('strong',name,'lx-profile-name'));
   identity.append(el('span',({basic:'◇ Basic',creator:'✦ Creator',pro:'♛ Pro',business:'◆ Business'})[state.account?.plan]||'◇ Basic','lx-plan-badge'));
   const reward=el('div',null,'lx-return-reward');reward.dataset.looxReward='';identity.append(reward);
   identity.append(el('small',state.user.email||'','lx-profile-email'));
   menu.append(identity);
   const links=el('div',null,'lx-profile-links');
   for(const [id,label] of sections){if(['credits','subscription','history'].includes(id))continue;links.append(link(label,id==='settings'?'settings.html':'account.html#'+id));}
   menu.append(links,link('Billing & Credits','settings.html#billing'));
   const switchButton=button('Switch account',switchAccount,'lx-link lx-profile-switch-account');
   switchButton.setAttribute('aria-label','Switch to another LOOX account');
   menu.append(switchButton);
   const signOutButton=button('Sign out',signOut,'lx-link lx-profile-signout');
   menu.append(signOutButton);
  }else if(restoring){
   const skeleton=el('div',null,'lx-profile-loading');skeleton.setAttribute('role','status');skeleton.setAttribute('aria-label','Verifying your account');
   skeleton.append(el('span',null,'lx-profile-skeleton-icon'),el('span',null,'lx-profile-skeleton-lines'));menu.append(skeleton);
  }else if(restoreError){
   menu.append(el('p','Account service is temporarily unavailable. Your saved session has been kept.','lx-note'));
   menu.append(button('Retry',()=>initialize({publicAccess:true,retry:true}),'lx-button lx-profile-auth'));
   menu.append(button('Sign in again',()=>auth('login'),'lx-link'));
  }else{
   menu.append(el('div','Welcome to LOOX','lx-profile-identity'));
   menu.append(button('Sign in',()=>{details.open=false;auth('login');},'lx-button lx-primary lx-profile-auth'));
   menu.append(button('Create account',()=>{details.open=false;auth('register');},'lx-button lx-profile-auth'));
  }
  details.append(summary,menu);
  if(typeof menu.showPopover==='function'){
   menu.setAttribute('popover','manual');
   details.addEventListener('toggle',()=>{
    if(!details.isConnected||!menu.isConnected)return;
    if(details.open){positionAccountMenu(details,menu);if(!menu.matches(':popover-open'))menu.showPopover();}
    else if(menu.matches(':popover-open'))menu.hidePopover();
   });
  }
  if(menuWasOpen){details.open=true;menu.scrollTop=0;requestAnimationFrame(()=>{if(details.open)menu.scrollTop=0;});}
  host.append(details);
 }
 void syncAccountAvatar(state);
 document.dispatchEvent(new Event('loox-header'));
}
if(typeof document!=='undefined')document.addEventListener('pointerdown',event=>{
 if(event.target.closest('.lx-profile-details'))return;
 document.querySelectorAll('.lx-profile-details[open]').forEach(node=>{node.open=false;});
});
if(typeof document!=='undefined')document.addEventListener('keydown',event=>{
 if(event.key==='Escape')document.querySelectorAll('.lx-profile-details[open]').forEach(node=>{node.open=false;});
});
export async function signOut(){try{state.identityCommit=true;const c=await client();const {error}=await c.auth.signOut({scope:'local'});if(error)throw error;location.assign('index.html');}catch(e){state.identityCommit=false;dialog('Sign out').box.append(el('p','Sign-out could not be completed. Check your connection and retry.'));}}
const sections=[['profile','Account Overview'],['credits','My Credits'],['subscription','Subscription'],['history','Transaction History'],['settings','Account Settings']];
function money(cents){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);}
export async function plans(host){host.replaceChildren(el('p','Explore LOOX Basic, Creator, Pro and Business with monthly billing.'),button('Compare plans and generation counts',pricing,'lx-button lx-primary'));}
export function nextAccountUrl(page){
 const current=(location.pathname.split('/').pop()||'index.html')+location.search+location.hash;
 return page+'?from='+encodeURIComponent(current);
}
export async function buyCredits(){
 if(!document.querySelector('link[data-recharge-style]')){const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./billing/recharge.css',import.meta.url).href;css.dataset.rechargeStyle='';document.head.append(css);}
 const {openRecharge}=await import('./billing/recharge.js?v=settings-2-20261124');return openRecharge({state,api,config,auth,dialog,el,button,refresh});
}
export function pricing(){location.assign(nextAccountUrl('upgrade.html'));}
export async function initialize({publicAccess=false,waitForAccount=true,retry=false}={}){
 if(retry)restoreRecovery.reset();
 const accountPage=!!document.querySelector('[data-dashboard],[data-upgrade-page],[data-settings-page]');
 const needsClient=publicAccess||accountPage||hasStoredSession()||location.search.includes('code=');
 if(!initializationTask&&(!initialized||retry||needsClient&&!state.identityVerified)){
  initializationTask=(async()=>{
   state.authRestoring=hasStoredSession()&&!state.identityVerified;state.authRestoreError='';renderHeader();
   try{if(needsClient)await client();initialized=true;restoreRecovery.succeeded();}
   catch(e){state.authRestoreError=e.message||'Account service unavailable.';restoreRecovery.failed(e);if(accountPage){accountError=state.authRestoreError;state.accountError=accountError;msg(document.querySelector('[data-account-note]'),accountError);}}
   finally{state.authRestoring=false;renderHeader();document.dispatchEvent(new Event('loox-user'));}
  })().finally(()=>{initializationTask=null;});
 }
 if(initializationTask)await initializationTask;
 if(needsClient&&!state.identityVerified&&!state.authRestoreError)return initialize({publicAccess,waitForAccount,retry});
 // Identity is rendered before optional billing/history requests finish.
 if(state.user&&waitForAccount&&!state.account)await refresh().catch(()=>{});
 if(accountPage)drawDashboard();
 const planHost=document.querySelector('[data-pricing]');if(planHost)plans(planHost);
}

function drawDashboard(){
 const host=document.querySelector('[data-dashboard]');if(!host)return;host.replaceChildren();
 if(!state.user){if(state.authRestoreError){host.append(el('p','Account verification is temporarily unavailable. Your saved session has been kept.'),button('Retry',()=>initialize({publicAccess:true,retry:true})));return;}host.append(el('p','Sign in to see your credits, AI jobs and billing history.'),button('Sign in',()=>auth()));return;}
 if(!state.account){host.append(el('p',accountError||'Loading your account…'),button('Retry',()=>{accountError='';drawDashboard();client().then(()=>refresh()).catch(e=>{accountError=e.message||'Unable to load account.';drawDashboard();});},'lx-button'));return;}
 const a=state.account;
 const nav=el('nav',null,'lx-tabs');for(const [id,label] of sections)nav.append(link(label,id==='settings'?nextAccountUrl('settings.html'):'#'+id));host.append(nav);
 function section(id,title){const s=el('section',null,'lx-card');s.id=id;s.append(el('h2',title));host.append(s);return s;}
 section('profile','Account overview').append(el('h3','Welcome, '+a.profile.name),el('p',a.jobs.length+' recent AI actions'),el('p',a.profile.name+' · '+state.user.email),el('p','Plan · '+planName[a.plan]));
 section('credits','My credits').append(el('strong',a.wallet.balance+' available credits','lx-price'),link('Manage Billing & Credits →','settings.html#billing'));
 const jobs=section('usage','Recent AI jobs');if(!a.jobs.length)jobs.append(el('p','No AI jobs yet.'));
 for(const j of a.jobs){const row=el('div',null,'lx-row');row.append(el('span',labels[j.operation]+' · '+j.state));
 if(j.state!=='failed')row.append(button(j.state==='succeeded'?'Open result':'Check status',async()=>{try{const result=await api('status',null,{id:j.id});if(result.url){const d=dialog('Your private result');d.box.append(link('Open PNG',result.url));}await refresh();}catch(e){msg(document.querySelector('[data-account-note]'),e.message);}},'lx-link'));jobs.append(row);}
 const sub=section('subscription','Subscription');sub.append(el('p',a.subscriptions.map(s=>s.status+(s.ends_at?' · ends '+new Date(s.ends_at).toLocaleDateString():'')).join(', ')||planName[a.plan]),button('Upgrade',pricing));
 if(a.subscriptions.length)sub.append(button('Manage or cancel subscription',async()=>{try{location.assign(billingURL((await api('portal',{})).url));}catch(e){msg(document.querySelector('[data-account-note]'),e.message);}}));
 const history=section('history','Transaction history');
 for(const item of a.credits)history.append(el('p',new Date(item.created_at).toLocaleString()+' · '+item.reason+' · '+(item.amount>0?'+':'')+item.amount+' credits'));
 for(const p of a.payments)history.append(el('p',planName[p.plan]+' · '+money(p.amount_cents)+' · '+p.status));
 api('recharge_history').then(data=>{if(!history.isConnected)return;for(const p of data.items)history.append(el('p',p.package_id+' · '+money(p.amount_cents)+' · '+p.status+' · '+p.reference));}).catch(()=>history.append(el('p','Recharge history is temporarily unavailable.')));
 const settings=section('settings','Account settings');
 settings.append(el('p','Update your display name, security and account preferences on the dedicated settings page.'));
 settings.append(link('Open account settings →',nextAccountUrl('settings.html')));

}
if(typeof document!=='undefined'){
document.addEventListener('loox-account',drawDashboard);
document.addEventListener('loox-user',drawDashboard);
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(state.user)refresh().catch(()=>{});else restoreRecovery.resume();});
window.addEventListener('online',()=>{if(state.user)refresh().catch(()=>{});else restoreRecovery.resume();});
if(location.search.includes('payment=return')){const note=document.querySelector('[data-account-note]');if(note)msg(note,'Checkout returned. Credits appear once the payment provider confirms payment.');}
initialize();
}

import './return-rewards.js?v=settings-2-20261124';

if(typeof document!=='undefined'){
document.addEventListener('loox-avatar-change',()=>syncAccountAvatar(state,true));
window.addEventListener('storage',event=>{if(event.key==='loox-avatar-updated')syncAccountAvatar(state,true);});
}

if(typeof window!=='undefined')window.addEventListener('resize',()=>{document.querySelectorAll('.lx-profile-details[open]').forEach(details=>positionAccountMenu(details,details.querySelector('.lx-profile-menu')));});

if(typeof window!=='undefined'){
 let suspended=false,wasHidden=false;
 window.addEventListener('pagehide',event=>{if(event.persisted&&state.user){suspended=true;wasHidden=document.body.hidden;document.body.hidden=true;}});
 window.addEventListener('pageshow',event=>{if(!event.persisted||!suspended)return;suspended=false;let stored;try{stored=JSON.parse(authStorage.getItem(sessionKey)||'null');}catch{}
  if(!stored||stored.user?.id!==state.user?.id||Number(stored.expires_at)*1000<=Date.now()){location.reload();return;}document.body.hidden=wasHidden;
 });
}

if(typeof window!=='undefined')window.addEventListener('storage',event=>{
 if((event.key!==sessionKey&&event.key!==null)||state.identityCommit||state.authRestoring)return;
 let saved;try{saved=JSON.parse(authStorage.getItem(sessionKey)||'null');}catch{}
 if((saved?.user?.id||null)!==(state.user?.id||null)){state.user=null;state.account=null;document.body.hidden=true;location.reload();}
});
