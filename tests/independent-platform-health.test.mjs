import test from 'node:test';
import assert from 'node:assert/strict';
import {gitBlobSha,syncRuns,authorizationRejected,independentHealth} from '../scripts/independent-platform-health.mjs';
const now=Date.parse('2026-12-12T09:00Z'),stamp=m=>new Date(now-m*60000).toISOString();
const sha='a'.repeat(40),other='b'.repeat(40);
const checkpoint={at:stamp(45),sha};
const run=(patch={})=>({id:1,status:'completed',conclusion:'success',event:'workflow_dispatch',head_branch:'main',created_at:stamp(45),updated_at:stamp(44),display_title:'Nintendo sync (workflow_dispatch · cloudflare-1)',...patch});
const health=(patch={})=>independentHealth({platform:'nintendo',checkpoint,liveSha:sha,runs:[run()],pages:[],now,...patch});
test('Git blob identity verifies exact published bytes without decrypting',()=>{
 assert.equal(gitBlobSha(Buffer.from('hello\n')),'ce013625030ba8dba906f756967f9e9ca394464a');
 assert.notEqual(gitBlobSha(Buffer.from('hello')),gitBlobSha(Buffer.from('hello\n')));
 assert.equal(health().state,'healthy');
});
test('successful collection but wrong or missing Pages file only republish',()=>{
 for(const liveSha of [other,null]){
  const h=health({liveSha});assert.equal(h.state,'publication-lag');assert.equal(h.plan.workflow,'pages');assert.equal(h.alert,true);
 }
 assert.equal(health({liveSha:other,pages:[run({status:'queued'})]}).plan,null);
 assert.equal(health({liveSha:other,pages:[run({updated_at:stamp(1)})]}).plan,null);
 assert.equal(health({liveSha:other,checkpoint:{...checkpoint,at:stamp(3)}}).state,'publishing');
});
test('transient collection failure retries only the affected platform',()=>{
 for(const platform of ['nintendo','playstation']){
  const h=health({platform,runs:[run({conclusion:'failure'})],authRejected:false});
  assert.equal(h.plan.workflow,platform+'-sync');assert.equal(h.alert,true);
 }
 assert.equal(health({runs:[run({conclusion:'failure',updated_at:stamp(2)})],authRejected:false}).plan,null);
 assert.equal(health({checkpoint:{...checkpoint,at:stamp(140)}}).plan.workflow,'nintendo-sync');
 assert.equal(health({runs:[run({status:'in_progress'})]}).plan,null);
});
test('confirmed auth rejection never causes new collection, but safe publication remains possible',()=>{
 const failure=run({conclusion:'failure'});
 assert.equal(health({runs:[failure],authRejected:true}).state,'expired');
 assert.equal(health({runs:[failure],authRejected:true}).plan,null);
 assert.equal(health({runs:[failure],authRejected:true,liveSha:other}).plan.workflow,'pages');
 assert.equal(health({runs:[failure]}).state,'unknown');
 assert.equal(health({runs:[failure]}).plan,null);
 assert.equal(authorizationRejected([{steps:[{name:'Record confirmed platform authorization rejection',conclusion:'skipped'}]}]),false);
 assert.equal(authorizationRejected([{steps:[{name:'Record confirmed platform authorization rejection',conclusion:'success'}]}]),true);
});
test('recovery is bounded to two attempts per checkpoint with a thirty-minute cooldown',()=>{
 const cp={...checkpoint,at:stamp(180)},first=health({checkpoint:cp}).plan;
 const attempt=run({display_title:'Nintendo sync (workflow_dispatch · '+first.id+')',created_at:stamp(45),updated_at:stamp(44),conclusion:'failure'});
 assert.equal(health({checkpoint:cp,runs:[attempt,attempt],authRejected:false}).plan,null);
 assert.equal(health({checkpoint:cp,runs:[{...attempt,created_at:stamp(20)}],authRejected:false}).plan,null);
 assert.equal(health({checkpoint:cp,runs:[attempt],authRejected:false}).plan.id,first.id);
 assert.equal(health({checkpoint:{...cp,at:stamp(1441)}}).plan,null);
 const pages=health({liveSha:other}).plan;
 const publishedAttempt=run({display_title:'Playlog deploy (workflow_dispatch · '+pages.id+')'});
 assert.equal(health({liveSha:other,pages:[publishedAttempt,publishedAttempt]}).plan,null);
});
test('missing API results fail closed and diagnostics are excluded',()=>{
 for(const patch of [{checkpoint:null},{liveSha:undefined},{runs:undefined},{pages:null},{checkpoint:{at:stamp(-10),sha}}]){
  const h=health(patch);assert.equal(h.state,'unknown');assert.equal(h.plan,null);
 }
 assert.deepEqual(syncRuns('playstation',[run({display_title:'PlayStation language diagnostic (workflow_dispatch · )'}),run({event:'push'}),run({head_branch:'other'}),run({id:2})]).map(r=>r.id),[2]);
});
test('Xbox recovery never triggers Nintendo hourly bridge',async()=>{
 const {readFile}=await import('node:fs/promises');
 const workflow=await readFile('.github/workflows/sync.yml','utf8');
 assert.match(workflow.split('  dispatch_nintendo:')[1].split('  dispatch_playstation:')[0],/inputs.request_id == ''/);
});
