import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseBatch,requestFor,roundStates,allSettled,shouldDefer,waitForRound} from '../scripts/hourly-publish.mjs';
const batch='123456-2';
const parent={id:123456,run_attempt:2,head_branch:'main',event:'workflow_dispatch',path:'.github/workflows/sync.yml',status:'in_progress'};
const job=(status='in_progress',step='in_progress')=>({name:'Publish hourly round',status,steps:[{name:'Wait for independent hourly checkpoints',status:step}]});
const run=(p,patch={})=>({id:9,head_branch:'main',event:'workflow_dispatch',status:'completed',conclusion:'success',display_title:(p==='nintendo'?'Nintendo sync':'PlayStation sync')+' (workflow_dispatch · '+requestFor(p,batch)+')',...patch});
const defer=(patch={})=>shouldDefer({platform:'nintendo',batch,requestId:requestFor('nintendo',batch),parent,jobs:[job()],...patch});
test('only the exact run attempt and platform request can delegate publication',()=>{
 assert.deepEqual(parseBatch(batch),{runId:123456,attempt:2});
 assert.equal(requestFor('playstation',batch),'playstation-cloudflare-123456-2');
 for(const bad of ['',undefined,'123-0','123','abc','../123'])assert.equal(parseBatch(bad),null);
 assert.equal(defer(),true);assert.equal(defer({jobs:[]}),true);
 for(const patch of [{batch:''},{requestId:'manual-id'},{requestId:'cloudflare-123456-1'},{parent:{...parent,run_attempt:1}},{parent:{...parent,path:'.github/workflows/pages.yml'}},{parent:{...parent,event:'push'}},{parent:{...parent,status:'completed'}},{jobs:null},{jobs:[job('completed')]},{jobs:[job('in_progress','completed')]}])assert.equal(defer(patch),false);
});
test('exact child correlation excludes unrelated and older-attempt manual or scheduled runs',()=>{
 const feeds={nintendo:[run('nintendo',{display_title:'Nintendo sync (workflow_dispatch · cloudflare-123456-1)'}),run('nintendo',{head_branch:'other'}),run('nintendo',{status:'in_progress'})],playstation:[run('playstation',{conclusion:'failure'})]};
 assert.deepEqual(roundStates(batch,feeds),{nintendo:'active',playstation:'failure'});
 assert.equal(allSettled(roundStates(batch,feeds)),false);
 feeds.nintendo=[run('nintendo')];assert.equal(allSettled(roundStates(batch,feeds)),true);
 assert.equal(allSettled(roundStates(batch,{nintendo:[],playstation:null})),false);
});
test('wait exits immediately when both independent runs finish, even if one fails',async()=>{
 let pauses=0;const result=await waitForRound(batch,async()=>({nintendo:[run('nintendo',{conclusion:'failure'})],playstation:[run('playstation')]}),{now:()=>0,pause:async()=>{pauses++;}});
 assert.deepEqual(result,{states:{nintendo:'failure',playstation:'success'},timedOut:false});assert.equal(pauses,0);
});
test('hung, absent and unavailable collector metadata never delay publish beyond bounded wait',async()=>{
 let elapsed=0,checks=0;const result=await waitForRound(batch,async()=>{checks++;if(checks===1)throw Error('API unavailable');return {nintendo:[run('nintendo',{status:'in_progress'})],playstation:[]};},{now:()=>elapsed,pause:async ms=>{elapsed+=ms;},waitMs:120,pollMs:8});
 assert.equal(elapsed,120);assert.equal(result.timedOut,true);assert.deepEqual(result.states,{nintendo:'active',playstation:'missing'});
});
test('workflow wiring preserves manual, boundary, late and recovery publish paths',async()=>{
 const x=await readFile('.github/workflows/sync.yml','utf8');
 assert.match(x,/needs: \[sync, dispatch_nintendo, dispatch_playstation\]/);
 assert.match(x,/if: always\(\) && !cancelled\(\) && \(github.event_name == 'workflow_dispatch'/);
 assert.match(x,/if: \$\{\{ !\(github.event_name == 'workflow_dispatch'/);
 assert.equal((x.match(/-f hourly_batch=/g)||[]).length,2);
 assert.match(x,/request_id="hourly-\$GITHUB_RUN_ID-\$GITHUB_RUN_ATTEMPT"/);
 for(const p of ['nintendo','playstation']){
  const child=await readFile('.github/workflows/'+p+'-sync.yml','utf8');
  assert.match(child,/hourly_batch:/);assert.match(child,new RegExp('hourly-publish\\.mjs defer '+p));assert.match(child,/else\s+gh workflow run pages\.yml/);
 }
});
