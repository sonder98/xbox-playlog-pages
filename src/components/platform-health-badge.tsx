import {useId,useState} from 'react';
import type {PlatformHealth} from '../platform-health';
export function PlatformHealthBadge({health,onCheck}:{health:PlatformHealth;onCheck:()=>void}){
 const [open,setOpen]=useState(false),id=useId();
 return <div className="platform-health-anchor">
  <button type="button" className={'platform-sync-status platform-health-button is-'+health.state} data-health={health.state} aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(value=>!value)}>{health.label}</button>
  {open&&<div id={id} className="platform-health-detail" role="region" aria-label="连接状态详情">
   <p>{health.detail}</p>
   {health.run&&<a href={'https://github.com/sonder98/xbox-playlog-pages/actions/runs/'+health.run.id} target="_blank" rel="noopener noreferrer">查看最近同步任务</a>}
   <button type="button" className="text-button" onClick={onCheck}>刷新状态</button>
  </div>}
 </div>;
}
