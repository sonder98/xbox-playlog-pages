import {useState,useEffect,useRef} from 'react';
import {RefreshCw,Image as ImageIcon} from 'lucide-react';
import {manualSyncToken} from '../vault';
import {NintendoOutlineMark} from './platform-mark';
import type {NintendoLibrary} from '../nintendo';
const endpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/nintendo-sync.yml';
export function NintendoManage({library,onRefresh}:{library:NintendoLibrary|null;onRefresh:()=>Promise<boolean>}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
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
 const lastSync=library?new Date(library.fetchedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步';
 return <section className="panel platform-sync-card nintendo-sync-card" data-platform="nintendo">
  <header className="platform-sync-card-header">
   <span className="platform-sync-mark"><NintendoOutlineMark/></span>
   <div className="platform-sync-identity"><h2>Nintendo Switch</h2><span>Switch 与 Switch 2 游戏记录</span></div>
   <span className={'platform-sync-status'+(busy?' is-syncing':'')}>{busy?'同步中':library?'已连接':'待同步'}</span>
  </header>
  <div className="platform-sync-meta">
   <div><span>最近同步</span><strong>{lastSync}</strong><small>每小时自动检查</small></div>
   <div><span>游戏数量</span><strong>{library?library.games.length+' 款':'—'}</strong></div>
  </div>
  <div className="platform-sync-actions">
   <button type="button" className="primary" disabled={busy} onClick={()=>void dispatch(false)}><RefreshCw size={16} className={busy?'spin':''}/>同步 Nintendo</button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>void dispatch(true)}><ImageIcon size={16}/>刷新封面</button>
  </div>
  {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role="status">{notice}</div>}
 </section>;
}
