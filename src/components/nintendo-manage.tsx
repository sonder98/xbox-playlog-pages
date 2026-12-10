import {useState,useEffect,useRef} from 'react';
import {RefreshCw,Image as ImageIcon,Link2,ExternalLink,ClipboardPaste,X} from 'lucide-react';
import {manualSyncToken,nintendoOwnerProof} from '../vault';
import {readNintendoAuthSession,writeNintendoAuthSession,type NintendoAuthSession,readNintendoAuthJob,writeNintendoAuthJob,type NintendoAuthJob} from '../nintendo-auth-session';
import {NintendoOutlineMark} from './platform-mark';
import type {NintendoLibrary} from '../nintendo';
const endpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/nintendo-sync.yml';
const workerUrl=(import.meta.env.VITE_NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
class WorkerRequestError extends Error{constructor(message:string,readonly status:number){super(message);}}
async function withTimeout<T>(task:Promise<T>,milliseconds:number,message:string):Promise<T>{
 let timer:number|undefined;
 try{return await Promise.race([task,new Promise<T>((_,reject)=>{timer=window.setTimeout(()=>reject(new Error(message)),milliseconds);})]);}
 finally{if(timer!==undefined)window.clearTimeout(timer);}
}
async function workerRequest(path:string,init:RequestInit={}){
 if(!workerUrl)throw Error('手机端授权服务尚未配置。');
 const headers=new Headers(init.headers),method=(init.method||'GET').toUpperCase();
 let requestBody=init.body;
 if(method==='POST'){
  headers.set('Content-Type','text/plain;charset=UTF-8');
  if(path==='auth/start'||path==='auth/complete'||path==='auth/result'){
   const proof=await withTimeout(nintendoOwnerProof(),15000,'设备授权校验超时，请刷新页面后重试。');
   let payload:Record<string,unknown>={};try{payload=requestBody?JSON.parse(String(requestBody)):{};}catch{throw Error('Nintendo 授权请求内容无效，请重试。');}
   requestBody=JSON.stringify({...payload,ownerProof:proof});
  }
 }
 const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),20000);
 let response:Response;
 try{response=await fetch(workerUrl+'/api/nintendo/'+path,{...init,body:requestBody,headers,cache:'no-store',signal:controller.signal});}
 catch(e){if(controller.signal.aborted)throw Error('Nintendo 授权服务连接超时，请检查网络后重试。');throw e;}
 finally{window.clearTimeout(timer);}
 const responseBody=await response.json().catch(()=>({}));
 if(!response.ok)throw new WorkerRequestError(typeof responseBody.error==='string'?responseBody.error:'Nintendo 授权服务暂时不可用。',response.status);
 return responseBody;
}
export function NintendoManage({library,onRefresh}:{library:NintendoLibrary|null;onRefresh:()=>Promise<boolean>}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false);
 const [authSession,setAuthSession]=useState<NintendoAuthSession|null>(()=>readNintendoAuthSession());
 const [authJob,setAuthJob]=useState<NintendoAuthJob|null>(()=>readNintendoAuthJob());
 const [manualCallback,setManualCallback]=useState(''),[manualPaste,setManualPaste]=useState(false),[serverConnected,setServerConnected]=useState<boolean|null>(null);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 function rememberSession(session:NintendoAuthSession|null){writeNintendoAuthSession(session);setAuthSession(session);}
 useEffect(()=>{
  if(!workerUrl)return;
  let live=true;
  void workerRequest('auth/status').then(result=>{if(live)setServerConnected(result.connected===true);}).catch(()=>{if(live)setServerConnected(null);});
  return()=>{live=false;};
 },[]);
 useEffect(()=>{
  if(!authJob)return;
  let live=true;
  setBusy(true);setError(false);setNotice('正在验证 Nintendo 授权…');
  async function poll(){
   if(!authJob)return;
   while(live&&Date.now()<authJob.expiresAt){
    try{
     const result=await workerRequest('auth/result',{method:'POST',body:JSON.stringify({jobId:authJob.jobId})});
     if(!live)return;
     if(result.state==='success'||result.state==='failed'){
      writeNintendoAuthJob(null);setAuthJob(null);setBusy(false);
      if(result.state==='success'){setServerConnected(true);setNotice('Nintendo 已连接，正在同步游戏记录。');void onRefresh();}
      else{setError(true);setNotice('Nintendo 授权失败，原有授权未被覆盖。请重新连接并复制新链接。');}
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
  setBusy(true);setNotice('');setError(false);
  try{
   const token=await manualSyncToken();
   if(!token){setNotice('请先绑定 GitHub 同步授权');setError(true);return;}
   const id=crypto.randomUUID(),headers={Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+token,'Content-Type':'application/json'};
   const response=await fetch(endpoint+'/dispatches',{method:'POST',headers,body:JSON.stringify({ref:'main',inputs:{request_id:id,force_artwork:force?'true':'false'}})});
   if(!response.ok)throw Error('Nintendo 同步提交失败（HTTP '+response.status+'）');
   setNotice('同步中…');
   for(let i=0;i<90&&active.current;i++){
    await new Promise(resolve=>setTimeout(resolve,4000));if(!active.current)return;
    const r=await fetch(endpoint+'/runs?event=workflow_dispatch&per_page=20',{headers,cache:'no-store'});
    if(!r.ok)continue;
    const body=await r.json();const run=body.workflow_runs?.find((x:any)=>x.display_title?.includes(id));
    if(!run||run.status!=='completed')continue;
    if(run.conclusion!=='success')throw Error('Nintendo 同步失败');
    for(let j=0;j<45&&active.current;j++){
     if(await onRefresh()){setNotice('同步完成');return;}
     await new Promise(resolve=>setTimeout(resolve,4000));
    }
    setNotice('数据已同步，网站发布尚未确认');return;
   }
   if(active.current)setNotice('同步已提交');
  }catch(e){if(active.current){setError(true);setNotice(e instanceof Error?e.message:'同步失败');}}
  finally{if(active.current)setBusy(false);}
 }
 async function beginAuthorization(){
  const existing=readNintendoAuthSession();
  if(existing){setAuthSession(existing);setNotice('已恢复本次登录，请继续使用原登录地址。');setError(false);return;}
  setBusy(true);setNotice('正在验证设备授权…');setError(false);setManualPaste(false);setManualCallback('');
  try{
   const result=await workerRequest('auth/start',{method:'POST',body:JSON.stringify({})});
   if(typeof result.sessionId!=='string'||typeof result.authorizationUrl!=='string')throw Error('Nintendo 登录会话创建失败。');
   rememberSession({sessionId:result.sessionId,authorizationUrl:result.authorizationUrl,expiresAt:Date.now()+(Number(result.expiresIn)||600)*1000});
   setNotice('登录链接已准备好。请打开 Nintendo 官方页面完成登录。');
  }catch(e){setError(true);setNotice(e instanceof Error?e.message:'Nintendo 授权失败。');}
  finally{setBusy(false);}
 }
 async function completeAuthorization(callbackUrl:string){
  if(!callbackUrl.trim())return;
  if(!callbackUrl.trim().startsWith('npf5c38e31cd085304b://auth')){
   setError(true);setNotice('剪贴板内容不是 Nintendo 授权链接，请复制红色按钮的链接。');return;
  }
  setBusy(true);setNotice('正在验证授权并安全保存…');setError(false);
  try{
   const result=await workerRequest('auth/complete',{method:'POST',body:JSON.stringify({sessionId:authSession?.sessionId||null,callbackUrl:callbackUrl.trim()})});
   rememberSession(null);setManualCallback('');setManualPaste(false);
   if(result.pending===true&&typeof result.jobId==='string'){
    const job={jobId:result.jobId,expiresAt:Date.now()+15*60_000};writeNintendoAuthJob(job);setAuthJob(job);setNotice('正在验证 Nintendo 授权…');return;
   }
   setServerConnected(true);
   setNotice(result.syncTriggered?'Nintendo 已连接，已自动启动首次同步。':'Nintendo 已连接，但自动启动同步失败；可以稍后点击「同步 Nintendo」。');
   void onRefresh();
  }catch(e){setError(true);setNotice(e instanceof Error?e.message:'Nintendo 授权失败，请重新尝试。');setManualCallback('');
   if(e instanceof WorkerRequestError&&e.status===410){rememberSession(null);setManualPaste(false);}
  }
  finally{setBusy(false);}
 }
 async function pasteAndComplete(){
  if(!navigator.clipboard?.readText){setManualPaste(true);setNotice('当前浏览器不支持直接读取剪贴板，请在下方输入框长按并粘贴。');return;}
  try{
   const value=await navigator.clipboard.readText();
   if(!value.trim()){setManualPaste(true);setNotice('剪贴板为空，请先复制 Nintendo 登录完成页中红色按钮的链接。');return;}
   await completeAuthorization(value);
  }catch(e){
   if(!active.current)return;
   setManualPaste(true);
   setError(true);
   setNotice(e instanceof Error&&/授权链接|登录|state|过期/.test(e.message)?e.message:'浏览器未允许读取剪贴板，请在下方输入框长按并粘贴。');
   
  }
 }
 async function copyLoginUrl(){
  if(!authSession)return;
  try{await navigator.clipboard.writeText(authSession.authorizationUrl);setError(false);setNotice('登录地址已复制，请在 Edge 地址栏粘贴打开。');}
  catch{setNotice('请长按上方官方登录链接，复制地址后在 Edge 打开。');}
 }
 const lastSync=library?new Date(library.fetchedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步';
 return <section className="panel platform-sync-card nintendo-sync-card" data-platform="nintendo">
  <header className="platform-sync-card-header">
   <span className="platform-sync-mark"><NintendoOutlineMark/></span>
   <div className="platform-sync-identity"><h2>Nintendo Switch</h2><span>Switch 与 Switch 2 游戏记录</span></div>
   <span className={'platform-sync-status'+(busy?' is-syncing':'')}>{busy?'处理中':serverConnected===true||library?'已连接':'待同步'}</span>
  </header>
  <div className="platform-sync-meta">
   <div><span>最近同步</span><strong>{lastSync}</strong><small>每小时自动检查</small></div>
   <div><span>游戏数量</span><strong>{library?library.games.length+' 款':'—'}</strong></div>
  </div>
  <div className="platform-sync-actions">
   <button type="button" className="primary" disabled={busy||!!authJob} onClick={()=>void dispatch(false)}><RefreshCw size={16} className={busy?'spin':''}/>同步 Nintendo</button>
   <button type="button" className="secondary" disabled={busy||!!authJob} onClick={()=>void dispatch(true)}><ImageIcon size={16}/>刷新封面</button>
  </div>
  <div className="nintendo-reauthorize">
   {!authSession&&<button type="button" className="secondary nintendo-reauthorize-trigger" disabled={busy||!!authJob||!workerUrl} onClick={()=>void beginAuthorization()}><Link2 size={16}/>重新连接账号</button>}
   {!workerUrl&&<p className="nintendo-auth-message">手机端重新授权服务尚未配置。</p>}
   {authSession&&<div className="nintendo-auth-panel">
    {authSession&&<><div className="nintendo-auth-step"><strong>1. 登录 Nintendo Account</strong><a className="nintendo-auth-open" href={authSession.authorizationUrl} target="_blank" rel="noopener noreferrer">打开 Nintendo 官方登录页面<ExternalLink size={14}/></a><button type="button" className="text-button nintendo-auth-manual-toggle" disabled={busy||!!authJob} onClick={()=>void copyLoginUrl()}>复制登录地址，在 Edge 打开</button></div>
    <p>iPhone 建议使用 Edge：登录后长按红色「選擇此人」，复制链接，再返回 Playlog。</p></>}
    <div className="nintendo-auth-step"><strong>2. 粘贴授权链接</strong><button type="button" className="primary nintendo-auth-paste" disabled={busy||!!authJob} onClick={()=>void pasteAndComplete()}><ClipboardPaste size={16}/>从剪贴板粘贴并完成授权</button></div>
    <button type="button" className="text-button nintendo-auth-manual-toggle" onClick={()=>{setManualPaste(value=>!value);setNotice('如果自动粘贴不可用，可以在输入框长按并粘贴链接。');}}>无法读取剪贴板？手动粘贴</button>
    {manualPaste&&<div className="nintendo-auth-manual">
     <input type="password" aria-label="Nintendo 授权链接" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="长按这里粘贴授权链接" value={manualCallback} onChange={event=>setManualCallback(event.target.value)}/>
     <button type="button" className="primary" disabled={busy||!manualCallback.trim()} onClick={()=>void completeAuthorization(manualCallback)}>确认授权</button>
    </div>}
    <button type="button" className="text-button nintendo-auth-cancel" disabled={busy||!!authJob} onClick={()=>{rememberSession(null);setManualCallback('');setManualPaste(false);setNotice('已取消授权。');setError(false);}}><X size={14}/>取消</button>
   </div>}
  </div>
  {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role={error?'alert':'status'}>{notice}</div>}
 </section>;
}
