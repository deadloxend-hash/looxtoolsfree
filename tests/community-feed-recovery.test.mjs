import test from 'node:test';
import assert from 'node:assert/strict';
import {Community} from '../platform/community.js';
function fixture(){
 globalThis.document={querySelectorAll:()=>[]};globalThis.location={search:''};
 const grid={children:[],attributes:{},hidden:false,replaceChildren(...nodes){this.children=nodes;},append(n){this.children.push(n);},setAttribute(k,v){this.attributes[k]=v;}};
 const view=Object.assign(Object.create(Community.prototype),{state:{user:null,client:null},creator:null,epoch:0,offset:0,posts:[],sort:'latest',kind:'all',profileOnly:false,query:'',days:30,root:{classList:{toggle(){}},querySelectorAll:()=>[]},grid,status:{textContent:'',hidden:false},more:{hidden:true,disabled:false,textContent:''},card:p=>({dataset:{},post:p}),renderDiscoveryMasonry(){}});
 return view;
}
test('a failed public feed can retry without losing pagination or leaving loading active',async()=>{
 const view=fixture();let calls=0;
 globalThis.fetch=async()=>++calls===1?Response.json({error:'Service temporarily unavailable'},{status:503}):Response.json({items:[{id:'public-post'}],has_more:false});
 await view.load(true);assert.equal(view.more.textContent,'Try again');assert.equal(view.more.hidden,false);assert.equal(view.more.disabled,false);assert.equal(view.grid.attributes['aria-busy'],'false');
 await view.load(false);assert.equal(view.offset,1);assert.equal(view.posts[0].id,'public-post');assert.equal(view.more.hidden,true);assert.equal(view.more.textContent,'Load more');
});
test('a reset clears old cards synchronously and stale requests cannot replace a newer feed',async()=>{
 const view=fixture();view.grid.children=[{post:{id:'old'}}];view.posts=[{id:'old'}];const pending=[];
 globalThis.fetch=()=>new Promise(resolve=>pending.push(resolve));
 const old=view.load(true);assert.equal(view.grid.children.length,0);assert.equal(view.posts.length,0);
 await Promise.resolve();const fresh=view.load(true);await Promise.resolve();
 assert.equal(pending.length,2);pending[1](Response.json({items:[{id:'new'}],has_more:false}));await fresh;
 pending[0](Response.json({items:[{id:'stale'}],has_more:false}));await old;
 assert.deepEqual(view.posts.map(p=>p.id),['new']);assert.equal(view.grid.attributes['aria-busy'],'false');
});
test('a public creator can display artwork, while private or missing profiles stay hidden',()=>{
 const view=fixture();view.creator='creator';view.state.user={id:'visitor'};
 view.setProfileVisibility(null);assert.equal(view.grid.hidden,true);
 view.setProfileVisibility({is_private:true});assert.equal(view.grid.hidden,true);
 view.setProfileVisibility({is_private:false});assert.equal(view.grid.hidden,false);assert.equal(view.status.hidden,false);
 view.state.user={id:'creator'};view.setProfileVisibility({is_private:true});assert.equal(view.grid.hidden,false);
});
