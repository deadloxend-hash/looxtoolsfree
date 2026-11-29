// Disposable browser contexts and intercepted network only; no production credentials.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const base=process.env.LOOX_AUDIT_URL||'http://127.0.0.1:8765/';
let browser;try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});}catch{browser=await chromium.launch({headless:true,args:['--no-sandbox']});}
try{
 for(const width of [320,360,393,768,1365,1920]){
  const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://looxtoolfree-backend.vercel.app/**',r=>r.fulfill({json:{auth:false,billing:false,operations:[],imageModels:[],videoModels:[]}}));
  await page.goto(base+'settings.html');await page.locator('.s2-category').last().waitFor();
  assert.equal(await page.locator('.s2-category').count(),15);
  await page.locator('body.loox-sitewide-active.loox-sidebar-premium').waitFor();
  await page.waitForFunction(()=>!!document.querySelector('link[href*="navigation-layout.css"]')?.sheet);
  const geometry=await page.evaluate(()=>{const box=s=>document.querySelector(s).getBoundingClientRect().toJSON();return {workspace:box('.s2-workspace'),header:box('#loox-navigation-bar'),height:innerHeight,width:innerWidth,scrollHeight:document.documentElement.scrollHeight,leftInset:parseFloat(getComputedStyle(document.body).paddingLeft)||0};});
  assert.ok(geometry.workspace.top>=geometry.header.bottom,'Settings must begin below the header at '+width);
  assert.ok(geometry.workspace.bottom<=geometry.height+1,'Settings must fit below the header at '+width);
  assert.ok(geometry.scrollHeight<=geometry.height+1,'Only Settings panels should scroll at '+width);
  assert.ok(Math.abs(geometry.workspace.x+geometry.workspace.width/2-(geometry.width+geometry.leftInset)/2)<2,'Settings must be centered in the space beside the sidebar at '+width+' '+JSON.stringify(geometry));

  for(const id of ['general','personalization','profile','ai-preferences','notifications','data-controls','privacy','security','devices','connected','billing','storage','accessibility','help','about']){
   await page.goto(base+'settings.html#'+id);await page.locator('#s2-'+id).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow in '+id+' at '+width);
   const panel=await page.locator('#s2-'+id).boundingBox();assert.ok(panel.x>=0&&panel.x+panel.width<=width+1);
  }
  await page.goto(base+'settings.html#accessibility');await page.getByRole('switch',{name:'Reduced motion',exact:true}).check();
  await page.reload();await page.getByRole('switch',{name:'Reduced motion',exact:true}).waitFor();assert.equal(await page.getByRole('switch',{name:'Reduced motion',exact:true}).isChecked(),true);
  await mkdir('audit-artifacts',{recursive:true});await page.goto(base+'settings.html');await page.locator('.s2-sidebar').waitFor();await page.screenshot({path:'audit-artifacts/settings-2-'+width+'.png',fullPage:true});
  await page.getByRole('searchbox',{name:'Search settings'}).fill('password');assert.ok(await page.locator('.s2-category:visible').count()>0);assert.ok(await page.locator('.s2-category:visible').count()<15);
  await page.getByRole('searchbox',{name:'Search settings'}).fill('does-not-exist-unique');await page.locator('.s2-no-results').waitFor();
  assert.deepEqual(errors,[]);await context.close();console.log('Settings 2.0: 15 categories, search, accessibility persistence and overflow passed at '+width+'px');
 }

// A failed wallet must not block profile/security; a manual retry must recover.
{
 let calls=0;
 const context=await browser.newContext({viewport:{width:360,height:850}}),page=await context.newPage();
 await page.addInitScript(()=>localStorage.setItem('loox-account-v1',JSON.stringify({access_token:'fixture-token',user:{id:'00000000-0000-4000-8000-000000000001',email:'fixture@example.com'},expires_at:Math.floor(Date.now()/1000)+3600})));
 await page.route('**/vendor/supabase-2.118.0.js',r=>r.fulfill({contentType:'application/javascript',body:`window.supabase={createClient(){const session={access_token:'fixture-token',user:{id:'00000000-0000-4000-8000-000000000001',email:'fixture@example.com',email_confirmed_at:'2026-11-01'}};return {auth:{onAuthStateChange(){return {}},getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session.user}}),mfa:{listFactors:async()=>({data:{totp:[]}})}}}}};`}));
 await page.route('https://loox-profile-api.looxai-studio.workers.dev/**',r=>r.fulfill({json:{username:'fixture',display_name:'Fixture',notifications_enabled:true,is_private:true}}));
 await page.route('https://looxtoolfree-backend.vercel.app/**',r=>{
  const action=new URL(r.request().url()).searchParams.get('action');
  if(action==='config')return r.fulfill({json:{auth:true,url:'https://fixture.supabase.co',key:'public-fixture',billing:false}});
  if(action==='account'){calls++;if(calls<=2)return r.fulfill({status:503,json:{error:'Billing temporarily unavailable.'}});return r.fulfill({json:{profile:{name:'Fixture'},wallet:{balance:47},plan:'basic',credits:[],payments:[],subscriptions:[]}});}
  if(action==='security_summary')return r.fulfill({json:{sessions:[],activity:[],deletion:{requires_support:true}}});
  return r.fulfill({json:{items:[]}});
 });
 await page.goto(base+'settings.html#billing');await page.getByText('Billing temporarily unavailable.',{exact:true}).waitFor();
 assert.equal(calls,2,'Exactly one automatic wallet retry is allowed');
 await page.getByRole('button',{name:'Retry billing',exact:true}).click();
 await page.locator('#lp-billing-balance').getByText('47',{exact:true}).waitFor();assert.equal(calls,3);
 await context.close();console.log('Billing failure recovery: bounded automatic retry and manual retry preserved the authoritative balance.');
}

// Native Community/Trending headers share the compact wallet and right-side grouping.
for(const width of [360,768,900,1365,1920]){
 const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'}),page=await context.newPage();
 await context.route('https://looxtoolfree-backend.vercel.app/**',r=>r.fulfill({json:{auth:false,billing:false,models:[],videoModels:[]}}));
 await context.route('https://loox-profile-api.looxai-studio.workers.dev/**',r=>r.fulfill({json:{items:[],has_more:false}}));
 for(const file of ['community.html','trending.html']){
  await page.goto(base+file);await page.locator('#loox-header-actions .lx-profile-trigger').waitFor();
  await page.locator('.loox-sitewide-credit-bundle .lx-upgrade').waitFor({state:'attached'});
  const geometry=await page.evaluate(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON();return {dock:rect('#loox-navigation-bar>.loox-sitewide-credit-dock'),bundle:rect('.loox-sitewide-credit-bundle'),actions:rect('#loox-header-actions'),search:rect('#loox-header-actions .loox-sitewide-search'),labelVisible:getComputedStyle(document.querySelector('.loox-sitewide-credit-bundle .lx-credit-label')).display!=='none',overflow:document.documentElement.scrollWidth>innerWidth+1};});
  assert.equal(geometry.overflow,false,'Header overflow on '+file+' at '+width);
  if(width>790){
   assert.ok(geometry.dock.left>width*.55,'Wallet must sit on the right on '+file+' at '+width);
   assert.ok(geometry.dock.right<=geometry.actions.left+1&&geometry.actions.left-geometry.dock.right<=12,'Wallet must be adjacent to header actions on '+file+' at '+width);
   assert.equal(geometry.bundle.height,35,'Wallet must use the shared compact style');assert.equal(geometry.labelVisible,false);
  }else assert.equal(geometry.dock.width,0,'Mobile wallet stays in the account menu');
 }
 // Embedded Settings fills its dialog and returns to the mounted page when closed.
 if(width===1365){
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  const frame=page.frameLocator('#loox-settings-overlay iframe');await frame.locator('.s2-workspace').waitFor();
  const bounds=await frame.locator('.s2-workspace').evaluate(el=>({bottom:el.getBoundingClientRect().bottom,height:innerHeight,scrollHeight:document.documentElement.scrollHeight}));
  assert.ok(bounds.bottom<=bounds.height+1&&bounds.scrollHeight<=bounds.height+1,'Embedded Settings fits without document overflow');
  await frame.getByRole('link',{name:'Close settings',exact:true}).click();await page.locator('#loox-settings-overlay').waitFor({state:'detached'});
  assert.ok(page.url().endsWith('trending.html'),'Closing Settings preserves the current page');
 }
 await context.close();console.log('Native wallet alignment and responsive header passed at '+width+'px');
}

}finally{await browser.close();}
