import {useState,useEffect,useRef} from 'react';
import {RefreshCw,Image as ImageIcon,Link2,Copy,ClipboardPaste,X,ChevronRight} from 'lucide-react';
import {manualSyncToken,nintendoOwnerProof} from '../vault';
import {readNintendoAuthSession,writeNintendoAuthSession,type NintendoAuthSession,readNintendoAuthJob,writeNintendoAuthJob,type NintendoAuthJob} from '../nintendo-auth-session';
import {NintendoMark} from './platform-mark';
import type {NintendoLibrary} from '../nintendo';
import {platformHealth,type HealthFeed} from '../platform-health';
import {PlatformCardStatus,PlatformHealthBadge,PlatformMoreMenu} from './platform-health-badge';
import {Modal} from './game';
const endpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/nintendo-sync.yml';
const workerUrl=(import.meta.env.VITE_NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
class WorkerRequestError extends Error{constructor(message:string,readonly status:number){super(message);}}
async function withTimeout<T>(task:Promise<T>,milliseconds:number,message:string):Promise<T>{let timer:number|undefined;try{return await Promise.race([task,new Promise<T>((_,reject)=>{timer=window.setTimeout(()=>reject(new Error(message)),milliseconds);})]);}finally{if(timer!==undefined)window.clearTimeout(timer);}}
async function workerRequest(path:string,init:RequestInit={}){
 if(!workerUrl)throw Error('手机端授权服务尚未配置。');
 const headers=new Headers(init.headers),method=(init.method||'GET').toUpperCase();let requestBody=init.body;
 if(method==='POST'){
  headers.set('Content-Type','text/plain;charset=UTF-8');
  if(path==='auth/start'||path==='auth/complete'||path==='auth/result'){
   const proof=await withTimeout(nintendoOwnerProof(),15000,'设备授权校验超时，请刷新页面后重试。');
   let payload:Record<string,unknown>={};try{payload=requestBody?JSON.parse(String(requestBody)):{};}catch{throw Error('Nintendo 授权请求内容无效，请重试。');}
   requestBody=JSON.stringify({...payload,ownerProof:proof});
  }
 }
 const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),20000);let response:Response;
 try{response=await fetch(workerUrl+'/api/nintendo/'+path,{...init,body:requestBody,headers,cache:'no-store',signal:controller.signal});}
 catch(e){if(controller.signal.aborted)throw Error('Nintendo 授权服务连接超时，请检查网络后重试。');throw e;}
 finally{window.clearTimeout(timer);}
 const responseBody=await response.json().catch(()=>({}));
 if(!response.ok)throw new WorkerRequestError(typeof responseBody.error==='string'?responseBody.error:'Nintendo 授权服务暂时不可用。',response.status);
 return responseBody;
}
const syncTime=(value:string|undefined)=>value?new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
export function NintendoManage({library,onRefresh,healthFeed,healthNow,onCheckHealth,onManageCartridges}:{library:NintendoLibrary|null;onRefresh:()=>Promise<boolean>;healthFeed:HealthFeed;healthNow:number;onCheckHealth:()=>void;onManageCartridges:()=>void}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false);
 const [authSession,setAuthSession]=useState<NintendoAuthSession|null>(()=>readNintendoAuthSession());
 const [authJob,setAuthJob]=useState<NintendoAuthJob|null>(()=>readNintendoAuthJob());
 const [manualCallback,setManualCallback]=useState(''),[manualPaste,setManualPaste]=useState(false),[serverConnected,setServerConnected]=useState<boolean|null>(null);
 const [copyFallback,setCopyFallback]=useState(false),[authOpen,setAuthOpen]=useState(false);
 const [isMobile,setIsMobile]=useState(()=>window.matchMedia('(max-width:700px)').matches);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{const media=window.matchMedia('(max-width:700px)'),change=()=>setIsMobile(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
 function rememberSession(session:NintendoAuthSession|null){writeNintendoAuthSession(session);setAuthSession(session);}
 useEffect(()=>{if(!workerUrl)return;let live=true;void workerRequest('auth/status').then(result=>{if(live)setServerConnected(result.connected===true);}).catch(()=>{if(live)setServerConnected(null);});return()=>{live=false;};},[]);
 useEffect(()=>{
  if(!authJob)return;const job=authJob;let live=true;setBusy(true);setError(false);setNotice('正在验证 Nintendo 授权…');
  async function poll(){
   while(live&&Date.now()<job.expiresAt){
    try{
     const result=await workerRequest('auth/result',{method:'POST',body:JSON.stringify({jobId:job.jobId})});
     if(!live)return;
     if(result.state==='success'||result.state==='failed'){
      writeNintendoAuthJob(null);setAuthJob(null);setBusy(false);
      if(result.state==='success'){setServerConnected(true);setNotice('已连接，正在同步');setAuthOpen(false);void onRefresh();}
      else{setError(true);setNotice('授权失败，请重新连接');}
      return;
     }
    }catch{/* A temporary network interruption must not discard the submitted job. */}
    await new Promise(resolve=>setTimeout(resolve,3000));
   }
   if(live){writeNintendoAuthJob(null);setAuthJob(null);setBusy(false);setError(true);setNotice('授权结果暂未确认，请先检查同步状态，再重新连接账号。');}
  }
  void poll();return()=>{live=false;};
 },[authJob,onRefresh]);
 async function dispatch(force:boolean){
  if(busy||authJob)return;setBusy(true);setNotice('');setError(false);
  try{
   const token=await manualSyncToken();if(!token)throw Error('请先绑定 GitHub 同步授权');
   const id=crypto.randomUUID(),headers={Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token,'Content-Type':'application/json'};
   const response=await fetch(endpoint+'/dispatches',{method:'POST',headers,body:JSON.stringify({ref:'main',inputs:{request_id:id,force_artwork:force?'true':'false'}})});
   if(!response.ok)throw Error('Nintendo 同步提交失败（HTTP '+response.status+'）');
   setNotice('同步中…');
   for(let i=0;i<90&&active.current;i++){
    await new Promise(resolve=>setTimeout(resolve,4000));if(!active.current)return;
    const r=await fetch(endpoint+'/runs?event=workflow_dispatch&per_page=20',{headers,cache:'no-store'});if(!r.ok)continue;
    const body=await r.json(),run=body.workflow_runs?.find((x:any)=>x.display_title?.includes(id));
    if(!run||run.status!=='completed')continue;
    if(run.conclusion!=='success')throw Error('Nintendo 同步失败');
    for(let j=0;j<45&&active.current;j++){if(await onRefresh()){setNotice('同步完成');return;}await new Promise(resolve=>setTimeout(resolve,4000));}
    setNotice('数据已同步，网站发布尚未确认');return;
   }
   if(active.current)setNotice('同步已提交');
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'同步失败');}}
  finally{if(active.current)setBusy(false);}
 }
 async function beginAuthorization(){
  const existing=readNintendoAuthSession();
  if(existing){setAuthSession(existing);setAuthOpen(true);setNotice('');setError(false);return;}
  setAuthOpen(true);setBusy(true);setNotice('正在验证设备授权…');setError(false);setManualPaste(false);setManualCallback('');setCopyFallback(false);
  try{
   const result=await workerRequest('auth/start',{method:'POST',body:JSON.stringify({})});
   if(typeof result.sessionId!=='string'||typeof result.authorizationUrl!=='string')throw Error('Nintendo 登录会话创建失败。');
   rememberSession({sessionId:result.sessionId,authorizationUrl:result.authorizationUrl,expiresAt:Date.now()+(Number(result.expiresIn)||600)*1000});setNotice('');
  }catch(e){setError(true);setNotice(e instanceof Error?e.message:'Nintendo 授权失败。');}
  finally{setBusy(false);}
 }
 async function completeAuthorization(callbackUrl:string){
  if(!callbackUrl.trim())return;
  if(!callbackUrl.trim().startsWith('npf5c38e31cd085304b://auth')){setError(true);setNotice('授权链接无效，请重新复制。');return;}
  setBusy(true);setNotice('正在验证授权…');setError(false);
  try{
   const result=await workerRequest('auth/complete',{method:'POST',body:JSON.stringify({sessionId:authSession?.sessionId||null,callbackUrl:callbackUrl.trim()})});
   rememberSession(null);setManualCallback('');setManualPaste(false);setCopyFallback(false);
   if(result.pending===true&&typeof result.jobId==='string'){
    const job={jobId:result.jobId,expiresAt:Date.now()+15*60_000};writeNintendoAuthJob(job);setAuthJob(job);setNotice('正在验证 Nintendo 授权…');setAuthOpen(false);return;
   }
   setServerConnected(true);setAuthOpen(false);setNotice(result.syncTriggered?'已连接，正在同步':'已连接，自动同步失败，请手动同步');void onRefresh();
  }catch(e){setError(true);setNotice(e instanceof Error?e.message:'Nintendo 授权失败，请重新尝试。');setManualCallback('');if(e instanceof WorkerRequestError&&e.status===410){rememberSession(null);setManualPaste(false);}}
  finally{setBusy(false);}
 }
 async function copyLoginUrl(){
  if(!authSession)return;
  try{await navigator.clipboard.writeText(authSession.authorizationUrl);setCopyFallback(false);setError(false);setNotice('已复制登录链接');}
  catch{setCopyFallback(true);setError(false);setNotice('');}
 }
 const health=platformHealth({platform:'nintendo',feed:healthFeed,archiveAt:library?.fetchedAt,active:busy||!!authJob,credentialPresent:serverConnected,now:healthNow});
 const authPanel=<div className="nintendo-auth-panel">
  {!authSession?<p className="psn-auth-note">{notice||'正在创建登录会话…'}</p>:<>
   <div className="nintendo-auth-actions">
    <button type="button" className="secondary nintendo-auth-copy" disabled={busy||!!authJob} onClick={()=>void copyLoginUrl()}><Copy size={16}/>复制链接，在 Edge 打开</button>
    <button type="button" className="nintendo-auth-cancel" aria-label="取消授权" disabled={busy||!!authJob} onClick={()=>{rememberSession(null);setManualCallback('');setManualPaste(false);setCopyFallback(false);setNotice('');setError(false);setAuthOpen(false);}}><X size={17}/></button>
   </div>
   {copyFallback&&<div className="nintendo-auth-manual"><input type="text" readOnly aria-label="复制 Nintendo 登录链接" value={authSession.authorizationUrl} onFocus={event=>event.currentTarget.select()}/></div>}
   <button type="button" className="primary nintendo-auth-paste" aria-expanded={manualPaste} disabled={busy||!!authJob} onClick={()=>{setManualPaste(value=>!value);setNotice('');setError(false);}}><ClipboardPaste size={16}/>手动粘贴</button>
   {manualPaste&&<div className="nintendo-auth-manual"><input type="password" aria-label="Nintendo 授权链接" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="粘贴授权链接" value={manualCallback} onChange={event=>setManualCallback(event.target.value)}/><button type="button" className="primary" disabled={busy||!!authJob||!manualCallback.trim()} onClick={()=>void completeAuthorization(manualCallback)}>确认授权</button></div>}
  </>}
  {error&&<p className="inline-error" role="alert">{notice}</p>}
 </div>;
 return <>
  <section className="panel platform-sync-card nintendo-sync-card" data-platform="nintendo">
   <div className="platform-card-desktop">
    <header className="platform-sync-card-header"><span className="platform-sync-mark"><NintendoMark/></span><div className="platform-sync-identity"><h2>Nintendo Switch</h2></div><PlatformHealthBadge health={health} onCheck={onCheckHealth}/></header>
    <div className="platform-sync-meta"><div><span>最近同步</span><strong>{library?new Date(library.fetchedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步'}</strong></div><div><span>游戏数量</span><strong>{library?library.games.length+' 款':'—'}</strong></div></div>
    <div className="platform-sync-actions"><button type="button" className="primary" disabled={busy||!!authJob} onClick={()=>void dispatch(false)}><RefreshCw size={16} className={busy?'spin':''}/>立即同步</button><button type="button" className="secondary" disabled={busy||!!authJob} onClick={()=>void dispatch(true)}><ImageIcon size={16}/>刷新封面</button></div>
    <div className="nintendo-reauthorize"><div className="platform-sync-actions nintendo-secondary-actions">
     {!authSession&&<button type="button" className="secondary nintendo-reauthorize-trigger" disabled={busy||!!authJob||!workerUrl} onClick={()=>void beginAuthorization()}><Link2 size={16}/>重新连接账号</button>}
     <button type="button" className="secondary cartridge-manager-entry" disabled={!library?.games.length} onClick={onManageCartridges}><span>卡带版本管理</span><span aria-hidden="true">›</span></button>
    </div>{!workerUrl&&<p className="nintendo-auth-message">手机端重新授权服务尚未配置。</p>}{authSession&&authPanel}</div>
    {notice&&!authSession&&<div className={error?'inline-error':'nintendo-manage-notice'} role={error?'alert':'status'}>{notice}</div>}
   </div>
   <div className="platform-card-mobile">
    <header className="platform-sync-card-header"><span className="platform-sync-mark"><NintendoMark/></span><div className="platform-sync-identity"><h2>Switch</h2></div><button type="button" className="platform-card-sync" aria-label="立即同步" disabled={busy||!!authJob||health.state==='syncing'} onClick={()=>void dispatch(false)}><RefreshCw size={18} className={busy||!!authJob||health.state==='syncing'?'spin':''}/></button></header>
    <div className="platform-card-middle"><PlatformCardStatus health={health} label={busy||authJob?'同步中':undefined}/><p className="platform-card-meta">{library?library.games.length:0} 款 <span>·</span> {syncTime(library?.fetchedAt)} 同步</p></div>
    <div className="platform-card-footer"><button type="button" className="platform-card-action" aria-label="卡带管理" disabled={!library?.games.length} onClick={onManageCartridges}><span>卡带管理</span><ChevronRight size={15}/></button>
     <PlatformMoreMenu items={[{label:'刷新封面',icon:<ImageIcon size={16}/>,onSelect:()=>void dispatch(true),disabled:busy||!!authJob},{label:'重新连接账号',icon:<Link2 size={16}/>,onSelect:()=>void beginAuthorization(),disabled:busy||!!authJob||!workerUrl}]}/>
    </div>
    {notice&&<p className={'platform-card-notice'+(error?' is-error':'')} role={error?'alert':'status'}>{notice}</p>}
   </div>
  </section>
  {isMobile&&authOpen&&<Modal title="重新连接 Nintendo 账号" onClose={()=>{if(!busy&&!authJob)setAuthOpen(false);}} className="mobile-sheet nintendo-auth-sheet">{authPanel}</Modal>}
 </>;
}
