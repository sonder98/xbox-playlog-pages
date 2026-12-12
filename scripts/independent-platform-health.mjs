import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const minute=60000;
export const PLATFORMS=['nintendo','playstation'];
const marker='Record confirmed platform authorization rejection';
export function gitBlobSha(bytes){
 return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}
export function syncRuns(platform,runs){
 // Diagnostics do not collect a checkpoint. Nintendo push includes a probe.
 return runs.filter(r=>r.event==='workflow_dispatch'&&r.head_branch==='main'&&
  (platform!=='playstation'||!r.display_title?.includes('language diagnostic')))
  .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id);
}
export function authorizationRejected(jobs){
 return jobs.some(j=>j.steps?.some(s=>s.name===marker&&s.conclusion==='success'));
}
const active=r=>r.status!=='completed';
const recent=(r,now,min)=>Number.isFinite(Date.parse(r.updated_at))&&now-Date.parse(r.updated_at)<min*minute;
function allowed(runs,id,now){
 if(runs.some(active))return false;
 const attempts=runs.filter(r=>r.display_title?.endsWith(id+')'));
 return attempts.length<2&&!attempts.some(r=>now-Date.parse(r.created_at)<30*minute);
}
/** Checkpoint age is Git branch commit time, not claimed playtime or decrypted archive time.
 * A read failure is unknown, never a reason to overwrite or reauthorize anything. */
export function independentHealth({platform,checkpoint,liveSha,runs,pages,authRejected,now=Date.now()}){
 const result=(state,message,plan=null,alert=false)=>({platform,state,message,plan,alert});
 const at=Date.parse(checkpoint?.at);
 if(!checkpoint||!Number.isFinite(at)||at>now+5*minute||!(/^[a-f0-9]{40}$/.test(checkpoint.sha))||liveSha===undefined||!Array.isArray(runs)||!Array.isArray(pages))
  return result('unknown','Cannot verify checkpoint or published file; no automatic action.');
 const age=Math.max(0,Math.floor((now-at)/minute)),latest=runs[0],collecting=runs.some(active);
 const behind=liveSha!==checkpoint.sha,failed=latest?.status==='completed'&&latest.conclusion==='failure';
 const label='Checkpoint age: '+age+' min. ';
 const incident=checkpoint.sha.slice(0,16);
 // Do not endlessly retry a very old incident. Scheduled collection remains independent.
 const recoverable=age<=24*60;
 if(behind){
  const id='recover-aux-pages-'+platform+'-'+incident;
  const waiting=collecting||pages.some(active)||pages.some(r=>recent(r,now,10))||age<10;
  const plan=!waiting&&recoverable&&allowed(pages,id,now)?{workflow:'pages',id}:null;
  if(authRejected===true)return result('expired',label+'Authorization rejected; existing checkpoint is not yet published. Reconnect the platform.',plan,true);
  return result(waiting?'publishing':'publication-lag',label+'Published encrypted file does not match the checkpoint.',plan,!waiting||age>=135);
 }
 if(collecting)return result('syncing',label+'Collection running.',null,age>=180);
 if(failed&&authRejected===true)return result('expired',label+'Platform authorization rejected; reconnect in Manage.',null,true);
 if(failed&&authRejected!==false)return result('unknown',label+'Collection failed; authorization diagnostic unavailable. No automatic retry.',null,true);
 if(failed||age>=90){
  const id='recover-aux-'+platform+'-'+incident;
  const waiting=latest&&recent(latest,now,10);
  const plan=!waiting&&recoverable&&allowed(runs,id,now)?{workflow:platform+'-sync',id}:null;
  return result('collection-lag',label+(failed?'Latest collection failed.':'No recent checkpoint.'),plan,failed||age>=135);
 }
 return result('healthy',label+'Published encrypted file matches checkpoint.');
}
function gh(...args){
 return execFileSync('gh',args,{encoding:'utf8',timeout:20000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
}
function api(path){return JSON.parse(gh('api',path));}
function runFeed(repo,workflow,now){
 const since=new Date(now-48*60*minute).toISOString();
 const rows=JSON.parse(gh('api','--paginate','--slurp','repos/'+repo+'/actions/workflows/'+workflow+'.yml/runs?branch=main&per_page=100&created='+encodeURIComponent('>='+since)));
 return rows.flatMap(page=>page.workflow_runs);
}
function checkpointFor(repo,platform){
 // Read only Git metadata, not the encrypted branch contents.
 const branch=api('repos/'+repo+'/branches/'+encodeURIComponent('data/'+platform+'-live'));
 const commit=branch.commit.commit;
 const tree=api('repos/'+repo+'/git/trees/'+commit.tree.sha);
 const file=tree.tree.find(item=>item.path===platform+'-vault.json'&&item.type==='blob');
 if(!file)throw Error('Checkpoint unavailable');
 return {at:commit.committer.date,sha:file.sha};
}
async function liveFileSha(base,platform,fetchImpl=fetch){
 const response=await fetchImpl(base+platform+'-vault.json?health='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(response.status===404)return null;
 if(!response.ok)throw Error('Published file unavailable');
 const bytes=Buffer.from(await response.arrayBuffer());
 return gitBlobSha(bytes);
}
function reconcileIssue(repo,health){
 const title='Playlog '+health.platform+' automatic sync health alert';
 const issues=JSON.parse(gh('issue','list','--repo',repo,'--state','open','--search',title+' in:title','--json','number,title,body'));
 const issue=issues.find(i=>i.title===title);
 if(health.state==='healthy'){
  if(issue)gh('issue','close',String(issue.number),'--repo',repo,'--comment','Published encrypted checkpoint is current and matches the independent branch again.');
 }else if(health.alert){
  const body='State: '+health.state+'\n\n'+health.message+'\n\nCheck Manage and the platform workflow. Existing history is preserved.';
  // Only create once per incident; do not send repetitive hourly comments.
  if(!issue)gh('issue','create','--repo',repo,'--title',title,'--body',body,'--assignee','sonder98');
  else if(!issue.body?.startsWith('State: '+health.state+'\n'))gh('issue','edit',String(issue.number),'--repo',repo,'--body',body);
 }
}
async function main(){
 const repo=process.env.GITHUB_REPOSITORY,base='https://sonder98.github.io/xbox-playlog-pages/',now=Date.now();
 const report=message=>{console.log(message);if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n\n');};
 let pages;
 try{pages=runFeed(repo,'pages',now);}catch{report('::warning::Pages run metadata unavailable; independent recovery skipped.');return;}
 let publishDispatched=false,errors=false;
 for(const platform of PLATFORMS){
  let health;
  try{
   const checkpoint=checkpointFor(repo,platform);
   const runs=syncRuns(platform,runFeed(repo,platform+'-sync',now));
   const latest=runs[0];
   let rejected;
   if(latest?.conclusion==='failure'){
    try{rejected=authorizationRejected(api('repos/'+repo+'/actions/runs/'+latest.id+'/attempts/'+(latest.run_attempt||1)+'/jobs?per_page=100').jobs);}catch{}
   }
   const liveSha=await liveFileSha(base,platform);
   // Re-read branch identity after fetching Pages so a racing checkpoint
   // is not treated as a proven stale publication.
   if(checkpointFor(repo,platform).sha!==checkpoint.sha)throw Error('Checkpoint changed during check');
   health=independentHealth({platform,checkpoint,liveSha,runs,pages,authRejected:rejected,now});
  }catch{
   health={platform,state:'unknown',message:'Could not verify independent checkpoint or workflow metadata; no automatic action.',plan:null,alert:false};
  }
  report(platform+': '+health.state+' — '+health.message);
  try{reconcileIssue(repo,health);}catch{report('::warning::'+platform+' alert update failed.');errors=true;}
  const plan=health.plan;
  if(!plan||plan.workflow==='pages'&&publishDispatched)continue;
  try{
   // Re-check active work immediately before dispatch. A collector's success
   // may already have requested a Pages run during this monitor.
   const fresh=runFeed(repo,plan.workflow,Date.now());
   if(!allowed(fresh,plan.id,Date.now())||(plan.workflow==='pages'&&fresh.some(r=>recent(r,Date.now(),10))))continue;
   const args=['workflow','run',plan.workflow+'.yml','--repo',repo,'--ref','main','-f','request_id='+plan.id];
   if(plan.workflow==='pages')args.push('-f','data_only=true');
   if(plan.workflow==='nintendo-sync')args.push('-f','sync_mechanism=schedule');
   gh(...args);if(plan.workflow==='pages')publishDispatched=true;
   report('Dispatched bounded '+platform+' '+plan.workflow+' recovery.');
  }catch{report('::warning::'+platform+' recovery dispatch failed.');errors=true;}
 }
 if(errors)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
