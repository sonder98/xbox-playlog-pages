import type {ArchiveCheck} from './auxiliary-archive';
import {useCallback,useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import type {RecordData} from './data';
import type {NintendoLibrary} from './nintendo';
import type {PlayStationLibrary} from './playstation';
import type {SteamLibrary} from './steam';
import type {PageTab} from './navigation';
import {refreshCloudRecords,needsFullCloudCheckOnOpen,refreshNintendoLibrary,refreshPlayStationLibrary,refreshSteamLibrary,startupSnapshot} from './vault';
import {usePlatformHealth} from './use-platform-health';
import {hasPendingNintendoAuthorization} from './nintendo-auth-session';
type Setter<T>=Dispatch<SetStateAction<T>>;
/** Refresh orchestration only. Encrypted archives and publication policy live elsewhere. */
export function useArchiveRefresh({refreshFromCache,tab,accountId,setRecords,setNintendo,setPlayStation,setSteam,setError}:{
 refreshFromCache:boolean;tab:PageTab;accountId:string|undefined;setRecords:Setter<RecordData[]>;setNintendo:Setter<NintendoLibrary|null>;setPlayStation:Setter<PlayStationLibrary|null>;setSteam:Setter<SteamLibrary|null>;setError:Setter<string>;
}){
 // The Manage tab and resumed PWA should show the latest *published* snapshot,
 // not only the records that were decrypted when this page opened.
 // A shared promise prevents duplicate downloads from tab, focus and initial unlock.
 const [cloudChecking,setCloudChecking]=useState(false),[platformChecking,setPlatformChecking]=useState(false);
 const {feed:healthFeed,now:healthNow,refresh:refreshHealth}=usePlatformHealth(tab==='manage');
 const platformCheckPromise=useRef<Promise<void>|null>(null);
 const lastForcedCloudCheckAt=useRef(0);
 const autoRefreshPromise=useRef<Promise<boolean>|null>(null);
 const autoRefreshForced=useRef(false);
 const lastAutoRefreshAt=useRef(refreshFromCache?0:Date.now());
 const activeRef=useRef(true);
 useEffect(()=>{activeRef.current=true;return()=>{activeRef.current=false;};},[]);
 const initial=startupSnapshot();
 const nintendoSeenAt=useRef(initial.nintendo?.fetchedAt||''),playstationSeenAt=useRef(initial.playstation?.fetchedAt||''),steamSeenAt=useRef(initial.steam?.fetchedAt||'');
 const [steamState,setSteamState]=useState<'idle'|'loading'|'ready'|'missing'|'error'>(initial.steam?'ready':'idle');
 const seenAccount=useRef(accountId);
 useEffect(()=>{if(seenAccount.current===accountId)return;seenAccount.current=accountId;nintendoSeenAt.current='';playstationSeenAt.current='';steamSeenAt.current='';setSteamState('idle');},[accountId]);
 const refreshSteam=useCallback(async(force:ArchiveCheck=false)=>{
  if(!accountId)return false;
  if(!steamSeenAt.current)setSteamState('loading');
  try{
   const next=await refreshSteamLibrary(cached=>{if(activeRef.current){steamSeenAt.current=cached.fetchedAt;setSteam(cached);setSteamState('ready');}},force||'pull');
   if(!activeRef.current)return false;
   if(!next){setSteamState(steamSeenAt.current?'ready':'missing');return false;}
   const changed=next.fetchedAt!==steamSeenAt.current;steamSeenAt.current=next.fetchedAt;setSteam(next);setSteamState('ready');return changed;
  }catch(error){if(activeRef.current)setSteamState(steamSeenAt.current?'ready':'error');throw error;}
 },[accountId,setSteam]);
 const refreshPS=useCallback(async(force:ArchiveCheck=false)=>{const next=await refreshPlayStationLibrary(cached=>{if(activeRef.current){playstationSeenAt.current=cached.fetchedAt;setPlayStation(cached);}},force);if(!next||!activeRef.current)return false;const changed=next.fetchedAt!==playstationSeenAt.current;playstationSeenAt.current=next.fetchedAt;setPlayStation(next);return changed;},[]);
 const refreshNintendo=useCallback(async(force:ArchiveCheck=false)=>{const next=await refreshNintendoLibrary(cached=>{if(activeRef.current){nintendoSeenAt.current=cached.fetchedAt;setNintendo(cached);}},force);if(!next||!activeRef.current)return false;const changed=next.fetchedAt!==nintendoSeenAt.current;nintendoSeenAt.current=next.fetchedAt;setNintendo(next);return changed;},[]);
 // Nintendo's manual-sync completion polling must bypass a lagging public marker.
 const refreshNintendoAfterManual=useCallback(()=>refreshNintendo(true).catch(()=>false),[refreshNintendo]);
 const refreshLatest=useCallback((minIntervalMs=15_000,force=false):Promise<boolean>=>{
  if(autoRefreshPromise.current){
   if(force&&!autoRefreshForced.current)return autoRefreshPromise.current.catch(()=>false).then(()=>refreshLatest(0,true));
   return autoRefreshPromise.current;
  }
  if(!force&&Date.now()-lastAutoRefreshAt.current<minIntervalMs)return Promise.resolve(false);
  lastAutoRefreshAt.current=Date.now();
  autoRefreshForced.current=force;
  if(force){lastForcedCloudCheckAt.current=Date.now();setCloudChecking(true);}
  const task=refreshCloudRecords({force}).then(latest=>{
   if(activeRef.current&&latest)setRecords(latest);
   return !!latest;
  }).finally(()=>{autoRefreshPromise.current=null;autoRefreshForced.current=false;if(activeRef.current)setCloudChecking(false);});
  autoRefreshPromise.current=task;
  return task;
 },[]);
 // Startup and manual pull share the same in-flight data check and visual feedback.
 const checkRefreshRecords=useCallback(async(startup:boolean)=>{
  const check=startup?false:'pull';
  const results=await Promise.allSettled([
   refreshLatest(0,needsFullCloudCheckOnOpen()&&(startup?refreshFromCache:Date.now()-lastForcedCloudCheckAt.current>=5*60_000)),
   refreshNintendo(check),refreshPS(check),refreshSteam(check)
  ]);
  if(!startup&&results.some(result=>result.status==='rejected'))throw Error('部分云端档案暂时无法读取。');
  if(results[0].status==='rejected'&&!results.some(result=>result.status==='fulfilled'&&result.value))throw results[0].reason;
  return results.some(result=>result.status==='fulfilled'&&result.value);
 },[refreshFromCache,refreshLatest,refreshNintendo,refreshPS,refreshSteam]);
 const checkAllCloud=useCallback(()=>{
  if(platformCheckPromise.current)return platformCheckPromise.current;
  setPlatformChecking(true);
  const task=Promise.allSettled([refreshLatest(0,true),refreshNintendo(true),refreshPS(true),refreshSteam(true),refreshHealth(true)]).then(results=>{
   if(activeRef.current&&results.some(result=>result.status==='rejected'))setError('部分云端档案暂时无法读取，请稍后重试。');
  }).finally(()=>{platformCheckPromise.current=null;if(activeRef.current)setPlatformChecking(false);});
  platformCheckPromise.current=task;return task;
 },[refreshLatest,refreshNintendo,refreshPS,refreshSteam,refreshHealth]);
 useEffect(()=>{
  if(tab!=='manage'||hasPendingNintendoAuthorization())return;
  void refreshLatest(0,Date.now()-lastForcedCloudCheckAt.current>=5*60_000).catch(()=>{});
 },[tab,refreshLatest]);
 // One automatic clock and resume handler for all platform archives.
 // Manual actions bypass this throttle; the individual in-flight requests still coalesce.
 useEffect(()=>{
  if(!accountId)return;
  let last=0;
  const run=(resume=false)=>{
   if(document.visibilityState!=='visible'||hasPendingNintendoAuthorization()||Date.now()-last<15000)return;
   last=Date.now();
   void Promise.allSettled([refreshLatest(15000,resume&&Date.now()-lastForcedCloudCheckAt.current>=5*60_000),refreshNintendo(),refreshPS(),refreshSteam()]);
  };
  run();
  const interval=window.setInterval(()=>run(),60000),onResume=()=>run(true);
  document.addEventListener('visibilitychange',onResume);
  window.addEventListener('focus',onResume);window.addEventListener('pageshow',onResume);window.addEventListener('online',onResume);
  return()=>{
   window.clearInterval(interval);document.removeEventListener('visibilitychange',onResume);
   window.removeEventListener('focus',onResume);window.removeEventListener('pageshow',onResume);window.removeEventListener('online',onResume);
  };
 },[accountId,refreshLatest,refreshNintendo,refreshPS,refreshSteam]);

 return {cloudChecking,platformChecking,healthFeed,healthNow,checkRefreshRecords,checkAllCloud,refreshNintendoAfterManual,steamState,retrySteam:()=>refreshSteam(true).catch(()=>false)};
}
