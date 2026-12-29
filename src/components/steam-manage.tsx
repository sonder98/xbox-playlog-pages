import {useEffect,useState} from 'react';
import {RefreshCw,Image as ImageIcon,Images,ChevronRight} from 'lucide-react';
import {SteamMark} from './platform-mark';
import {archiveOwnerProof} from '../vault';
import {platformHealth,type HealthFeed} from '../platform-health';
import {steamSyncHistory} from '../steam-history';
import {steamCoverCandidates,type SteamLibrary} from '../steam';
import {PlatformCardStatus,PlatformHealthBadge,PlatformMoreMenu} from './platform-health-badge';
const workerUrl=(import.meta.env.VITE_NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
const syncTime=(value:string|undefined)=>value?new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
export function SteamManage({library,healthFeed,healthNow,onCheckHealth,onManageCovers,onRetry}:{library:SteamLibrary|null;healthFeed:HealthFeed;healthNow:number;onCheckHealth:()=>void;onManageCovers:()=>void;onRetry:()=>void}){
 const [busy,setBusy]=useState(false),[pending,setPending]=useState<{id:string;at:number}|null>(null),[notice,setNotice]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{
  if(!pending)return;
  if(steamSyncHistory(library?.archive).some(entry=>entry.requestId===pending.id)){setPending(null);setNotice('同步完成');setError(false);return;}
  const run=healthFeed.runs.steam;
  if(run?.displayTitle?.includes(pending.id)&&run.status==='completed'&&run.conclusion!=='success'){setPending(null);setError(true);setNotice('Steam 同步未成功，请查看任务记录或重试。');return;}
  if(healthNow-pending.at>65*60_000){setPending(null);setNotice('同步结果暂未确认，请检查云端更新。');}
 },[pending,library,healthFeed,healthNow]);
 const health=platformHealth({platform:'steam',feed:healthFeed,archiveAt:library?.fetchedAt,active:busy||!!pending,now:healthNow});
 async function dispatch(refreshArtwork:boolean){
  if(busy||pending)return;setBusy(true);setError(false);setNotice('');
  try{
   if(!workerUrl)throw Error('Steam 同步服务尚未配置。');
   const ownerProof=await archiveOwnerProof(),id=crypto.randomUUID();
   const response=await fetch(workerUrl+'/api/steam/sync/dispatch',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({ownerProof,requestId:id,refreshArtwork}),cache:'no-store',signal:AbortSignal.timeout(20000)});
   const result=await response.json().catch(()=>({}));if(!response.ok||result.ok!==true)throw Error(typeof result.error==='string'?result.error:'Steam 同步提交失败。');
   setPending({id,at:Date.now()});setNotice('同步任务已提交');onCheckHealth();
  }catch(e){setError(true);setNotice(e instanceof Error?e.message:'Steam 同步提交失败。');}
  finally{setBusy(false);}
 }
 const disabled=busy||!!pending||health.state==='syncing';
 return <section className="panel platform-sync-card steam-sync-card" data-platform="steam">
  <div className="platform-card-desktop">
   <header className="platform-sync-card-header"><span className="platform-sync-mark"><SteamMark/></span><div className="platform-sync-identity"><h2>Steam</h2></div><PlatformHealthBadge health={health} onCheck={onCheckHealth}/></header>
   <div className="platform-sync-meta"><div><span>最近同步</span><strong>{library?new Date(library.fetchedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步'}</strong></div><div><span>游戏数量</span><strong>{library?library.archive.games.length+' 款':'—'}</strong></div></div>
   <div className="platform-sync-actions"><button type="button" className="primary" disabled={disabled} onClick={()=>void dispatch(false)}><RefreshCw size={16} className={disabled?'spin':''}/>立即同步</button><button type="button" className="secondary" disabled={disabled} onClick={()=>void dispatch(true)}><ImageIcon size={16}/>刷新封面</button></div>
   <div className="platform-sync-actions steam-secondary-actions"><button type="button" className="secondary steam-cover-manager-entry" aria-label="Steam 封面管理" onClick={library?onManageCovers:onRetry}><Images size={16}/><span>封面管理{library?' · '+library.archive.games.filter(game=>steamCoverCandidates(game).length>0).length+' 款可更换':''}</span><ChevronRight size={16}/></button></div>
   {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role={error?'alert':'status'}>{notice}</div>}
  </div>
  <div className="platform-card-mobile">
   <header className="platform-sync-card-header"><span className="platform-sync-mark"><SteamMark/></span><div className="platform-sync-identity"><h2>Steam</h2></div><button type="button" className="platform-card-sync" aria-label="立即同步" disabled={disabled} onClick={()=>void dispatch(false)}><RefreshCw size={18} className={disabled?'spin':''}/></button></header>
   <div className="platform-card-middle"><PlatformCardStatus health={health}/><p className="platform-card-meta">{library?library.archive.games.length:0} 款 <span>·</span> {syncTime(library?.fetchedAt)} 同步</p></div>
   <div className="platform-card-footer"><button type="button" className="platform-card-action" aria-label="Steam 封面管理" disabled={!library} onClick={library?onManageCovers:onRetry}><Images size={16}/><span>封面管理</span><ChevronRight size={15}/></button><PlatformMoreMenu items={[{label:'刷新封面',icon:<ImageIcon size={16}/>,onSelect:()=>void dispatch(true),disabled}]}/></div>
   {notice&&<p className={'platform-card-notice'+(error?' is-error':'')} role={error?'alert':'status'}>{notice}</p>}
  </div>
 </section>;
}
