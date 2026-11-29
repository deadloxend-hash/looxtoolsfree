// Read-only production smoke checks. No credentials, accounts or paid actions are created.
import assert from 'node:assert/strict';
const frontend='https://deadloxend-hash.github.io/looxtoolsfree/';
const backend='https://looxtoolfree-backend.vercel.app/api/loox';
const origin='https://deadloxend-hash.github.io';
const results=[];
async function get(url,headers={}){
 let last;
 for(let n=0;n<2;n++)try{
  const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw Error('HTTP '+response.status+' from '+new URL(url).hostname+new URL(url).pathname);
  return response;
 }catch(error){last=error;if(n===0)await new Promise(r=>setTimeout(r,300));}
 throw last;
}
const health=await (await get(backend+'?action=health')).json();assert.equal(health.ok,true);results.push({check:'backend and database',passed:true});
const response=await get(backend+'?action=config',{Origin:origin});
assert.equal(response.headers.get('access-control-allow-origin'),origin,'Frontend must be allowed by CORS');
const config=await response.json();
assert.equal(config.auth,true);assert.equal(config.billing,false);assert.deepEqual(config.checkoutPlans,[]);
assert.equal(config.launch.payments,false);assert.equal(config.launch.video,false);assert.equal(config.launch.premiumImages,false);
assert.equal(config.videoModels.filter(m=>m.available).length,0);
results.push({check:'free launch gates and image routing',passed:true,freeImageAvailable:!!config.local.available,localReferenceAvailable:!!config.local.referenceAvailable});
for(const file of ['', 'ai-image-landing.html','ai-video-landing.html','ai-video-generator.html','upgrade.html','privacy-policy.html','terms.html','contact.html','robots.txt','sitemap.xml']){
 const r=await get(frontend+file),html=await r.text();
 if(file.includes('ai-video-')){assert.match(html,/AI Video is coming soon/);assert.match(html,/name="robots" content="noindex,follow"/);assert.doesNotMatch(html,/src="platform\/loox-video-generator\.js/);}
 if(file==='upgrade.html')assert.match(html,/name="robots" content="noindex,follow"/);
 if(file==='sitemap.xml')assert.doesNotMatch(html,/<loc>[^<]*(?:ai-video-generator|ai-video-landing|upgrade|account|settings)\.html<\/loc>/);
 results.push({check:file||'utilities home',passed:true});
}
for(const sort of ['latest','trending']){
 const r=await get('https://loox-profile-api.looxai-studio.workers.dev/v1/discover?kind=all&sort='+sort+'&offset=0',{Origin:origin});
 assert.equal(r.headers.get('access-control-allow-origin'),origin);
 const data=await r.json();assert.ok(Array.isArray(data.items));assert.equal(typeof data.has_more,'boolean');
 results.push({check:sort+' public feed',passed:true,items:data.items.length});
}
// Check the same anonymous, public template catalog used by the Templates page.
assert.ok(config.url&&config.key,'Public account configuration must be available');
const r=await get(config.url+'/rest/v1/loox_template_catalog?select=id,title,kind&active=eq.true&limit=1',{apikey:config.key});
const templates=await r.json();assert.ok(Array.isArray(templates));
results.push({check:'anonymous template catalog',passed:true,sampleCount:templates.length});
console.log(JSON.stringify({checks:results.length,results,productionMutations:0}));
