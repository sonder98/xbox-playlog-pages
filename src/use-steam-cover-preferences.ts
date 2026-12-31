import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {SteamCoverChoices} from './steam.ts';
import {mergeSteamCoverPreferences,steamCoverChoices,type SteamCoverPreferences,type SteamCoverPreference} from './steam-cover-preferences.ts';
import {loadSteamCoverPreferences,writeSteamCoverPreference} from './vault.ts';

export type SteamCoverSyncStatus='idle'|'loading'|'saving'|'synced'|'offline'|'local';
export function useSteamCoverPreferences(scope:string|undefined,appids:readonly number[]|undefined,initial:SteamCoverPreferences={}){
 const appidKey=useMemo(()=>[...new Set(appids||[])].filter(id=>Number.isSafeInteger(id)&&id>0).sort((a,b)=>a-b).join(','),[appids]);
 const ids=useMemo(()=>appidKey?appidKey.split(',').map(Number):[],[appidKey]);
 const [preferences,setPreferences]=useState<SteamCoverPreferences>(initial);
 const owner=useRef(scope);
 const [status,setStatus]=useState<SteamCoverSyncStatus>('idle'),[error,setError]=useState('');
 const generation=useRef(0),savingCount=useRef(0),saveQueue=useRef<Promise<void>>(Promise.resolve()),cloudEnabled=useRef(true);
 useEffect(()=>{
  generation.current++;if(owner.current!==scope){owner.current=scope;setPreferences({});}setStatus('idle');setError('');
  return()=>{generation.current++;};
 },[scope]);
 useEffect(()=>{
  if(!scope||!ids.length){setStatus('idle');return;}
  const token=generation.current;let active=true,busy=false;
  const refresh=async()=>{
   if(!active||busy||savingCount.current||document.visibilityState==='hidden')return;
   busy=true;setStatus(current=>current==='saving'?current:'loading');
   try{
    const result=await loadSteamCoverPreferences(ids,cached=>{if(active&&token===generation.current)setPreferences(previous=>mergeSteamCoverPreferences(previous,cached));});
    if(active&&token===generation.current){
     cloudEnabled.current=result.cloud;
     setPreferences(previous=>mergeSteamCoverPreferences(previous,result.preferences));
     setError(result.error);
     setStatus(result.error?'offline':result.cloud?'synced':'local');
    }
   }catch(reason){
    if(active&&token===generation.current){setError(reason instanceof Error?reason.message:'Steam 封面设置读取失败。');setStatus('offline');}
   }finally{busy=false;}
  };
  void refresh();
  const resume=()=>void refresh();
  const timer=window.setInterval(resume,60000);
  window.addEventListener('focus',resume);window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
 },[scope,appidKey]);
 const choose=useCallback((appid:number,gridId:number|null)=>{
  if(!scope){setError('请先解锁游戏档案。');return;}
  const token=generation.current,id=String(appid),pending:SteamCoverPreference={gridId,updatedAt:Date.now()};
  savingCount.current++;setStatus('saving');setError('');
  setPreferences(previous=>mergeSteamCoverPreferences(previous,{[id]:pending}));
  const operation=saveQueue.current.then(()=>writeSteamCoverPreference(appid,gridId));
  saveQueue.current=operation.then(()=>undefined,()=>undefined);
  let failed=false;
  void operation.then(value=>{
   if(token===generation.current){setPreferences(previous=>mergeSteamCoverPreferences(previous,{[id]:value}));setError('');}
  }).catch(reason=>{
   failed=true;
   if(token===generation.current){setError(reason instanceof Error?reason.message+' 本机选择已保留，联网后会自动重试。':'Steam 封面云同步失败，本机选择已保留。');setStatus('offline');}
  }).finally(()=>{
   savingCount.current=Math.max(0,savingCount.current-1);
   if(token===generation.current&&savingCount.current===0)setStatus(failed?'offline':cloudEnabled.current?'synced':'local');
   else if(token===generation.current)setStatus('saving');
  });
 },[scope]);
 const choices:SteamCoverChoices=useMemo(()=>steamCoverChoices(preferences),[preferences]);
 return {choices,status,error,choose};
}
