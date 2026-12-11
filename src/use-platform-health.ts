import {useCallback,useEffect,useRef,useState} from 'react';
import {readPlatformHealth,type HealthFeed} from './platform-health';
const initial:HealthFeed={available:false,checkedAt:0,runs:{}};
export function usePlatformHealth(enabled:boolean){
 const [feed,setFeed]=useState<HealthFeed>(initial),[now,setNow]=useState(Date.now);
 const task=useRef<Promise<void>|null>(null),last=useRef(0);
 const refresh=useCallback((force=false)=>{
  if(task.current)return task.current;
  const time=Date.now();setNow(time);
  if(time-last.current<(force?20000:120000))return Promise.resolve();
  last.current=time;
  const next=readPlatformHealth().then(value=>{setFeed(value);setNow(Date.now());}).finally(()=>{task.current=null;});
  task.current=next;return next;
 },[]);
 useEffect(()=>{
  if(!enabled)return;
  const update=()=>{if(document.visibilityState==='visible')void refresh();};
  update();const timer=window.setInterval(update,30000);
  window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};
 },[enabled,refresh]);
 return {feed,now,refresh};
}
