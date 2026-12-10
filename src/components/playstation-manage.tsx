import {useEffect,useRef,useState} from 'react';
import {Copy,ClipboardPaste,RefreshCw,Gamepad2} from 'lucide-react';
import {PlayStationMark} from './platform-mark';
import {archiveOwnerProof} from '../vault';
const workerUrl=(import.meta.env.VITE_NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
const NPSSO_URL='https://ca.account.sony.com/api/v1/ssocookie';
type PsnGame={titleId:string;name:string;category:string;hours:number;firstPlayedDateTime:string|null;lastPlayedDateTime:string|null;imageUrl:string|null};
type PsnReport={fetchedAt:string;gameCount:number;totalGameCount:number;ps4Count:number;ps5Count:number;totalHours:number;earliestFirstPlayed:string|null;latestLastPlayed:string|null;trophyTitleCount:number;totalTrophyTitles:number;earnedTrophies:number;definedTrophies:number;sampleTrophy:null|{name:string;platform:string;service:string;groupCount:number;groupNames:string[];earnedCount:number;earnedWithDateCount:number;totalTrophies:number};topGames:PsnGame[]};
type PsnStatus={connected:boolean;connectedAt:string|null;lastVerifiedAt:string|null;games:number;trophyTitles:number;refreshTokenExpiresAt:string|null};
class PsnRequestError extends Error{constructor(message:string,readonly status:number){super(message);}}
async function request(path:string,body?:Record<string,unknown>){
 if(!workerUrl)throw Error('PlayStation 授权服务尚未配置。');
 const ownerProof=await archiveOwnerProof();
 const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),90000);
 let response:Response;
 try{response=await fetch(workerUrl+'/api/psn/'+path,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,ownerProof}),cache:'no-store',signal:controller.signal});}
 catch(e){if(controller.signal.aborted)throw Error('PlayStation 数据验证超时，请稍后重试。');throw e;}
 finally{window.clearTimeout(timer);}
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new PsnRequestError(typeof data.error==='string'?data.error:'PlayStation 服务暂时不可用。',response.status);
 return data;
}
const formatDate=(value:string|null)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
export function PlayStationManage(){
 const [status,setStatus]=useState<PsnStatus|null>(null),[report,setReport]=useState<PsnReport|null>(null);
 const [npsso,setNpsso]=useState(''),[pasteOpen,setPasteOpen]=useState(false),[copyFallback,setCopyFallback]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false);
 const [statusLoading,setStatusLoading]=useState(!!workerUrl),[statusError,setStatusError]=useState('');
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 async function loadStatus(){
  if(!workerUrl){setStatusLoading(false);setStatusError('PlayStation 授权服务地址未配置。');return;}
  setStatusLoading(true);setStatusError('');
  try{const data=await request('auth/status');if(active.current)setStatus(data as PsnStatus);}
  catch(e){if(active.current)setStatusError(e instanceof Error?e.message:'无法读取 PSN 连接状态，请重试。');}
  finally{if(active.current)setStatusLoading(false);}
 }
 useEffect(()=>{void loadStatus();},[]);
 async function copyUrl(){try{await navigator.clipboard.writeText(NPSSO_URL);setCopyFallback(false);setNotice('已复制 NPSSO 地址');setError(false);}catch{setCopyFallback(true);setNotice('');setError(false);}}
 async function syncLibrary(forceArtwork=false){
  setBusy(true);setNotice('正在提交 PlayStation 游戏、奖杯与封面同步任务…');setError(false);
  try{
   const result=await request('sync/dispatch',{requestId:crypto.randomUUID(),forceArtwork});
   if(!active.current)return;
   setNotice('同步任务已提交。游戏数据和封面将保存至独立加密档案，同步成功后更新游戏库。任务编号：'+String(result.requestId||'').slice(0,8));
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'PlayStation 同步任务提交失败。');}}
  finally{if(active.current)setBusy(false);}
 }
 async function verify(useSaved=false){
  if(!useSaved&&!npsso.trim())return;
  setBusy(true);setNotice(useSaved?'正在重新读取 PlayStation 数据…':'正在验证 PSN 账号并读取游戏数据…');setError(false);
  try{
   const result=await request(useSaved?'auth/probe':'auth/verify',useSaved?{}:{npsso:npsso.trim()});
   if(!active.current)return;
   if(!result.report)throw Error('PSN 未返回可用的数据报告。');
   setReport(result.report as PsnReport);setStatus(previous=>({...previous,connected:true,games:result.report.gameCount,trophyTitles:result.report.trophyTitleCount,lastVerifiedAt:result.report.fetchedAt} as PsnStatus));
   setNpsso('');setPasteOpen(false);setNotice('PSN 数据读取成功，已安全保存续期凭证。');
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'PlayStation 数据验证失败。');setNpsso('');}}
  finally{if(active.current)setBusy(false);}
 }
 const lastVerified=status?.lastVerifiedAt?formatDate(status.lastVerifiedAt):'尚未验证';
 return <section className="panel platform-sync-card" data-platform="playstation">
  <header className="platform-sync-card-header">
   <span className="platform-sync-mark"><PlayStationMark/></span>
   <div className="platform-sync-identity"><h2>PlayStation</h2><span>PS4 / PS5 数据同步</span></div>
   <span className={'platform-sync-status'+(busy?' is-syncing':'')}>{busy?'处理中':statusLoading?'检查中':status?.connected?'已连接':statusError?'状态未知':'待连接'}</span>
  </header>
  <div className="platform-sync-meta">
   <div><span>最近验证</span><strong>{lastVerified}</strong><small>{status?.refreshTokenExpiresAt?'凭证有效期至 '+formatDate(status.refreshTokenExpiresAt):'仅读取账号数据，不写入游戏档案'}</small></div>
   <div><span>游戏数量</span><strong>{status?.connected?status.games+' 款':'—'}</strong></div>
  </div>
  {status===null&&<div className="psn-auth-panel">
   <p className="psn-auth-note">{statusLoading?'正在读取已保存的 PSN 授权状态…':'PSN 授权状态暂时无法读取。为避免重复授权，暂不要求重新粘贴 NPSSO。'}</p>
   {statusError&&<p className="inline-error" role="alert">{statusError}</p>}
   <div className="platform-sync-actions">
    <button type="button" className="secondary" disabled={busy||statusLoading} onClick={()=>void loadStatus()}><RefreshCw size={16}/>重新检查连接</button>
    {!statusLoading&&<button type="button" className="primary" disabled={busy} onClick={()=>void syncLibrary(false)}><RefreshCw size={16} className={busy?'spin':''}/>尝试同步游戏、奖杯与封面</button>}
   </div>
  </div>}
  {status!==null&&!status.connected&&<div className="psn-auth-panel">
   <button type="button" className="secondary psn-copy-url" disabled={busy} onClick={()=>void copyUrl()}><Copy size={16}/>复制 NPSSO 地址，在 Edge 打开</button>
   {copyFallback&&<input type="text" readOnly aria-label="NPSSO 地址" value={NPSSO_URL} onFocus={event=>event.currentTarget.select()}/>}
   <p className="psn-auth-note">在 Edge 登录 PlayStation，打开上方地址，复制 JSON 中的 npsso 值，再返回这里粘贴。</p>
   <button type="button" className="primary psn-verify" disabled={busy} aria-expanded={pasteOpen} onClick={()=>{setPasteOpen(value=>!value);setNotice('');setError(false);}}><ClipboardPaste size={16}/>手动粘贴</button>
   {pasteOpen&&<div className="psn-auth-panel">
    <input type="password" aria-label="PSN NPSSO" autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="text" placeholder="粘贴 64 位 NPSSO" value={npsso} onChange={event=>setNpsso(event.target.value)}/>
    <button type="button" className="primary psn-verify" disabled={busy||npsso.trim().length!==64} onClick={()=>void verify(false)}>验证并读取数据</button>
   </div>}
  </div>}
  {status?.connected&&<div className="platform-sync-actions">
   <button type="button" className="primary" disabled={busy} onClick={()=>void syncLibrary(false)}><RefreshCw size={16} className={busy?'spin':''}/>同步游戏、奖杯与封面</button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>void verify(true)}><RefreshCw size={16}/>重新验证 PSN 账号</button>
  </div>}
  {report&&<div className="psn-report">
   <div className="psn-report-grid">
    <div className="psn-report-stat"><span>PS4 游戏</span><strong>{report.ps4Count}</strong></div>
    <div className="psn-report-stat"><span>PS5 游戏</span><strong>{report.ps5Count}</strong></div>
    <div className="psn-report-stat"><span>累计游玩时长</span><strong>{report.totalHours.toLocaleString('zh-CN')} h</strong></div>
    <div className="psn-report-stat"><span>奖杯游戏</span><strong>{report.totalTrophyTitles}</strong></div>
   </div>
   <div className="psn-report-note">
    <strong>奖杯接口验证</strong>
    <p className="psn-auth-note">读取 {report.earnedTrophies} / {report.definedTrophies} 个已解锁 / 总奖杯；抽样游戏：{report.sampleTrophy?.name||'暂无'}，包含 {report.sampleTrophy?.groupCount??0} 个奖杯分组，读取到 {report.sampleTrophy?.earnedWithDateCount??0} 条带解锁时间的记录。</p>
    {report.sampleTrophy&&report.sampleTrophy.groupNames.length>0&&<p className="psn-auth-note">分组：{report.sampleTrophy.groupNames.join(' · ')}</p>}
   </div>
   <div className="psn-report-list">
    <strong>累计时长最多的游戏</strong>
    {report.topGames.slice(0,8).map(game=><div className="psn-report-game" key={game.titleId}>
     {game.imageUrl?<img src={game.imageUrl} alt="" loading="lazy"/>:<span className="platform-sync-mark"><Gamepad2/></span>}
     <div className="psn-report-game-copy"><strong>{game.name}</strong><small>{game.category==='ps5_native_game'?'PS5':'PS4'} · 最近游玩 {formatDate(game.lastPlayedDateTime)}</small></div>
     <span>{game.hours} h</span>
    </div>)}
   </div>
  </div>}
  {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role={error?'alert':'status'}>{notice}</div>}
  <p className="psn-auth-note">说明：使用 PSN 非公开接口读取本人账号数据。游戏、奖杯与封面先写入独立加密档案；不会覆盖 Xbox 或 Nintendo 数据，解锁档案后在统一游戏库展示。NPSSO 不会写入仓库、网页存储或日志。</p>
 </section>;
}
