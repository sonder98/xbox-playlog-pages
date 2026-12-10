import {useEffect,useRef,useState} from 'react';
import {Copy,ClipboardPaste,RefreshCw,Gamepad2,Link2} from 'lucide-react';
import {archiveOwnerProof} from '../vault';
import type {PlayStationLibrary} from '../playstation';

const workerUrl=(import.meta.env.VITE_NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
const NPSSO_URL='https://ca.account.sony.com/api/v1/ssocookie';
type PsnStatus={connected:boolean;connectedAt:string|null;lastVerifiedAt:string|null;games:number;trophyTitles:number;refreshTokenExpiresAt:string|null};
class PsnRequestError extends Error{constructor(message:string,readonly status:number){super(message);}}
async function request(path:string,body?:Record<string,unknown>){
 if(!workerUrl)throw Error('PlayStation 授权服务尚未配置。');
 const ownerProof=await archiveOwnerProof(),controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),90000);
 let response:Response;
 try{response=await fetch(workerUrl+'/api/psn/'+path,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,ownerProof}),cache:'no-store',signal:controller.signal});}
 catch{if(controller.signal.aborted)throw Error('PlayStation 请求超时，请稍后重试。');throw Error('无法连接 PlayStation 授权服务，请检查网络或 VPN。');}
 finally{window.clearTimeout(timer);}
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new PsnRequestError(typeof data.error==='string'?data.error:'PlayStation 服务暂时不可用。',response.status);
 return data;
}
const formatDate=(value:string|null)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
const formatHours=(minutes:number)=>((minutes||0)/60).toLocaleString('zh-CN',{maximumFractionDigits:1})+' h';

export function PlayStationManage({library,onRefresh}:{library:PlayStationLibrary|null;onRefresh:()=>Promise<boolean>}){
 const [status,setStatus]=useState<PsnStatus|null>(null),[npsso,setNpsso]=useState('');
 const [pasteOpen,setPasteOpen]=useState(false),[reconnectOpen,setReconnectOpen]=useState(false),[copyFallback,setCopyFallback]=useState(false);
 const [busy,setBusy]=useState(false),[syncing,setSyncing]=useState(false),[syncRequestedAt,setSyncRequestedAt]=useState(0);
 const [notice,setNotice]=useState(''),[error,setError]=useState(false),active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{if(!workerUrl)return;let live=true;void request('auth/status').then(data=>{if(live)setStatus(data as PsnStatus);}).catch(()=>{});return()=>{live=false;};},[]);
 useEffect(()=>{
  if(!syncing)return;
  const timer=window.setInterval(()=>{void onRefresh().then(changed=>{if(changed&&library?.fetchedAt&&Date.parse(library.fetchedAt)>=syncRequestedAt){setSyncing(false);setNotice('PlayStation 游戏库已更新。');setError(false);}});},12000);
  return()=>window.clearInterval(timer);
 },[syncing,onRefresh,library?.fetchedAt,syncRequestedAt]);
 async function copyUrl(){
  try{await navigator.clipboard.writeText(NPSSO_URL);setCopyFallback(false);setNotice('已复制 NPSSO 地址');setError(false);}
  catch{setCopyFallback(true);setNotice('');setError(false);}
 }
 async function queueSync(){
  setBusy(true);setNotice('正在提交 PlayStation 同步任务…');setError(false);
  try{
   await request('sync/dispatch',{requestId:'psn-'+crypto.randomUUID()});
   const requested=Date.now();setSyncRequestedAt(requested);setSyncing(true);setNotice('同步任务已提交，正在导入游戏和奖杯数据。');
   await onRefresh();
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'PlayStation 同步任务提交失败。');}}
  finally{if(active.current)setBusy(false);}
 }
 async function verify(){
  if(npsso.trim().length!==64)return;
  setBusy(true);setNotice('正在验证 PSN 账号…');setError(false);
  try{
   const result=await request('auth/verify',{npsso:npsso.trim()});
   if(!active.current)return;
   setStatus(previous=>({...previous,connected:true,games:result.report?.gameCount||0,trophyTitles:result.report?.trophyTitleCount||0,lastVerifiedAt:result.report?.fetchedAt||new Date().toISOString()} as PsnStatus));
   setNpsso('');setPasteOpen(false);setReconnectOpen(false);
   await queueSync();
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'PlayStation 授权失败。');setNpsso('');}}
  finally{if(active.current)setBusy(false);}
 }
 const games=library?.games||[],totalMinutes=games.reduce((sum,game)=>sum+(game.minutes||0),0);
 const ps4=games.filter(game=>game.category==='ps4_game').length,ps5=games.length-ps4;
 const trophyGames=games.filter(game=>game.total>0).length,earned=games.reduce((sum,game)=>sum+game.earned,0),total=games.reduce((sum,game)=>sum+game.total,0);
 const lastSync=library?.fetchedAt?formatDate(library.fetchedAt):status?.lastVerifiedAt?formatDate(status.lastVerifiedAt):'尚未同步';
 const connected=!!status?.connected;
 return <section className="panel platform-sync-card psn-sync-card" data-platform="playstation">
  <header className="platform-sync-card-header">
   <span className="platform-sync-mark"><Gamepad2/></span>
   <div className="platform-sync-identity"><h2>PlayStation</h2><span>PS4 / PS5 游戏与奖杯同步</span></div>
   <span className={'platform-sync-status'+((busy||syncing)?' is-syncing':'')}>{busy?'处理中':syncing?'同步中':connected?'已连接':'待连接'}</span>
  </header>
  <div className="platform-sync-meta">
   <div><span>最近同步</span><strong>{lastSync}</strong><small>{library?trophyGames+' 款游戏已读取奖杯':'独立加密存储，不影响 Xbox / Nintendo'}</small></div>
   <div><span>游戏数量</span><strong>{library?games.length+' 款':connected?status?.games+' 款':'—'}</strong></div>
  </div>
  {library&&<div className="psn-library-summary">
   <div><span>PS4</span><strong>{ps4}</strong></div><div><span>PS5</span><strong>{ps5}</strong></div>
   <div><span>累计时长</span><strong>{formatHours(totalMinutes)}</strong></div>
   <div><span>已解锁奖杯</span><strong>{earned.toLocaleString('zh-CN')} / {total.toLocaleString('zh-CN')}</strong></div>
  </div>}
  {connected&&!reconnectOpen&&<div className="platform-sync-actions">
   <button type="button" className="primary" disabled={busy||syncing} onClick={()=>void queueSync()}><RefreshCw size={16} className={busy||syncing?'spin':''}/>同步 PSN 数据</button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>{setReconnectOpen(true);setPasteOpen(false);setNotice('');setError(false);}}><Link2 size={16}/>重新连接账号</button>
  </div>}
  {(!connected||reconnectOpen)&&<div className="psn-auth-panel">
   <button type="button" className="secondary psn-copy-url" disabled={busy} onClick={()=>void copyUrl()}><Copy size={16}/>复制 NPSSO 地址，在 Edge 打开</button>
   {copyFallback&&<input type="text" readOnly aria-label="NPSSO 地址" value={NPSSO_URL} onFocus={event=>event.currentTarget.select()}/>}
   <button type="button" className="primary psn-verify" disabled={busy} aria-expanded={pasteOpen} onClick={()=>{setPasteOpen(value=>!value);setNotice('');setError(false);}}><ClipboardPaste size={16}/>手动粘贴</button>
   {pasteOpen&&<div className="psn-auth-manual">
    <input type="password" aria-label="PSN NPSSO" autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="text" placeholder="粘贴 64 位 NPSSO" value={npsso} onChange={event=>setNpsso(event.target.value)}/>
    <button type="button" className="primary" disabled={busy||npsso.trim().length!==64} onClick={()=>void verify()}>验证并连接</button>
   </div>}
   {connected&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setReconnectOpen(false);setPasteOpen(false);setNpsso('');}}>取消</button>}
  </div>}
  {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role={error?'alert':'status'}>{notice}</div>}
  {connected&&<p className="psn-auth-note">PSN 凭证单独加密保存；游戏库和封面独立同步，不会修改 Xbox 或 Nintendo 数据。</p>}
 </section>;
}
