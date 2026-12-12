// Coordinate publication, not collection. Each platform commits independently.
// On uncertain metadata or an expired coordinator, prefer an extra publish
// over delaying a successfully saved checkpoint.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
const platforms=['nintendo','playstation'];
const names={nintendo:'Nintendo sync',playstation:'PlayStation sync'};
export function parseBatch(batch){
 const m=/^([1-9]\d{0,15})-([1-9]\d{0,5})$/.exec(batch||'');
 return m?{runId:Number(m[1]),attempt:Number(m[2])}:null;
}
export function requestFor(platform,batch){
 if(!platforms.includes(platform)||!parseBatch(batch))return null;
 return (platform==='nintendo'?'cloudflare-':'playstation-cloudflare-')+batch;
}
export function roundStates(batch,feeds){
 return Object.fromEntries(platforms.map(p=>{
  const id=requestFor(p,batch);
  const runs=feeds[p];
  if(!id||!Array.isArray(runs))return [p,'unknown'];
  const run=runs.filter(r=>r.head_branch==='main'&&r.event==='workflow_dispatch'&&r.display_title===names[p]+' (workflow_dispatch · '+id+')').sort((a,b)=>b.id-a.id)[0];
  return [p,!run?'missing':run.status==='completed'?(run.conclusion||'unknown'):'active'];
 }));
}
export function allSettled(states){
 return platforms.every(p=>!['missing','unknown','active',undefined].includes(states[p]));
}
export function shouldDefer({platform,batch,requestId,parent,jobs}){
 const parsed=parseBatch(batch);
 if(!parsed||!requestFor(platform,batch)||requestFor(platform,batch)!==requestId||!Array.isArray(jobs))return false;
 if(parent?.id!==parsed.runId||parent.run_attempt!==parsed.attempt||parent.head_branch!=='main'||parent.event!=='workflow_dispatch'||parent.path?.split('@')[0]!=='.github/workflows/sync.yml'||parent.status==='completed')return false;
 const publisher=jobs.find(j=>j.name==='Publish hourly round');
 // The auxiliary checkpoint was committed BEFORE this check. If the wait
 // step is still pending, the coordinator's eventual dispatch includes it.
 // If it already ended (including timeout), publish independently.
 if(!publisher)return parent.status==='in_progress'||parent.status==='queued'||parent.status==='pending';
 if(publisher.status==='completed')return false;
 const wait=publisher.steps?.find(s=>s.name==='Wait for independent hourly checkpoints');
 return !wait||['pending','queued','in_progress'].includes(wait.status);
}
function gh(...args){
 return execFileSync('gh',args,{encoding:'utf8',timeout:12000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
}
const api=path=>JSON.parse(gh('api',path));
export async function waitForRound(batch,readFeeds,{now=Date.now,pause=sleep,waitMs=120000,pollMs=8000}={}){
 const deadline=now()+waitMs;
 let states;
 do{
  try{states=roundStates(batch,await readFeeds());}catch{states={nintendo:'unknown',playstation:'unknown'};}
  if(allSettled(states))return {states,timedOut:false};
  if(now()>=deadline)break;
  await pause(Math.min(pollMs,deadline-now()));
 }while(true);
 return {states,timedOut:true};
}
async function main(){
 const [command,...args]=process.argv.slice(2),repo=process.env.GITHUB_REPOSITORY;
 if(command==='defer'){
  const [platform,batch,requestId]=args,parsed=parseBatch(batch);
  if(!parsed||requestFor(platform,batch)!==requestId){process.exitCode=1;return;}
  try{
   const parent=api('repos/'+repo+'/actions/runs/'+parsed.runId);
   const {jobs}=api('repos/'+repo+'/actions/runs/'+parsed.runId+'/attempts/'+parsed.attempt+'/jobs?per_page=100');
   process.exitCode=shouldDefer({platform,batch,requestId,parent,jobs})?0:1;
  }catch{console.warn('Hourly coordinator unavailable; use independent publication.');process.exitCode=1;}
 }else if(command==='wait'){
  const [batch]=args;
  if(!parseBatch(batch))throw Error('Invalid hourly round ID');
  const result=await waitForRound(batch,async()=>Object.fromEntries(platforms.map(p=>[p,api('repos/'+repo+'/actions/workflows/'+p+'-sync.yml/runs?branch=main&event=workflow_dispatch&per_page=50').workflow_runs])));
  console.log('HOURLY_PUBLICATION '+JSON.stringify({batch,...result}));
  if(result.timedOut)console.warn('::warning::Hourly wait limit reached; publish available checkpoints. Late collectors retain independent publication.');
 }else throw Error('Unknown hourly publication command');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
