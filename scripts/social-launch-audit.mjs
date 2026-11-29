// Deterministic social recovery tests. Accounts, media and API responses are fixtures.
// No real login, publish, payment, credit or generation request is submitted.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const root=process.env.LOOX_AUDIT_URL||'http://127.0.0.1:8765/';
const creator='11111111-1111-4111-8111-111111111111';
const fakeAccount=`
export const state={user:null,config:{models:[],videoModels:[]},account:null,client:{
 auth:{getSession:async()=>({data:{session:null}})},
 from(){let q;const data={data:[]};q=new Proxy({}, {get(_,name){
  if(name==='then')return (resolve,reject)=>Promise.resolve(data).then(resolve,reject);
  if(name==='range')return async()=>{window.__catalogCalls=(window.__catalogCalls||0)+1;if(window.__failCatalog){window.__failCatalog=false;throw Error('Template service temporarily unavailable');}return data;};
  return ()=>q;
 }});return q;}
}};
const fixtureClient=state.client;
export async function initialize(){state.client=fixtureClient;if(window.__returnNoClient){window.__returnNoClient=false;state.client=null;return state;}window.__initializeCalls=(window.__initializeCalls||0)+1;if(window.__failInitialize){window.__failInitialize=false;throw Error('Account service temporarily unavailable');}return state;}
export function auth(){} export async function refresh(){} export async function signOut(){}
export async function api(){return {items:[]};} export async function config(){return {auth:false,billing:false,models:[],videoModels:[]};}
`;
let browser;try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});}catch{browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});}
let checks=0;
async function context(width){
 const c=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
 await c.route(/\/(?:loox-sitewide-nav|loox-experience)\.js(?:\?|$)/,r=>r.fulfill({contentType:'text/javascript',body:''}));
 await c.route(/\/platform\/privacy\.js(?:\?|$)/,r=>r.fulfill({contentType:'text/javascript',body:''}));
 await c.route(/\/platform\/account\.js(?:\?|$)/,r=>r.fulfill({contentType:'text/javascript',body:fakeAccount}));
 await c.route('https://looxtoolfree-backend.vercel.app/api/**',r=>r.fulfill({json:{plan:'basic',auth:false,billing:false,models:[],videoModels:[]}}));
 return c;
}
try{
 for(const width of [360,768,1440]){
  // Initialization and catalog failures both have a usable Retry path.
  {const c=await context(width),p=await c.newPage();await p.addInitScript(()=>{window.__failInitialize=true;});
   await p.goto(root+'templates.html');const retry=p.getByRole('button',{name:'Try again',exact:true});await retry.waitFor();checks++;
   await retry.click();await p.getByText('No templates yet. New creations will appear here soon.',{exact:true}).waitFor();checks++;
   assert.equal(await p.locator('.loox-gallery-grid').getAttribute('aria-busy'),'false');checks++;
   await p.evaluate(()=>{window.__failCatalog=true;});await p.getByRole('button',{name:'Clear filters',exact:true}).click();await retry.waitFor();await retry.click();
   await p.getByText('No templates yet. New creations will appear here soon.',{exact:true}).waitFor();checks++;
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));checks++;await c.close();}
  // Community and Trending recover from a public read failure.
  for(const file of ['community.html','trending.html']){
   const c=await context(width);let failures=1;
   await c.route('https://loox-profile-api.looxai-studio.workers.dev/v1/**',r=>{
    const failed=new URL(r.request().url()).pathname.endsWith('/discover')&&failures-->0;
    return r.fulfill({status:failed?503:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify(failed?{error:'Public feed temporarily unavailable'}:{items:[],has_more:false})});
   });
   const p=await c.newPage();await p.goto(root+file);await p.getByRole('button',{name:'Try again',exact:true}).click();
   await p.getByText('No matching public creations yet. Private generations stay in My Creations.',{exact:true}).waitFor();checks++;
   assert.equal(await p.locator('.community-grid').getAttribute('aria-busy'),'false');checks++;await c.close();
  }
  // The actual Creator page preserves public access and retries failed feeds.
  {const c=await context(width);let failures=1,feedCalls=0;
   await c.route('https://loox-profile-api.looxai-studio.workers.dev/v1/**',r=>{
    const path=new URL(r.request().url()).pathname;let body={},status=200;
    if(path.endsWith('/profile'))body={user_id:creator,username:'launch_creator',display_name:'Launch Creator',is_private:false,posts:0,followers:0,following:0};
    else if(path.endsWith('/feed')){feedCalls++;if(failures-->0){status=503;body={error:'Feed temporarily unavailable'};}else body={items:[],has_more:false};}
    return r.fulfill({status,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify(body)});
   });
   const p=await c.newPage();await p.goto(root+'creator.html?id='+creator);await p.getByRole('button',{name:'Try again',exact:true}).click();
   await p.getByRole('heading',{name:'No posts yet',exact:true}).waitFor();assert.equal(feedCalls,2);checks++;
   assert.equal(await p.getByRole('button',{name:'Edit profile',exact:true}).count(),0,'Visitors must not get owner actions');checks++;await c.close();}
 }
 {const c=await context(390),p=await c.newPage();await p.addInitScript(()=>{window.__returnNoClient=true;});
  await p.goto(root+'templates.html');await p.getByRole('button',{name:'Try again',exact:true}).click();
  await p.getByText('No templates yet. New creations will appear here soon.',{exact:true}).waitFor();checks++;await c.close();
 }
 {const c=await context(390);let reads=0;
  await c.route('https://loox-profile-api.looxai-studio.workers.dev/v1/**',r=>{if(new URL(r.request().url()).pathname.endsWith('/feed'))reads++;return r.fulfill({status:404,headers:{'Access-Control-Allow-Origin':'*'},json:{error:'Creator profile is private or unavailable.'}});});
  const p=await c.newPage();await p.goto(root+'creator.html?id='+creator);await p.getByText('Creator profile is private or unavailable.',{exact:true}).waitFor();assert.equal(reads,0,'A private profile must not fetch a public feed');checks++;await c.close();
 }
 console.log(JSON.stringify({socialRecoveryChecks:checks,failed:0,viewports:[360,768,1440],productionMutations:0}));
}finally{await browser.close();}
