import {chromium} from 'playwright';import assert from 'node:assert/strict';
let browser;try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});}catch{browser=await chromium.launch({headless:true,args:['--no-sandbox']});}
const base=process.env.LOOX_AUDIT_URL||'http://127.0.0.1:8773/';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
try{for(const width of [320,390,768,1440]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'tests/top-creators-fixture.html');await page.locator('.loox-top-creators[aria-busy="false"]').waitFor();
 assert.equal(await page.locator('.loox-top-creators-rail .loox-top-creator-card').count(),8);
 assert.ok(await page.getByRole('link',{name:'Your profile',exact:true}).isVisible());
 assert.equal(await page.locator('.loox-top-creator-copy img').count(),0,'Creator names must be text, never HTML');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page must not overflow');
 const button=page.locator('[data-follow-creator="'+id(2)+'"]');await button.click();assert.equal(await button.getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'See all',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.locator('.loox-top-creator-card').nth(19).waitFor();
 assert.equal(await dialog.locator('[data-follow-creator="'+id(2)+'"]').getAttribute('aria-pressed'),'true');
 await dialog.getByRole('button',{name:'Load more creators',exact:true}).click();await dialog.locator('.loox-top-creator-card').nth(22).waitFor();assert.equal(await dialog.locator('.loox-top-creator-card').count(),23);
 const box=await dialog.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1,'Dialog must fit viewport');
 await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>document.activeElement.textContent),'See all');
 await page.locator('#fail-follow').click();await button.click();await page.getByText('Fixture follow failed',{exact:true}).waitFor();assert.equal(await button.getAttribute('aria-pressed'),'true','Failed writes must not change follow state');
 await page.locator('#hold-follow').click();await button.click();assert.equal(await button.isEnabled(),false);await page.locator('#switch-account').click();await page.locator('.loox-top-creators[aria-busy="false"]').waitFor();await page.locator('#release-follow').click();
 await page.locator('#signed-out').click();await page.locator('.loox-top-creators[aria-busy="false"]').waitFor();const before=await page.locator('#write-calls').textContent();await page.locator('[data-follow-creator="'+id(3)+'"]').click();assert.equal(await page.locator('#auth-calls').textContent(),'1');assert.equal(await page.locator('#write-calls').textContent(),before);
 assert.deepEqual(errors,[]);console.log('PASS monthly creator cards, safe names, pagination, follow states, account changes and mobile layout: '+width+'px');await context.close();
}}finally{await browser.close();}
