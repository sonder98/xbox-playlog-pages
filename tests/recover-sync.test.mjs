import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {recoveryPlan} from '../scripts/recover-sync.mjs';
const now=Date.parse('2026-11-25T12:00Z');
const status=minutes=>({latestAt:new Date(now-minutes*60000).toISOString(),vaultSha256:String(minutes)});
const runs={pages:[],sync:[]};
test('a failed deployment reuses the verified Release without contacting Xbox',()=>{
 const plan=recoveryPlan(status(180),status(30),runs,now);
 assert.equal(plan.workflow,'pages');
 assert.equal(recoveryPlan(status(180),status(30),{...runs,pages:[{status:'queued'}]},now),null);
 const attempt={display_title:'Playlog deploy (workflow_dispatch · '+plan.id+')',status:'completed',created_at:status(45).latestAt};
 assert.equal(recoveryPlan(null,status(30),{...runs,pages:[attempt,attempt]},now),null);
 assert.equal(recoveryPlan(status(30),status(30),runs,now),null);
});
test('stale collection dispatches sync only when neither a newer checkpoint nor an active sync exists',()=>{
 assert.equal(recoveryPlan(status(180),status(180),runs,now).workflow,'sync');
 assert.equal(recoveryPlan(status(180),status(180),{...runs,sync:[{status:'in_progress'}]},now),null);
 assert.equal(recoveryPlan(status(30),status(120),runs,now),null);
});

test('Xbox recovery distinguishes explicit rejection, unknown diagnostics and transient failures',()=>{
 const failure={status:'completed',conclusion:'failure',created_at:status(30).latestAt};
 for(const authRejected of [true,undefined])assert.equal(recoveryPlan(status(180),status(180),{...runs,sync:[{...failure,authRejected}]},now),null);
 assert.equal(recoveryPlan(status(180),status(180),{...runs,sync:[{...failure,authRejected:false}]},now).workflow,'sync');
 assert.equal(recoveryPlan(status(180),status(30),{...runs,sync:[{...failure,authRejected:true}]},now).workflow,'pages');
});


test('old incidents stop generating extra retries; missing run metadata does not dispatch',()=>{
 for(const live of [null,status(1500)])assert.equal(recoveryPlan(live,status(1500),runs,now),null);
 assert.equal(recoveryPlan(status(180),status(30),{sync:[]},now),null);
});
test('monitor routes events by stable workflow path rather than mutable display titles',()=>{
 const workflow=fs.readFileSync('.github/workflows/sync-health.yml','utf8');
 assert.match(workflow,/startsWith\(github.event.workflow_run.path, '\.github\/workflows\/pages.yml'\)/);
 assert.match(workflow,/startsWith\(github.event.workflow_run.path, '\.github\/workflows\/sync.yml'\)/);
 assert.doesNotMatch(workflow,/github.event.workflow_run.name ==/);
});

test('publication recovery cooldown spans different hourly snapshots',()=>{
 const previous={status:'completed',conclusion:'failure',display_title:'Playlog deploy (workflow_dispatch · recover-pages-'+(now-90*60000)+')',created_at:status(20).latestAt};
 assert.equal(recoveryPlan(status(180),status(5),{...runs,pages:[previous]},now,true),null);
 assert.equal(recoveryPlan(status(180),status(5),{...runs,pages:[{...previous,created_at:status(61).latestAt}]},now,true).workflow,'pages');
});
