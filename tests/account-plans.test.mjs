import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
test('all four plans render before configuration loads, then initialize estimates',async()=>{
 const nodes=[];
 class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.value='';nodes.push(this);}
  append(...items){this.children.push(...items);if(this.tag==='select'&&!this.value&&items[0])this.value=String(items[0].value);}
  replaceChildren(...items){this.children=[];this.append(...items);}
  get options(){return this.children;}
  setAttribute(k,v){this.attributes[k]=v;}
  before(){} addEventListener(){}
 }
 const ids=Object.fromEntries(['lp-credit-estimator','lp-plan-grid','lp-billing-notice','lp-estimate-model','lp-estimate-duration','lp-estimate-note'].map(id=>[id,new Element(id.includes('model')||id.includes('duration')?'select':'div')]));
 let called=false;
 const context={console,URL,URLSearchParams,Intl,document:{getElementById:id=>ids[id],createElement:t=>new Element(t),body:{hasAttribute:key=>key==='data-account-upgrade'},querySelectorAll:()=>nodes.filter(n=>n.className==='lp-plan-estimates'),addEventListener(){},referrer:''},location:{href:'https://example.com/upgrade.html',search:'',pathname:'/upgrade.html',origin:'https://example.com'},state:{user:null},config:()=>{called=true;return Promise.resolve({plans:[],videoModels:[{id:'grok_video',name:'Grok',available:true,durationOptions:[5],creditCosts:{5:11},minimumPlan:'creator',capabilities:{resolution:'720p'}}]});}};
 const source=fs.readFileSync(new URL('../platform/account-pages.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
 vm.runInNewContext(source,context);assert.equal(called,true);assert.equal(ids['lp-credit-estimator'].hidden,true);assert.equal(ids['lp-plan-grid'].children.length,4);
 assert.match(ids['lp-plan-grid'].children[3].children.map(n=>n.textContent||'').join(' '),/LOOX Business/);
 const preview=ids['lp-plan-grid'].children.slice(1);
 const flat=n=>[n.textContent||'',...n.children.map(flat)].join(' ');
 for(const [i,card]of preview.entries()){
  assert.equal(card.dataset.preview,'true');
  assert.match(flat(card),new RegExp(['2,000','6,000','15,000'][i]));
  assert.match(flat(card),/Draft allowance/);assert.match(flat(card),/Planning examples only/);assert.match(flat(card),/not confirmed launch allowances/);assert.match(flat(card),/Daily limits and local GPU availability/);assert.match(flat(card),new RegExp('Up to '+['400','1,200','3,000'][i]+' videos'));assert.match(flat(card),new RegExp('Up to '+['13','40','100'][i]+' videos'));assert.doesNotMatch(flat(card),/unlimited local images/i);assert.doesNotMatch(flat(card),/Billed monthly|Credits arrive after|Spend the whole/);
  const link=card.children.find(n=>n.className==='lp-model-check');assert.equal(link.href,'ai-image-landing.html#image-models');
  assert.equal(card.children.find(n=>n.tag==='button').disabled,true);
 }
 await Promise.resolve();assert.equal(ids['lp-credit-estimator'].hidden,false);assert.equal(ids['lp-plan-grid'].children.length,4);assert.equal(ids['lp-estimate-model'].options[0].value,'grok_video');
});
