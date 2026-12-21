import {navLog} from './nav-diagnostics';
import {useEffect,useRef,useState} from 'react';
import {ArrowDown,Check,RefreshCw,RotateCw} from 'lucide-react';
import {recalledPassword} from './device';
import {hasPendingNintendoAuthorization} from './nintendo-auth-session';

declare const __PLAYLOG_BUILD_ID__:string;
const DISTANCE=82;
type Feedback='idle'|'refreshing'|'done'|'update'|'error';
type UpdateResult='latest'|'updated';
export async function detectSiteUpdate(request:typeof fetch=fetch):Promise<UpdateResult>{
 const response=await request(import.meta.env.BASE_URL+'version.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('无法检查网站版本（HTTP '+response.status+'）');
 const data=await response.json() as {version?:unknown};
 if(typeof data.version!=='string'||!data.version)throw Error('网站版本信息无效');
 return data.version===__PLAYLOG_BUILD_ID__?'latest':'updated';
}
export function PullToRefresh({checkRecords}:{checkRecords:(startup:boolean)=>Promise<boolean>}){
 const [distance,setDistance]=useState(0);
 const [feedback,setFeedback]=useState<Feedback>('idle');
 const [message,setMessage]=useState('');
 const running=useRef(false);
 const state=useRef<{id:number;startX:number;startY:number;pull:number;decided:boolean}|null>(null);
 const checkRecordsRef=useRef(checkRecords);checkRecordsRef.current=checkRecords;
 const autoReloadKey='playlog-version-auto-reload';
 const feedbackTimer=useRef<number|undefined>(undefined);
 const dismiss=()=>{
  window.clearTimeout(feedbackTimer.current);
  feedbackTimer.current=window.setTimeout(()=>{setFeedback('idle');setMessage('');},2100);
 };
 useEffect(()=>{
  if(!window.matchMedia('(max-width:700px)').matches)return;
  const reset=()=>{if(state.current){navLog('pull-reset',state.current.pull,+state.current.decided);state.current=null;setDistance(0);}};
  const begin=(event:TouchEvent)=>{
   reset();
   if(running.current||hasPendingNintendoAuthorization()||event.touches.length!==1||window.scrollY>1)return;
   const target=event.target;
   if(target instanceof Element&&target.closest('input,textarea,select,[role="dialog"],.mobile-nav'))return;
   const finger=event.touches[0];
   state.current={id:finger.identifier,startX:finger.clientX,startY:finger.clientY,pull:0,decided:false};navLog('pull-start',window.scrollY);
  };
  const move=(event:TouchEvent)=>{
   const s=state.current;
   if(!s)return;
   if(event.touches.length!==1||event.touches[0].identifier!==s.id||event.defaultPrevented||window.scrollY>1){reset();return;}
   const finger=event.touches[0],dx=finger.clientX-s.startX,dy=finger.clientY-s.startY;
   if(!s.decided){
    if(Math.abs(dx)<9&&Math.abs(dy)<9)return;
    s.decided=true;
    if(dy<=0||Math.abs(dx)>=Math.abs(dy)){reset();return;}
   }
   if(dy<=0){reset();return;}
   // Suppress the browser's native overscroll refresh only during a deliberate pull.
   if(!s.pull)navLog('pull-take',dy,+event.cancelable);
   if(event.cancelable)event.preventDefault();
   s.pull=Math.min(115,dy*.68);
   setDistance(s.pull);
  };
  const end=(event:TouchEvent)=>{
   const s=state.current;
   const activated=s&&s.pull>=DISTANCE&&!event.touches.length&&Array.from(event.changedTouches).some(t=>t.identifier===s.id);
   if(s)navLog('pull-end',s.pull,+!!activated);
   reset();
   if(activated)void runRefresh();
  };
  const capturePassive={passive:true,capture:true};
  window.addEventListener('touchstart',begin,capturePassive);
  window.addEventListener('touchmove',move,{passive:false});
  window.addEventListener('touchend',end,capturePassive);
  window.addEventListener('touchcancel',reset,capturePassive);
  return()=>{
   window.removeEventListener('touchstart',begin,true);
   window.removeEventListener('touchmove',move);
   window.removeEventListener('touchend',end,true);
   window.removeEventListener('touchcancel',reset,true);
   window.clearTimeout(feedbackTimer.current);
  };
 },[]);
 useEffect(()=>{
  if(import.meta.env.DEV&&new URLSearchParams(location.search).get('demo')==='1')return;
  void runRefresh(true);
 },[]);
 async function runRefresh(startup=false){
  if(running.current||hasPendingNintendoAuthorization())return;
  running.current=true;
  navLog('refresh-start',+startup);
  window.clearTimeout(feedbackTimer.current);
  setFeedback('refreshing');setMessage('正在检查数据和新版本…');
  try{
   // Reloads lose in-memory passwords, so only automatically reload app code if
   // the user already opted into the existing remembered-device mechanism.
   const records=checkRecordsRef.current(startup);
   // A new app build can reload immediately while the old view is still checking archives.
   const settled=records.then(updated=>({updated}),error=>({error}));
   const version=await detectSiteUpdate();
   if(hasPendingNintendoAuthorization()){setFeedback('idle');setMessage('');return;}

   if(version==='updated'){
    navLog('refresh-result',1,0);
    const saved=await recalledPassword();
    // A stale cached shell must not enter a startup reload loop.
    let alreadyReloaded=false;
    try{alreadyReloaded=sessionStorage.getItem(autoReloadKey)===__PLAYLOG_BUILD_ID__;}catch{}
    if(saved&&(!startup||!alreadyReloaded)){
     try{sessionStorage.setItem(autoReloadKey,__PLAYLOG_BUILD_ID__);}catch{}
     await navigator.serviceWorker?.getRegistration(import.meta.env.BASE_URL).then(reg=>reg?.update()).catch(()=>{});
     if(hasPendingNintendoAuthorization()){setFeedback('idle');setMessage('');return;}
     navLog('reload');window.location.reload();return;
    }
    setFeedback('update');setMessage(saved?'新版本已上线，点击更新':'新版本已上线，点击更新（需重新解锁）');return;
   }
   const result=await settled;
   if(hasPendingNintendoAuthorization()){setFeedback('idle');setMessage('');return;}
   if('error' in result)throw result.error;
   const updatedRecords=result.updated;
   navLog('refresh-result',0,+updatedRecords);
   try{sessionStorage.removeItem(autoReloadKey);}catch{}
   setFeedback('done');setMessage(updatedRecords?'已加载最新游戏记录':'当前已是最新版本和数据');
   dismiss();
  }catch(e){navLog('refresh-result',-1);setFeedback('error');setMessage(startup?'检查更新失败，暂时显示已有记录':'刷新失败：'+(e as Error).message);dismiss();}
  finally{running.current=false;navLog('refresh-end');window.dispatchEvent(new Event('playlog-refresh-end'));}
 }
 return <>
  {(distance>0||feedback!=='idle')&&<div className={'pull-refresh-indicator pull-refresh-'+feedback} role="status"
   data-pull-refresh={feedback} style={{transform:'translate(-50%, '+(distance?Math.round(Math.min(distance*.6,60)):0)+'px)'}}>
   {feedback==='refreshing'?<RefreshCw size={17} className="spin"/>:
    feedback==='done'?<Check size={17}/>:
    feedback==='update'?<RotateCw size={17}/>:
    <ArrowDown size={17} style={{transform:distance>=DISTANCE?'rotate(180deg)':undefined}}/>}
   <span>{feedback==='idle'?distance>=DISTANCE?'松开刷新':'下拉刷新':message}</span>
   {feedback==='update'&&<button className="pull-refresh-install" type="button" onClick={()=>window.location.reload()}>更新</button>}
  </div>}
 </>;
}
