import {useState,useEffect,useRef} from 'react';
import {RefreshCw,Image as ImageIcon} from 'lucide-react';
import {manualSyncToken} from '../vault';
import {NintendoMark} from './platform-filter';
import type {NintendoLibrary} from '../nintendo';
const workflow='https://github.com/sonder98/xbox-playlog-pages/actions/workflows/nintendo-sync.yml';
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
 return <section className="panel nintendo-manage-panel">
  <div className="section-title"><h2><span className="nintendo-inline-mark"><NintendoMark/></span> Nintendo Switch</h2><a className="text-button" href={workflow} target="_blank" rel="noreferrer">同步记录</a></div>
  <div className="nintendo-manage-meta"><span>{library?new Date(library.fetchedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'暂未读取'}</span><span>{library?library.games.length+' 款游戏':'—'}</span></div>
  <div className="nintendo-manage-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>void dispatch(false)}><RefreshCw size={15}/>同步 Nintendo</button><button type="button" className="secondary" disabled={busy} onClick={()=>void dispatch(true)}><ImageIcon size={15}/>刷新封面</button></div>
  {notice&&<div className={error?'inline-error':'nintendo-manage-notice'} role="status">{notice}</div>}
  {library?.history.slice(0,5).map(h=><div className="nintendo-history-row" key={h.at}><span>{new Date(h.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</span><span>{h.mechanism==='schedule'?'自动':h.mechanism==='code-update'?'更新':'手动'}</span></div>)}
 </section>;
}
