// Bounds UI waits without trusting cached identity or deleting recoverable sessions.
export function withDeadline(promise,ms=12000,message='Account verification is taking too long. Check your connection and retry.'){
 let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
export async function authFetch(input,options={}){
 const signal=options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(8000)]):AbortSignal.timeout(8000);
 return fetch(input,{...options,signal});
}

// Never retry credential rejection or identity mismatch as a transient outage.
export function transientAuthFailure(error){
 if(!error)return false;
 const status=Number(error.status);
 if(status>0)return status===408||status===429||(status>=500&&status<600);
 if(error.cause&&error.cause!==error&&transientAuthFailure(error.cause))return true;
 return ['TypeError','AbortError','TimeoutError','AuthRetryableFetchError'].includes(error.name)||
  /network|failed to fetch|fetch failed|timed? out|taking too long|lock.*(?:timeout|acquir)|session refreshed during verification/i.test(String(error.message||''));
}

// A rotating token for the same owner must be verified again, not mistaken for logout.
export async function verifiedStoredIdentity(api,readStored){
 for(let attempt=0;attempt<2;attempt++){
  const {data,error}=await withDeadline(api.auth.getSession());if(error)throw error;
  if(!data?.session){
   if(readStored())throw Error('Your account changed. Retry to restore the current account.');
   return null;
  }
  const token=data.session.access_token;
  const checked=await withDeadline(api.auth.getUser(token));
  if(checked.error)throw checked.error;
  if(!checked.data?.user)throw Error('Your account could not be verified. Check your connection and retry.');
  const saved=readStored();
  if(!saved||saved.user?.id!==checked.data.user.id||data.session.user?.id!==checked.data.user.id)
   throw Error('Your account changed. Retry to restore the current account.');
  if(saved.access_token===token)return checked.data.user;
 }
 throw Error('Your session refreshed during verification. Please retry.');
}

// Bounded background recovery. Explicit connectivity/visibility events may renew the budget.
export function createRestorationRecovery({retry,canRetry,setTimer=setTimeout,clearTimer=clearTimeout,delays=[1500,5000]}){
 let timer=null,attempts=0,recoverable=false;
 function cancel(){if(timer!==null)clearTimer(timer);timer=null;}
 function reset(){cancel();attempts=0;recoverable=false;}
 function schedule(){
  if(timer!==null||!recoverable||attempts>=delays.length||!canRetry())return;
  timer=setTimer(()=>{
   timer=null;if(!recoverable||!canRetry())return;
   attempts++;Promise.resolve().then(retry).catch(()=>{});
  },delays[attempts]);
 }
 return {
  failed(error){recoverable=transientAuthFailure(error);if(!recoverable){reset();return;}schedule();},
  succeeded:reset,
  reset,
  resume(){if(!recoverable||timer!==null)return;attempts=0;schedule();}
 };
}
