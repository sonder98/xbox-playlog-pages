import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import type {PlatformHealth,HealthState} from '../platform-health';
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
export function PlatformCardStatus({health,label,state}:{health:PlatformHealth;label?:string;state?:HealthState}){
 const current=state||health.state;
 return <div className={'platform-card-status is-'+current} data-health={current} title={health.detail}>
  <span aria-hidden="true"/><strong>{label||health.label}</strong>
 </div>;
}
type MenuItem={label:string;icon:ReactNode;onSelect:()=>void;disabled?:boolean};
export function PlatformMoreMenu({items}:{items:MenuItem[]}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),id=useId();
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();setOpen(false);}};
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
 },[open]);
 return <div className="platform-card-more" ref={root}>
  <button type="button" className="platform-card-more-trigger" aria-label="更多操作" aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(value=>!value)}><span aria-hidden="true">···</span></button>
  {open&&<div id={id} className="platform-card-popover" role="menu" aria-label="更多操作">
   {items.map(item=><button key={item.label} type="button" role="menuitem" disabled={item.disabled} onClick={()=>{setOpen(false);item.onSelect();}}>{item.icon}<span>{item.label}</span></button>)}
  </div>}
 </div>;
}
