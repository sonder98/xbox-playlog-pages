import {useEffect,useRef,useState} from 'react';
import {Copy,ClipboardPaste,RefreshCw} from 'lucide-react';
import {PlayStationMark} from './platform-mark';
import {archiveOwnerProof} from '../vault';
import type {PlayStationLibrary} from '../playstation';
import {platformHealth,type HealthFeed} from '../platform-health';
import {PlatformCardStatus,PlatformHealthBadge} from './platform-health-badge';
import {Modal} from './game';
const workerUrl=(import.meta.env.VITE_NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
const NPSSO_URL='https://ca.account.sony.com/api/v1/ssocookie';
type PsnStatus={connected:boolean;connectedAt:string|null;lastVerifiedAt:string|null;games:number;trophyTitles:number;refreshTokenExpiresAt:string|null};
class PsnRequestError extends Error{constructor(message:string,readonly status:number){super(message);}}
async function request(path:string,body?:Record<string,unknown>,timeoutMs=90000){
 if(!workerUrl)throw Error('PlayStation 授权服务尚未配置。');
 const ownerProof=await archiveOwnerProof(),controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),timeoutMs);let response:Response;
 try{response=await fetch(workerUrl+'/api/psn/'+path,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,ownerProof}),cache:'no-store',signal:controller.signal});}
 catch(e){if(controller.signal.aborted)throw Error(path==='auth/status'?'PlayStation 连接状态查询超时，账号授权状态暂时无法读取，不代表账号失效。':'PlayStation 请求超时，请稍后重试。');throw e;}
 finally{window.clearTimeout(timer);}
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new PsnRequestError(typeof data.error==='string'?data.error:'PlayStation 服务暂时不可用。',response.status);return data;
}
const syncTime=(value:string|undefined)=>value?new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
const fullTime=(value:string|undefined)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步';
export function PlayStationManage({library,healthFeed,healthNow,onCheckHealth}:{library:PlayStationLibrary|null;healthFeed:HealthFeed;healthNow:number;onCheckHealth:()=>void}){
 const [status,setStatus]=useState<PsnStatus|null>(null),[npsso,setNpsso]=useState(''),[pasteOpen,setPasteOpen]=useState(false),[copyFallback,setCopyFallback]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false),[statusLoading,setStatusLoading]=useState(false),[statusError,setStatusError]=useState(''),[authOpen,setAuthOpen]=useState(false);
 const [isMobile,setIsMobile]=useState(()=>window.matchMedia('(max-width:700px)').matches);
 const active=useRef(true),statusRequest=useRef<Promise<void>|null>(null);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{const media=window.matchMedia('(max-width:700px)'),change=()=>setIsMobile(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
 async function loadStatus(){
  if(statusRequest.current)return statusRequest.current;
  if(!workerUrl){setStatusLoading(false);setStatusError('PlayStation 授权服务地址未配置。');return;}
  setStatusLoading(true);setStatusError('');
  const task=(async()=>{
   try{const data=await request('auth/status',undefined,12000) as PsnStatus;if(active.current){setStatus(data);if(!data.connected||(data.refreshTokenExpiresAt&&Date.parse(data.refreshTokenExpiresAt)<=Date.now()))setAuthOpen(true);}}
   catch(e){if(active.current)setStatusError(e instanceof Error?e.message:'无法读取 PSN 连接状态，请重试。');}
   finally{if(active.current)setStatusLoading(false);}
  })();
  statusRequest.current=task;try{await task;}finally{if(statusRequest.current===task)statusRequest.current=null;}
 }
 async function copyUrl(){try{await navigator.clipboard.writeText(NPSSO_URL);setCopyFallback(false);setNotice('已复制 NPSSO 地址');setError(false);}catch{setCopyFallback(true);setNotice('');setError(false);}}
 async function syncLibrary(){
  if(busy)return;setBusy(true);setNotice('');setError(false);
  try{await request('sync/dispatch',{requestId:crypto.randomUUID(),forceArtwork:false});if(!active.current)return;setNotice('同步任务已提交');onCheckHealth();}
  catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'PlayStation 同步任务提交失败。');}}
  finally{if(active.current)setBusy(false);}
 }
 async function verify(useSaved=false){
  if(!useSaved&&!npsso.trim())return;setBusy(true);setNotice('正在验证…');setError(false);
  try{
   const result=await request(useSaved?'auth/probe':'auth/verify',useSaved?{}:{npsso:npsso.trim()});if(!active.current)return;
   if(!result.report)throw Error('PSN 未返回可用的数据报告。');
   setStatus(previous=>({...previous,connected:true,games:result.report.gameCount,trophyTitles:result.report.trophyTitleCount,lastVerifiedAt:result.report.fetchedAt} as PsnStatus));
   setNpsso('');setPasteOpen(false);setAuthOpen(false);setNotice('验证成功');void loadStatus();
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'PlayStation 数据验证失败。');setNpsso('');}}
  finally{if(active.current)setBusy(false);}
 }
 const health=platformHealth({platform:'playstation',feed:healthFeed,archiveAt:library?.fetchedAt,active:busy,credentialPresent:statusError?null:status?.connected,expiresAt:statusError?null:status?.refreshTokenExpiresAt,verifiedAt:statusError?null:status?.lastVerifiedAt,now:healthNow});
 const needsAuth=health.state==='expired'||health.state==='unconnected',label=statusError?'验证超时':health.label,state=statusError?'warning':health.state;
 const authPanel=<div className="psn-auth-panel">
  <button type="button" className="secondary psn-copy-url" disabled={busy} onClick={()=>void copyUrl()}><Copy size={16}/>复制 NPSSO 地址，在 Edge 打开</button>
  {copyFallback&&<input type="text" readOnly aria-label="NPSSO 地址" value={NPSSO_URL} onFocus={event=>event.currentTarget.select()}/>}
  <p className="psn-auth-note">登录后复制 npsso 值，返回粘贴。</p>
  <button type="button" className="primary psn-verify" disabled={busy} aria-expanded={pasteOpen} onClick={()=>{setPasteOpen(value=>!value);setNotice('');setError(false);}}><ClipboardPaste size={16}/>手动粘贴</button>
  {pasteOpen&&<div className="psn-auth-panel"><input type="password" aria-label="PSN NPSSO" autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="text" placeholder="粘贴 64 位 NPSSO" value={npsso} onChange={event=>setNpsso(event.target.value)}/><button type="button" className="primary psn-verify" disabled={busy||npsso.trim().length!==64} onClick={()=>void verify(false)}>验证并读取数据</button></div>}
  {error&&<p className="inline-error" role="alert">{notice}</p>}
 </div>;
 return <>
  <section className="panel platform-sync-card playstation-sync-card" data-platform="playstation">
   <div className="platform-card-desktop">
    <header className="platform-sync-card-header"><span className="platform-sync-mark"><PlayStationMark/></span><div className="platform-sync-identity"><h2>PlayStation</h2></div><PlatformHealthBadge health={health} onCheck={onCheckHealth}/></header>
    <div className="platform-sync-meta"><div><span>最近同步</span><strong>{fullTime(library?.fetchedAt)}</strong>{status?.refreshTokenExpiresAt&&<small>授权有效期至 {new Date(status.refreshTokenExpiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</small>}</div><div><span>游戏数量</span><strong>{library?library.games.length+' 款':'—'}</strong></div></div>
    {status===null&&!needsAuth&&<div className="platform-sync-actions"><button type="button" className="primary" disabled={busy} onClick={()=>void syncLibrary()}><RefreshCw size={16} className={busy?'spin':''}/>立即同步</button><button type="button" className="secondary" disabled={busy||statusLoading} onClick={()=>void loadStatus()}><RefreshCw size={16}/>重新检查连接</button></div>}
    {needsAuth&&authPanel}
    {status?.connected&&!needsAuth&&<div className="platform-sync-actions"><button type="button" className="primary" disabled={busy} onClick={()=>void syncLibrary()}><RefreshCw size={16} className={busy?'spin':''}/>立即同步</button><button type="button" className="secondary" disabled={busy} onClick={()=>void verify(true)}><RefreshCw size={16}/>重新验证账号</button></div>}
    {statusError&&!needsAuth&&<p className="psn-auth-note" role="status">{statusError}</p>}
    {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role={error?'alert':'status'}>{notice}</div>}
   </div>
   <div className="platform-card-mobile">
    <header className="platform-sync-card-header"><span className="platform-sync-mark"><PlayStationMark/></span><div className="platform-sync-identity"><h2>PlayStation</h2></div><button type="button" className="platform-card-sync" aria-label="立即同步" disabled={busy||health.state==='syncing'} onClick={()=>void syncLibrary()}><RefreshCw size={18} className={busy||health.state==='syncing'?'spin':''}/></button></header>
    <div className="platform-card-middle"><PlatformCardStatus health={health} label={label} state={state}/><p className="platform-card-meta">{library?library.games.length:0} 款 <span>·</span> {syncTime(library?.fetchedAt)} 同步</p></div>
    <div className="platform-card-footer"><button type="button" className="platform-card-action" aria-label="检查连接" disabled={statusLoading||busy} onClick={()=>void loadStatus()}><span>检查连接</span></button></div>
    {notice&&<p className={'platform-card-notice'+(error?' is-error':'')} role={error?'alert':'status'}>{notice}</p>}
   </div>
  </section>
  {isMobile&&authOpen&&<Modal title="PlayStation 重新连接" onClose={()=>{if(!busy)setAuthOpen(false);}} className="mobile-sheet psn-auth-sheet">{authPanel}</Modal>}
 </>;
}
