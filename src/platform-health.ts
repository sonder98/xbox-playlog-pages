// Public Actions metadata is independent of encrypted game archives.
export type HealthPlatform='xbox'|'nintendo'|'playstation'|'steam';
export type HealthRun={id:number;attempt:number;createdAt:string;startedAt:string;updatedAt:string;status:string;conclusion:string|null;displayTitle?:string;authRejected?:boolean;publishFailed?:boolean};
export type HealthFeed={publication?:HealthRun;available:boolean;checkedAt:number;runs:Partial<Record<HealthPlatform,HealthRun>>};
export type HealthState='connected'|'syncing'|'warning'|'expired'|'unknown'|'unconnected';
export type PlatformHealth={state:HealthState;label:string;detail:string;run?:HealthRun};
const paths:Record<string,HealthPlatform>={'.github/workflows/sync.yml':'xbox','.github/workflows/nintendo-sync.yml':'nintendo','.github/workflows/playstation-sync.yml':'playstation','.github/workflows/steam-sync.yml':'steam'};
const base='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions';
export const authMarker='Record confirmed platform authorization rejection';
const validDate=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export function latestPlatformRuns(body:unknown):HealthFeed['runs']{
 const {publication,...runs}=latestRuns(body);
 return runs;
}
function latestRuns(body:unknown){
 const rows=(body as {workflow_runs?:unknown})?.workflow_runs;
 if(!Array.isArray(rows))throw Error('Invalid workflow status response');
 const out:HealthFeed['runs'] & {publication?:HealthRun}={};
 for(const raw of rows){
  const path=typeof raw?.path==='string'?raw.path.split('@')[0]:'';
  const platform=path==='.github/workflows/pages.yml'?'publication':paths[path];
  if(!platform||raw.head_branch!=='main'||!Number.isSafeInteger(raw.id)||raw.id<=0||!validDate(raw.created_at)||!validDate(raw.updated_at)||typeof raw.status!=='string')continue;
  const run:HealthRun={id:raw.id,attempt:Number.isSafeInteger(raw.run_attempt)&&raw.run_attempt>0?raw.run_attempt:1,createdAt:raw.created_at,startedAt:validDate(raw.run_started_at)?raw.run_started_at:raw.created_at,updatedAt:raw.updated_at,status:raw.status,conclusion:typeof raw.conclusion==='string'?raw.conclusion:null,...(typeof raw.display_title==='string'?{displayTitle:raw.display_title}:{})};
  const old=out[platform];if(!old||Date.parse(run.createdAt)>Date.parse(old.createdAt)||(run.createdAt===old.createdAt&&run.id>old.id))out[platform]=run;
 }
 return out;
}
export function confirmedAuthorizationRejection(body:unknown):boolean{
 const jobs=(body as {jobs?:unknown})?.jobs;
 return Array.isArray(jobs)&&jobs.some(j=>Array.isArray(j?.steps)&&j.steps.some((s:any)=>s?.name===authMarker&&s?.conclusion==='success'));
}
const markers=new Map<string,boolean>();
export async function readPlatformHealth(fetchImpl:typeof fetch=fetch,now=Date.now()):Promise<HealthFeed>{
 const request=async(path:string)=>{
  const response=await fetchImpl(base+path,{cache:'no-store',credentials:'omit',headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Workflow status unavailable');
  return response.json();
 };
 try{
  const body=await request('/runs?branch=main&per_page=50');
  const {publication,...runs}=latestRuns(body);
  await Promise.all(Object.values(runs).map(async run=>{
   if(run.status!=='completed'||run.conclusion!=='failure')return;
   const key=run.id+':'+run.attempt;
   if(markers.has(key)){run.authRejected=markers.get(key);return;}
   try{
    const result=await request('/runs/'+run.id+'/attempts/'+run.attempt+'/jobs?per_page=30');
    run.authRejected=confirmedAuthorizationRejection(result);
    run.publishFailed=result.jobs?.some((j:{steps?:{name:string;conclusion:string}[]})=>j.steps?.some(s=>s.conclusion==='failure'&&s.name==='Publish Steam snapshot to GameTime'));
    if(run.publishFailed)return;
    if(markers.size>=30)markers.clear();
    markers.set(key,run.authRejected);
   }catch{/* A failure of the diagnostic API is not evidence of invalid credentials. */}
  }));
  return {available:true,checkedAt:now,runs,publication};
 }catch{return {available:false,checkedAt:now,runs:{}};}
}
const labels:Record<HealthState,string>={connected:'已连接',syncing:'同步中',warning:'同步异常',expired:'授权失效',unknown:'状态未知',unconnected:'待连接'};
export function platformHealth({platform,feed,archiveAt,active=false,credentialPresent,expiresAt,verifiedAt,now=Date.now()}:{
 platform:HealthPlatform;feed:HealthFeed;archiveAt?:string|null;active?:boolean;credentialPresent?:boolean|null;expiresAt?:string|null;verifiedAt?:string|null;now?:number;
}):PlatformHealth{
 const run=feed.runs[platform],age=validDate(archiveAt)?now-Date.parse(archiveAt):Infinity;
 const expired=validDate(expiresAt)&&Date.parse(expiresAt)<=now;
 const result=(state:HealthState,detail:string):PlatformHealth=>({state,label:labels[state],detail,run});
 // Only PSN exposes the actual refresh expiry. Nintendo may use a legacy
 // protected credential, so absence in Worker KV is not proof of expiry.
 if(platform==='playstation'&&credentialPresent===false)return result(archiveAt?'expired':'unconnected',archiveAt?'服务端没有可用的授权凭据，请重新连接账号。':'尚未连接 PlayStation 账号。');
 if(expired)return result('expired','授权凭据已超过服务端返回的有效期，请重新连接账号。');
 if(active||run&&['queued','in_progress','waiting','pending','requested'].includes(run.status))return result('syncing','正在排队或同步数据，完成后自动更新。');
 if(run?.status==='completed'&&run.authRejected&&!(validDate(verifiedAt)&&Date.parse(verifiedAt)>Date.parse(run.updatedAt)))return result('expired','平台明确拒绝了授权凭据，请重新连接账号。');
 if(run?.publishFailed&&feed.publication?.conclusion==='success'&&Date.parse(feed.publication.updatedAt)>Date.parse(run.updatedAt)&&validDate(archiveAt)&&Date.parse(archiveAt)>=Date.parse(run.startedAt)-120000&&age<135*60000)return result('connected','后续发布已恢复，当前档案已更新。');
 if(run?.publishFailed)return result('warning','采集已完成，网站发布未成功。请查看最新发布状态。');
 if(run?.status==='completed'&&run.conclusion!=='success')return result('warning',validDate(verifiedAt)&&Date.parse(verifiedAt)>Date.parse(run.updatedAt)?'账号已重新验证，等待下一次同步成功。':'最近一次同步未成功；尚不能确认是授权失效，请查看任务记录或重试。');
 if(archiveAt&&age>135*60_000)return result('warning','已发布档案超过两小时十五分钟未更新，请检查同步。');
 if(!feed.available||!run||now-feed.checkedAt>5*60_000)return result('unknown','暂时无法核实最近的同步任务，历史档案仍保留。');
 if(run.status==='completed'&&run.conclusion==='success'){
  const published=validDate(archiveAt)&&Date.parse(archiveAt)>=Date.parse(run.startedAt)-2*60_000;
  if(published&&age>=-5*60_000&&age<=135*60_000)return result('connected','最近一次同步成功，已发布档案与任务时间一致。');
  if(now-Date.parse(run.updatedAt)<=10*60_000)return result('syncing','采集任务已完成，等待正式站发布最新档案。');
  return result('warning','采集任务已完成，但未确认对应档案已发布，请检查云端更新。');
 }
 return result('unknown','同步任务状态暂时无法确认。');
}

export function syncAlerts(feed:HealthFeed,now:number){
 if(!feed.available||now-feed.checkedAt>300000)return [];
 const alerts:{label:string;id:number}[]=[];
 const pub=feed.publication;
 if(pub?.status==='completed'&&pub.conclusion==='failure')alerts.push({label:'网站发布异常 · 最新数据可能尚未显示',id:pub.id});
 const names={xbox:'Xbox',nintendo:'Switch',playstation:'PlayStation',steam:'Steam'};
 for(const platform of Object.keys(names) as HealthPlatform[]){
  const run=feed.runs[platform];
  if(run?.conclusion!=='failure'||run.status!=='completed')continue;
  if(run.publishFailed&&pub&&(pub.conclusion==='failure'||Date.parse(pub.updatedAt)>Date.parse(run.updatedAt)))continue;
  const reason=run.authRejected?'授权失效':run.publishFailed?'发布异常':'同步任务失败';
  alerts.push({label:names[platform]+' · '+reason,id:run.id});
 }
 return alerts;
}
