// Refresh only localized guide paragraphs. Keep headers, metadata, artwork and URLs intact.
import fs from 'node:fs';
import {topics,copy} from '../content/editorial.mjs';
import {extraTopics} from '../content/text-tool-topics.mjs';
import {imageTopics,imageTools} from '../content/image-tool-definitions.mjs';
import {refreshLocalizedGuide} from '../content/localized-guide-copy.mjs';
const check=process.argv.includes('--check'),all={...topics,...extraTopics,...imageTopics};let changed=0,checked=0;
for(const [slug,t] of Object.entries(all))for(const locale of ['es','fr','de']){
 const definition=imageTools.find(d=>d.slug===slug);
 for(const file of ['learn/'+locale+'/'+slug+'.html','assets/guides/'+locale+'/'+slug+'.html']){
  const old=fs.readFileSync(file,'utf8'),next=refreshLocalizedGuide(old,slug,t,locale,copy,definition);checked++;
  if(next!==old){changed++;if(!check)fs.writeFileSync(file,next);}
 }
}
console.log(JSON.stringify({checked,changed,mode:check?'check':'write'}));
if(check&&changed)process.exitCode=1;
