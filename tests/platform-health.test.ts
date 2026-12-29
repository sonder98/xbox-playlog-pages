import test from 'node:test';
import assert from 'node:assert/strict';
import {syncAlerts,latestPlatformRuns,platformHealth,confirmedAuthorizationRejection,authMarker,readPlatformHealth,type HealthFeed,type HealthRun} from '../src/platform-health.ts';
import {isCredentialRejection,markAuthRejected} from '../scripts/platform-auth-health.ts';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
const now=Date.parse('2026-12-11T06:00:00Z'),stamp=(min:number)=>new Date(now-min*60000).toISOString();
const run:HealthRun={id:42,attempt:1,status:'completed',conclusion:'success',createdAt:stamp(40),startedAt:stamp(39),updatedAt:stamp(38)};
const feed=(r:HealthRun|undefined=run,available=true):HealthFeed=>({available,checkedAt:now,runs:r?{xbox:r,nintendo:r,playstation:r}:{}});
const health=(patch:Partial<Parameters<typeof platformHealth>[0]>={})=>platformHealth({platform:'xbox',feed:feed(),archiveAt:stamp(39),now,...patch});
test('fresh actual success is connected; queued and active are syncing',()=>{
 assert.equal(health().state,'connected');
 assert.equal(health({feed:feed({...run,status:'queued',conclusion:null})}).state,'syncing');
 assert.equal(health({active:true}).state,'syncing');
});
test('a historic archive alone cannot claim a current connection',()=>{
 assert.equal(health({feed:{available:false,checkedAt:now,runs:{}}}).state,'unknown');
 assert.equal(health({archiveAt:stamp(136)}).state,'warning');
 assert.equal(health({feed:{...feed(),checkedAt:now-360001}}).state,'unknown');
});
test('failure and authorization rejection are distinct, including after reauthorization',()=>{
 const failed={...run,conclusion:'failure'};
 assert.equal(health({feed:feed(failed)}).state,'warning');
 assert.equal(health({feed:feed({...failed,authRejected:true})}).state,'expired');
 assert.equal(health({feed:feed({...failed,authRejected:true}),verifiedAt:stamp(1)}).state,'warning');
});
test('PSN expiration and missing credential are independent of archived records; Nintendo KV absence is not authoritative',()=>{
 assert.equal(health({platform:'playstation',credentialPresent:true,expiresAt:stamp(1)}).state,'expired');
 assert.equal(health({platform:'playstation',credentialPresent:false}).state,'expired');
 assert.equal(health({platform:'playstation',credentialPresent:false,archiveAt:null}).state,'unconnected');
 assert.equal(health({platform:'nintendo',credentialPresent:false}).state,'connected');
});
test('successful collection with stale publication is not labelled connected',()=>{
 assert.equal(health({archiveAt:stamp(70)}).state,'warning');
 assert.equal(health({archiveAt:stamp(70),feed:feed({...run,updatedAt:stamp(1)})}).state,'syncing');
});
test('workflow records use exact main paths and newest creation time; skipped marker is not rejection',()=>{
 const make=(id:number,workflow:string,created:string,branch='main')=>({id,path:'.github/workflows/'+workflow+'.yml',head_branch:branch,status:'completed',conclusion:'success',created_at:created,updated_at:created});
 const result=latestPlatformRuns({workflow_runs:[make(1,'sync',stamp(90)),make(2,'sync',stamp(30)),make(3,'sync',stamp(1),'dev'),make(4,'pages',stamp(1)),make(5,'playstation-sync',stamp(5)),make(6,'steam-sync',stamp(4))]});
 assert.equal(result.xbox?.id,2);assert.equal(result.playstation?.id,5);assert.equal(result.nintendo,undefined);assert.equal(result.steam?.id,6);assert.equal(platformHealth({platform:'steam',feed:{available:true,checkedAt:now,runs:{steam:run}},archiveAt:stamp(39),now}).state,'connected');
 assert.equal(confirmedAuthorizationRejection({jobs:[{steps:[{name:authMarker,conclusion:'skipped'}]}]}),false);
 assert.equal(confirmedAuthorizationRejection({jobs:[{steps:[{name:authMarker,conclusion:'success'}]}]}),true);
});
test('credential classifier never treats generic 400, 429 or server error as rejected',async()=>{
 assert.equal(await isCredentialRejection(new Response(JSON.stringify({error:'invalid_grant'}),{status:400})),true);
 assert.equal(await isCredentialRejection(new Response('{}',{status:400})),false);
 assert.equal(await isCredentialRejection(new Response('{}',{status:429})),false);
 assert.equal(await isCredentialRejection(new Response('{}',{status:502})),false);
 assert.equal(await isCredentialRejection(new Response('{}',{status:401})),true);
 const dir=mkdtempSync(path.join(tmpdir(),'health-marker-'));
 try{const file=path.join(dir,'out');markAuthRejected({GITHUB_OUTPUT:file});assert.equal(readFileSync(file,'utf8'),'auth_rejected=true\n');}finally{rmSync(dir,{recursive:true,force:true});}
});
test('public workflow feed fails closed on API outage',async()=>{
 assert.equal((await readPlatformHealth(async()=>new Response('{}',{status:403}),now)).available,false);
});

test('separate release failure from Steam collection and recognize a recovery',async()=>{
 const row={id:50,head_branch:'main',status:'completed',conclusion:'failure',created_at:stamp(9),updated_at:stamp(5)};
 const state=await readPlatformHealth(async url=>Response.json(String(url).includes('/attempts/')?{jobs:[{steps:[{name:'Publish Steam snapshot to GameTime',conclusion:'failure'}]}]}:{workflow_runs:[{...row,path:'.github/workflows/steam-sync.yml'},{...row,id:51,path:'.github/workflows/pages.yml'}]}),now);
 assert.equal(state.runs.steam?.publishFailed,true);
 assert.deepEqual(syncAlerts(state,now).map(a=>a.id),[51]);
 state.publication={...run,updatedAt:stamp(1)};
 assert.equal(syncAlerts(state,now).length,0);
 assert.equal(health({platform:'steam',archiveAt:stamp(7),feed:state}).state,'connected');
});
