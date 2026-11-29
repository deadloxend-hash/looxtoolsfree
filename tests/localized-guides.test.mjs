import test from 'node:test';
import assert from 'node:assert/strict';
import {topics,copy} from '../content/editorial.mjs';
import {extraTopics} from '../content/text-tool-topics.mjs';
import {imageTopics,imageTools} from '../content/image-tool-definitions.mjs';
import {localizedGuideCopy,refreshLocalizedGuide} from '../content/localized-guide-copy.mjs';
const all={...topics,...extraTopics,...imageTopics};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
test('localized guidance covers every tool and keeps the introduction distinct from its lead',()=>{
 for(const [slug,t]of Object.entries(all))for(const locale of ['es','fr','de']){
  const value=localizedGuideCopy(slug,t,locale,imageTools.find(d=>d.slug===slug)),i={es:1,fr:2,de:3}[locale];
  assert.equal(value.steps.length,4);assert.ok(value.story.length>70,locale+'/'+slug);
  assert.ok(!value.story.startsWith(t.lead[i]),'Repeated lead: '+locale+'/'+slug);
  assert.equal(new Set(value.steps.map(s=>s[1])).size,4);
  for(const step of value.steps)assert.ok(step[1].length>55,locale+'/'+slug);
 }
});
test('refresh changes only guide paragraphs and is idempotent',()=>{
 const t=all['photo-editor'],locale='de',c=copy.de;
 const oldStory=t.lead[3]+' '+c.stepDetail[0]+' '+c.stepDetail[1],privacy=c.local;
 const original='<head data-keep="yes"></head><main><p>'+esc(t.lead[3])+'</p><p>'+esc(oldStory)+'</p>'+c.stepDetail.map(s=>'<p>'+esc(s)+'</p>').join('')+'<p>'+esc(c.stepDetail[2]+' '+c.stepDetail[3]+' '+privacy)+'</p><img src="original.webp"></main>';
 const next=refreshLocalizedGuide(original,'photo-editor',t,locale,copy);
 assert.ok(next.includes('<head data-keep="yes">'));assert.ok(next.includes('<img src="original.webp">'));
 assert.ok(next.includes('<p>'+esc(t.lead[3])+'</p>'));assert.ok(!next.includes(esc(oldStory)));
 assert.equal(refreshLocalizedGuide(next,'photo-editor',t,locale,copy),next);
});
