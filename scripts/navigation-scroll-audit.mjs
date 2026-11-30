// Scroll/menu regression on anonymous fixture pages; never submit support or AI requests.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.LOOX_AUDIT_URL||'http://127.0.0.1:8772/';
let browser;
try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});}catch{browser=await chromium.launch({headless:true,args:['--no-sandbox']});}
let checks=0;
try{
 for(const width of [390,768,1440])for(const route of ['license.html','terms.html','help.html','support.html']){
  const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'});
  await context.route('https://looxtoolfree-backend.vercel.app/**',r=>r.fulfill({json:{auth:false,billing:false,operations:[],imageModels:[],videoModels:[]}}));
  const page=await context.newPage();
  await page.goto(base+route,{waitUntil:'domcontentloaded'});
  await page.locator('#loox-sitewide-drawer[data-controller="premium"]').waitFor({state:'attached'});
  const header=page.locator('body > #loox-sitewide-header');
  const burger=page.locator('#loox-navigation-bar .loox-sitewide-burger');
  await page.evaluate(()=>window.scrollTo({top:Math.min(1600,document.documentElement.scrollHeight-innerHeight),behavior:'instant'}));
  const y=await page.evaluate(()=>scrollY);
  assert.ok(y>100,route+' must exercise a scrolled document');
  assert.ok(Math.abs((await header.boundingBox()).y)<2,'Header must stay visible before opening '+route+' at '+width);
  const stable=await page.locator('main').evaluate(n=>n.getBoundingClientRect().top);
  if(width<=900){
   {const rect=await burger.boundingBox();await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);}
   await page.waitForFunction(()=>document.documentElement.classList.contains('loox-apps-scroll-locked'));
   const box=await header.boundingBox();
   assert.ok(Math.abs(box.y)<2&&Math.abs(box.x)<2&&Math.abs(box.width-width)<2,'Opening a scrolled drawer must retain the whole header');
   const lockedMain=await page.locator('main').evaluate(n=>n.getBoundingClientRect().top);
   assert.ok(Math.abs(lockedMain-stable)<2,'Lock must not jump the article: '+JSON.stringify({route,width,stable,lockedMain,y,layout:await page.evaluate(()=>({bodyTop:document.body.getBoundingClientRect().top,scroll:scrollY,space:document.querySelector('[data-loox-header-placeholder]')?.getBoundingClientRect().height}))}));
   assert.ok(Math.abs((await page.locator('#loox-sitewide-drawer').boundingBox()).y-64)<2,'Drawer must sit below the header');
   {const rect=await burger.boundingBox();await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);}
   await page.waitForFunction(()=>!document.documentElement.classList.contains('loox-apps-scroll-locked'));
   assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<2,'Closing must restore scroll position');
  }
  // The touch app sheet shares the mobile drawer scroll lock.
  if(width<=900){
  {const rect=await page.locator('#loox-header-actions .loox-mobile-app-trigger').boundingBox();await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);}
  assert.ok(Math.abs((await header.boundingBox()).y)<2,'App launcher must retain the header');
  await page.getByRole('button',{name:'Close apps',exact:true}).click();
  await page.waitForFunction(()=>!document.documentElement.classList.contains('loox-apps-scroll-locked'));
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<2,'App close must restore scroll position');
  }else{
   const rect=await burger.boundingBox();await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
   assert.ok(Math.abs((await header.boundingBox()).y)<2,'Desktop rail toggle must retain the scrolled header');
   assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<2,'Desktop rail toggle must retain scroll position');
  }
  assert.equal(await page.locator('[data-loox-header-placeholder]').count(),0,'No leftover spacer');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow');
  checks++;console.log('PASS '+route+' scrolled menu/app cycle at '+width+'px');
  await context.close();
 }
 console.log('Navigation scroll audit: '+checks+' route/viewport combinations passed.');
}finally{await browser.close();}
