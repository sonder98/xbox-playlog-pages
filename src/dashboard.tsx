import {sortNintendoByPlaytime} from './nintendo-game-detail';
'use client';
import {lazy,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Gamepad2,LayoutDashboard,Library,Settings,CalendarDays,Search,Clock3,Trophy,X,ArrowRight,ChevronRight,SlidersHorizontal,EyeOff,Sun,Moon} from 'lucide-react';
import {officialGameVisible,type Game,type RecordData} from './data';
import {GameCard,GameCover,GameDetail,Modal} from './components/game';
import {preloadDetailArtwork} from './cover-artwork';
import {NintendoGameCard,NintendoGameDetail} from './components/nintendo-game';
import {PlatformFilters} from './components/platform-filter';
import {PlatformOverview} from './components/platform-overview';
import {CartridgeManager} from './components/nintendo-cartridge';
import {loadCartridgeCatalog} from './cartridge-catalog';
import {scheduleInspectionWarmup} from './cartridge/preload.js';
import {useCartridgePreferences} from './use-cartridge-preferences';
import {usePlatformHealth} from './use-platform-health';
import {NintendoMark,XboxOutlineMark,PlayStationMark} from './components/platform-mark';
import {XboxLogoMark} from './components/xbox-brand-mark';
import {isPlayStationGame,type PlayStationLibrary} from './playstation';
import {combinedPlaytimeLedger,isNintendoGame,matchesPlatform,type NintendoLibrary,type PlatformFilter} from './nintendo';
import {MythicPosterWall} from './components/mythic-wall';
import {MythicShowcase} from './components/mythic-showcase';
import {mythicPosterWall} from './mythic-posters';
import {mythicTitleFoil,useMythicRotationDay,warmMythicFonts,warmMythicPoster} from './mythic-assets';
import {RecentGamesRail} from './components/recent-games';
import {OverviewHeading} from './components/overview-link';
import {DustyPreview,DustyDetails} from './components/dusty-games';
import {rankDustyGames} from './dusty-games';
import {AchievementPreview,AchievementJourney,AchievementShowcases} from './components/achievement-heatmap';
import {completion} from './completion';
import {achievementTimeSpan,compareAchievementTimeSpans} from './achievement-time-span';
import {compareGameCompletionDates} from './game-completion-date';
import {api,playtimeLedgerForBackup,pcMetascoresForDisplay,refreshCloudRecords,needsFullCloudCheckOnOpen,refreshNintendoLibrary,refreshPlayStationLibrary} from './vault';
import {GameLibrarySortControl,GameLibrarySearchControl} from './components/achievement-sort-control';
import {normalizeGameLibrarySort,type GameLibraryFilter,type GameLibrarySort} from './game-library-sort';
import {usePageNavigation} from './navigation';
import {PullToRefresh} from './pull-to-refresh';
import {DeferredPanel} from './components/deferred-panel';
import {hasPendingNintendoAuthorization} from './nintendo-auth-session';
import {applyTheme,readThemePreference,saveThemePreference,type PlaylogTheme} from './theme';
const dt=(s:string|null)=>s?new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'尚未同步';
// Keep all heavily used browsing components eager. Only management and
// explicitly opened design labs are split from the initial application.
const loadManagement=()=>import('./components/management-panels');
const NintendoManage=lazy(()=>loadManagement().then(m=>({default:m.NintendoManage})));
const PlayStationManage=lazy(()=>loadManagement().then(m=>({default:m.PlayStationManage})));
const XboxManage=lazy(()=>loadManagement().then(m=>({default:m.XboxManage})));
const SyncHistory=lazy(()=>loadManagement().then(m=>({default:m.SyncHistory})));
const ManualSyncDialog=lazy(()=>loadManagement().then(m=>({default:m.ManualSyncDialog})));
const MythicFontDemo=lazy(()=>import('./components/mythic-font-demo').then(m=>({default:m.MythicFontDemo})));
const MythicGoldDemo=lazy(()=>import('./components/mythic-gold-demo').then(m=>({default:m.MythicGoldDemo})));
const MythicMomentDemo=lazy(()=>import('./components/mythic-moment-demo').then(m=>({default:m.MythicMomentDemo})));
const ParticleLab=lazy(()=>import('./components/mythic-particle-lab'));
const MOBILE_NAV_IDLE_MS=2000;
const MOBILE_NAV_TAP_MS=2500;
export default function Dashboard({refreshFromCache=false}:{refreshFromCache?:boolean}){
 const [records,setRecords]=useState<RecordData[]>([]),[modal,setModal]=useState<'sync'|'artwork'|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[query,setQuery]=useState(''),[sort,setSort]=useState<GameLibrarySort>('recent'),[filter,setFilter]=useState<GameLibraryFilter>('all');
 const [playstation,setPlayStation]=useState<PlayStationLibrary|null>(null);
 const [nintendo,setNintendo]=useState<NintendoLibrary|null>(null),[platform,setPlatform]=useState<PlatformFilter>('all');
 const [manualPhase,setManualPhase]=useState<'idle'|'queued'|'running'|'deploying'|'ready'|'error'>('idle');
 const [theme,setTheme]=useState<PlaylogTheme>(()=>readThemePreference());
 const mythicRotationDay=useMythicRotationDay();
 useEffect(()=>{applyTheme(theme);},[theme]);
 const toggleTheme=()=>{const next=theme==='dark'?'light':'dark';saveThemePreference(next);applyTheme(next);setTheme(next);};
 // Private preview URL: uses only the current unlocked Xbox data, never mock cards.
 const [fontDemoOpen,setFontDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-font-demo')==='1');
 const [goldDemoOpen,setGoldDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-gold-demo')==='1');
 const [particleLabOpen,setParticleLabOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-particle-lab')==='1');
 const [momentDemoOpen,setMomentDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-moment-demo')==='1');
  const [hiddenIds,setHiddenIds]=useState<string[]>([]),[manageDisplay,setManageDisplay]=useState(false),[draftHidden,setDraftHidden]=useState<string[]>([]),[displayQuery,setDisplayQuery]=useState(''),[displayPlatform,setDisplayPlatform]=useState<PlatformFilter>('all'),[onlyHidden,setOnlyHidden]=useState(false),[savingDisplay,setSavingDisplay]=useState(false),[displayError,setDisplayError]=useState('');
 const {tab,navigate:setTab,back,openLibrary,openAchievementHistory,openDusty,gameId,dayId,showcase,gapShowcase,mythicShowcase,mythicPosterId,openGame,changeGame,openAchievementDay,openAchievementShowcase,openAchievementGapShowcase,openAchievementGame,openMythicShowcase,openMythicPoster,changeAchievementDay}=usePageNavigation();
 const [mobileNavVisible,setMobileNavVisible]=useState(false);
 const mobileNavHideTimer=useRef<number|undefined>(undefined);
 const ignoreMobileScrollUntil=useRef(0);
 const mobileNavKeepUntil=useRef(0);
 useEffect(()=>{
  let touchStartX=0,touchStartY=0,lastScrollY=window.scrollY;
  const showOnMovement=()=>{
   if(!window.matchMedia('(max-width:700px)').matches)return;
   setMobileNavVisible(true);
   window.clearTimeout(mobileNavHideTimer.current);
   // Allow time to choose a tab after movement; a recent tab tap can extend the window.
   const remaining=mobileNavKeepUntil.current-performance.now();
   mobileNavHideTimer.current=window.setTimeout(()=>setMobileNavVisible(false),Math.max(MOBILE_NAV_IDLE_MS,remaining));
  };
  const onScroll=()=>{
   const y=window.scrollY;
   if(Math.abs(y-lastScrollY)>1){
    lastScrollY=y;
    if(performance.now()>=ignoreMobileScrollUntil.current)showOnMovement();
   }
  };
  const onTouchStart=(event:TouchEvent)=>{
   if(event.touches.length!==1)return;
   touchStartX=event.touches[0].clientX;
   touchStartY=event.touches[0].clientY;
  };
  const onTouchMove=(event:TouchEvent)=>{
   if(event.touches.length!==1)return;
   const dx=event.touches[0].clientX-touchStartX;
   const dy=event.touches[0].clientY-touchStartY;
   if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx))showOnMovement();
  };
  const onWheel=(event:WheelEvent)=>{
   if(Math.abs(event.deltaY)>5&&Math.abs(event.deltaY)>Math.abs(event.deltaX))showOnMovement();
  };
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('touchstart',onTouchStart,{passive:true});
  window.addEventListener('touchmove',onTouchMove,{passive:true});
  window.addEventListener('wheel',onWheel,{passive:true});
  return ()=>{
   window.removeEventListener('scroll',onScroll);
   window.removeEventListener('touchstart',onTouchStart);
   window.removeEventListener('touchmove',onTouchMove);
   window.removeEventListener('wheel',onWheel);
   window.clearTimeout(mobileNavHideTimer.current);
  };
 },[]);
 useEffect(()=>{
  // Route restoration uses programmatic scrolling; only user movement should reveal tabs.
  ignoreMobileScrollUntil.current=performance.now()+350;
  // A bottom-tab tap deliberately keeps navigation on screen after the
  // route changes. Other route transitions still hide it immediately.
  if(performance.now()<mobileNavKeepUntil.current)return;
  setMobileNavVisible(false);
  window.clearTimeout(mobileNavHideTimer.current);
 },[tab,gameId,dayId,showcase,gapShowcase]);
 const current=records[0],games=current?.games||[];const allGames=useMemo(()=>[...games,...(nintendo?.games||[]),...(playstation?.games||[])],[current,nintendo,playstation]);const playtimeLedger=playtimeLedgerForBackup();const combinedLedger=useMemo(()=>combinedPlaytimeLedger(playtimeLedger,nintendo?.games||[]),[playtimeLedger,nintendo]);const nintendoMax=Math.max(0,...(nintendo?.games||[]).map(g=>g.minutes||0));const pcScores=pcMetascoresForDisplay();const dusty=useMemo(()=>rankDustyGames(games,pcScores,Date.now(),current?.source||''),[current,pcScores]);const dustyIds=new Set(dusty.map(item=>item.game.id));const selected=allGames.find(g=>g.id===gameId&&(tab==='achievements'||dustyIds.has(g.id)||((isNintendoGame(g)||isPlayStationGame(g)||officialGameVisible(g,current?.source||''))&&!hiddenIds.includes(g.id))));
 useEffect(()=>{api('/api/records').then(async d=>{
  try{const preferences=await api('/api/display-preferences');setHiddenIds(preferences.hiddenGameIds);}
  catch(e){setError((e as Error).message);}
  // Preferences may take time to decrypt. Do not overwrite an already refreshed
  // cloud snapshot with the old record array captured before that await.
  const fresh=await api('/api/records');
  setRecords(previous=>previous[0]&&fresh.records[0]&&previous[0].at>fresh.records[0].at?previous:fresh.records);
 }).catch(e=>setError(e.message)).finally(()=>setLoading(false));},[]);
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
 const nintendoSeenAt=useRef(''),playstationSeenAt=useRef('');
 const refreshPS=useCallback(async(force=false)=>{const next=await refreshPlayStationLibrary(cached=>{if(activeRef.current)setPlayStation(cached);},force);if(!next||!activeRef.current)return false;const changed=next.fetchedAt!==playstationSeenAt.current;playstationSeenAt.current=next.fetchedAt;setPlayStation(next);return changed;},[]);
 const refreshNintendo=useCallback(async(force=false)=>{const next=await refreshNintendoLibrary(cached=>{if(activeRef.current)setNintendo(cached);},force);if(!next||!activeRef.current)return false;const changed=next.fetchedAt!==nintendoSeenAt.current;nintendoSeenAt.current=next.fetchedAt;setNintendo(next);return changed;},[]);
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
  const results=await Promise.allSettled([refreshLatest(0,!startup||refreshFromCache&&needsFullCloudCheckOnOpen()),refreshNintendo(!startup),refreshPS(!startup)]);
  if(!startup&&results.some(result=>result.status==='rejected'))throw Error('部分云端档案暂时无法读取。');
  if(results[0].status==='rejected'&&!results.some(result=>result.status==='fulfilled'&&result.value))throw results[0].reason;
  return results.some(result=>result.status==='fulfilled'&&result.value);
 },[refreshFromCache,refreshLatest,refreshNintendo,refreshPS]);
 const checkAllCloud=useCallback(()=>{
  if(platformCheckPromise.current)return platformCheckPromise.current;
  setPlatformChecking(true);
  const task=Promise.allSettled([refreshLatest(0,true),refreshNintendo(true),refreshPS(true),refreshHealth(true)]).then(results=>{
   if(activeRef.current&&results.some(result=>result.status==='rejected'))setError('部分云端档案暂时无法读取，请稍后重试。');
  }).finally(()=>{platformCheckPromise.current=null;if(activeRef.current)setPlatformChecking(false);});
  platformCheckPromise.current=task;return task;
 },[refreshLatest,refreshNintendo,refreshPS,refreshHealth]);
 useEffect(()=>{
  if(tab!=='manage'||hasPendingNintendoAuthorization())return;
  void refreshLatest(0,Date.now()-lastForcedCloudCheckAt.current>=5*60_000).catch(()=>{});
 },[tab,refreshLatest]);
 // One automatic clock and one resume handler for all three independent archives.
 // Manual actions bypass this throttle; the individual in-flight requests still coalesce.
 useEffect(()=>{
  if(!current)return;
  let last=0;
  const run=(resume=false)=>{
   if(document.visibilityState!=='visible'||hasPendingNintendoAuthorization()||Date.now()-last<15000)return;
   last=Date.now();
   void Promise.allSettled([refreshLatest(15000,resume&&Date.now()-lastForcedCloudCheckAt.current>=5*60_000),refreshNintendo(),refreshPS()]);
  };
  run();
  const interval=window.setInterval(()=>run(),60000),onResume=()=>run(true);
  document.addEventListener('visibilitychange',onResume);
  window.addEventListener('focus',onResume);window.addEventListener('pageshow',onResume);
  return()=>{
   window.clearInterval(interval);document.removeEventListener('visibilitychange',onResume);
   window.removeEventListener('focus',onResume);window.removeEventListener('pageshow',onResume);
  };
 },[current?.profile.xuid,refreshLatest,refreshNintendo,refreshPS]);
 const hiddenSet=useMemo(()=>new Set(hiddenIds),[hiddenIds]);
 const officialAvailableGames=useMemo(()=>allGames.filter(g=>isNintendoGame(g)||isPlayStationGame(g)||officialGameVisible(g,current?.source||'')),[allGames,current?.source]);
 const officialAvailableIds=useMemo(()=>new Set(officialAvailableGames.map(g=>g.id)),[officialAvailableGames]);
 const displayGames=useMemo(()=>officialAvailableGames.filter(g=>!hiddenSet.has(g.id)),[officialAvailableGames,hiddenSet]);
 const hiddenCount=officialAvailableGames.length-displayGames.length;
 const [manageCartridges,setManageCartridges]=useState(false);
 const cartridge=useCartridgePreferences(current?.profile.xuid,nintendo?.games);
 const hasNintendoGames=Boolean(nintendo?.games.length);
 useEffect(()=>{
  if(!hasNintendoGames)return;
  const timer=window.setTimeout(()=>{void loadCartridgeCatalog(import.meta.env.BASE_URL);},250);
  const cancelWarmup=scheduleInspectionWarmup(import.meta.env.BASE_URL+'cartridge-models/');
  return()=>{window.clearTimeout(timer);cancelWarmup();};
 },[hasNintendoGames]);
 const shelfGames=useMemo(()=>sortNintendoByPlaytime((nintendo?.games||[]).filter(g=>!hiddenIds.includes(g.id)||g.id===gameId&&tab==='achievements')),[nintendo,hiddenIds,tab,gameId]);
 const mythicPosters=useMemo(()=>mythicPosterWall([...(current?.games||[]),...(playstation?.games||[])].filter(g=>
  (isPlayStationGame(g)||officialGameVisible(g,current?.source||''))&&!hiddenIds.includes(g.id))),[current,hiddenIds,playstation]);
 useEffect(()=>{
  if(!current||!mythicPosters.length)return;
  // Start downloading collectible fonts and only the first two posters when
  // the unlocked vault arrives, not at the moment the user taps Open.
  void warmMythicFonts();
  for(const poster of mythicPosters.slice(0,2))warmMythicPoster(poster,current.profile);
  // The details page can open any Mythic, not just the latest on the wall.
  const selectedPoster=mythicPosters.find(p=>p.game.id===selected?.id);
  if(selectedPoster)warmMythicPoster(selectedPoster,current.profile,true);
 },[mythicPosters,current?.profile,selected?.id]);
 const managementPlatformGames=useMemo(()=>manageDisplay?officialAvailableGames.filter(g=>matchesPlatform(g,displayPlatform)):[],[manageDisplay,officialAvailableGames,displayPlatform]);
 const managementGames=useMemo(()=>managementPlatformGames.filter(g=>g.name.toLowerCase().includes(displayQuery.trim().toLowerCase())&&(!onlyHidden||draftHidden.includes(g.id))),[managementPlatformGames,displayQuery,onlyHidden,draftHidden]);
 function openDisplayManager(){setDisplayError('');setDraftHidden([...hiddenIds]);setDisplayQuery('');setDisplayPlatform('all');setOnlyHidden(false);setManageDisplay(true);}
 async function saveDisplay(){setSavingDisplay(true);setDisplayError('');try{const saved=await api('/api/display-preferences',{hiddenGameIds:draftHidden});setHiddenIds(saved.hiddenGameIds);setManageDisplay(false);setNotice('游戏库显示设置已保存。');}catch(e){setDisplayError('显示设置保存失败：'+(e as Error).message);}finally{setSavingDisplay(false);}}

 const spanSort=sort==='span-desc'||sort==='span-asc';
 const achievementSpans=useMemo(()=>new Map(spanSort?[...(current?.games||[]),...(playstation?.games||[])].map(g=>[g.id,achievementTimeSpan(g,playtimeLedger)] as const):[]),[spanSort,current,playtimeLedger,playstation]);
 const visible=useMemo(()=>displayGames.filter(g=>matchesPlatform(g,platform)&&g.name.toLowerCase().includes(query.toLowerCase())&&(filter==='all'||!isNintendoGame(g)&&(filter==='mythic'&&completion(g).mythic||filter==='full'&&completion(g).full||filter==='playing'&&!completion(g).mythic))).sort((a,b)=>{
  if(sort==='span-desc'||sort==='span-asc'){
   const difference=compareAchievementTimeSpans(achievementSpans.get(a.id)??null,achievementSpans.get(b.id)??null,sort==='span-desc'?'longest':'shortest');
   if(difference!==0)return difference;
  }else if(sort==='full-date-asc'||sort==='full-date-desc'){
   const difference=compareGameCompletionDates(a,b,'full',sort==='full-date-asc'?'asc':'desc');
   if(difference!==0)return difference;
  }else if(sort==='mythic-date-asc'||sort==='mythic-date-desc'){
   const difference=compareGameCompletionDates(a,b,'mythic',sort==='mythic-date-asc'?'asc':'desc');
   if(difference!==0)return difference;
  }else if(sort==='time')return (b.minutes??-1)-(a.minutes??-1);
  return Date.parse(b.lastPlayed||'1970')-Date.parse(a.lastPlayed||'1970');
 }),[displayGames,platform,query,filter,sort,achievementSpans]);
 function changeLibraryFilter(next:GameLibraryFilter){
  setFilter(next);
  setSort(current=>normalizeGameLibrarySort(next,current,platform));
 }
 function changePlatform(next:PlatformFilter){setPlatform(next);if(next==='nintendo')setFilter('all');setSort(value=>normalizeGameLibrarySort(next==='nintendo'?'all':filter,value,next));}
 function sync(){setModal('sync');}
 function loadAchievements(g:Game){openGame(g.id);}
 const nav=[['overview','概览',LayoutDashboard],['library','游戏库',Library],['achievements','成就',CalendarDays],['manage','管理',Settings]] as const;
 const recent=useMemo(()=>displayGames.filter(g=>g.lastPlayed).sort((a,b)=>Date.parse(b.lastPlayed!)-Date.parse(a.lastPlayed!)||a.name.localeCompare(b.name)).slice(0,10),[displayGames]);
 useEffect(()=>{
  if(tab!=='overview'&&tab!=='library')return;
  const timer=window.setTimeout(()=>{
   if(document.hidden)return;
   for(const game of (tab==='library'?visible:recent).filter(g=>!isNintendoGame(g)).slice(0,3))preloadDetailArtwork(game,import.meta.env.BASE_URL);
  },500);
  return()=>window.clearTimeout(timer);
 },[tab,visible,recent]);
 return <div className="shell"><PullToRefresh checkRecords={checkRefreshRecords}/><aside className="sidebar"><a className="brand" href={import.meta.env.BASE_URL}><span className="brand-icon"><XboxLogoMark className="brand-xbox-mark"/></span><span>GameTime</span></a><nav>{nav.map(([id,label,Icon])=><button key={id} onPointerEnter={id==='manage'?()=>void loadManagement().catch(()=>{}):undefined} onFocus={id==='manage'?()=>void loadManagement().catch(()=>{}):undefined} onClick={()=>setTab(id)} className={tab===id?'active':''}><Icon size={19}/>{label}{tab===id&&<span className="nav-dot"/>}</button>)}</nav></aside><main><div className="content">
 {tab!=='dusty'&&(tab!=='achievements'||(!dayId&&!showcase&&!gapShowcase))&&<div className="title-row app-page-heading">
  <div className="page-heading-actions"><h1>{tab==='overview'?'我的游戏档案':tab==='library'?'全部游戏':tab==='achievements'?'成就热力图':'管理中心'}</h1><button className="theme-toggle" type="button" aria-label={theme==='dark'?'切换至浅色模式':'切换至深色模式'} title={theme==='dark'?'切换至浅色模式':'切换至深色模式'} onClick={toggleTheme}>{theme==='dark'?<Sun size={19} aria-hidden="true"/>:<Moon size={19} aria-hidden="true"/>}</button></div>
  <div className="account page-account"><span className="gamertag">{current?.profile.gamertag||'Xbox 尚未连接'}</span><span className="avatar">{current?.profile.avatar&&<img src={current.profile.avatar} alt="玩家头像" onError={e=>{e.currentTarget.style.display='none';}}/>}<Gamepad2 size={18} aria-hidden="true"/></span></div>
 </div>}
 {error&&<div className="alert error" role="alert">{error}{error.includes('登录')&&<a href={import.meta.env.BASE_URL} target="_top">前往登录</a>}<button aria-label="关闭错误" onClick={()=>setError('')}><X size={16}/></button></div>}{notice&&<div className="alert success" role="status">{notice}<button aria-label="关闭提示" onClick={()=>setNotice('')}><X size={16}/></button></div>}
 {tab==='overview'&&<>
 <section className="panel games-panel" data-overview-section="recent"><OverviewHeading title="最近游玩" badge={recent.length} label="全部游戏" onOpen={openLibrary}/><RecentGamesRail games={recent} onGame={openGame} nintendoMax={nintendoMax}/></section>
 <AchievementPreview games={allGames} records={records} playtimeLedger={combinedLedger} onOpen={openAchievementHistory} onOpenDay={openAchievementDay} onOpenGame={openAchievementGame}/>
 <AchievementShowcases games={games} onOpenRare={openAchievementShowcase} onOpenGap={openAchievementGapShowcase}/>
 <DustyPreview items={dusty} onOpen={openDusty} onGame={openGame}/>
 {!current&&!loading&&<section className="welcome"><div className="welcome-copy"><span className="pill"><span className="dot green"/>为你自己而建</span><h2>下一场冒险之前，<br/>先收藏走过的世界。</h2><p>读取 微软 Xbox 记录，汇集游戏、累计时长和成就。<br/>从今天开始，拥有一份持续生长的游戏档案。</p><button className="primary" onClick={()=>setModal('sync')}>开始连接 <ArrowRight size={17}/></button><small>数据来自微软 Xbox 官方接口</small></div><div className="hero-art" aria-hidden="true"><div className="orbit one"/><div className="orbit two"/><div className="orbit three"/><div className="controller"><Gamepad2 size={130} strokeWidth={1.1}/></div><div className="art-tag t1"><Trophy size={19}/>成就收藏</div><div className="art-tag t2"><Clock3 size={18}/>游戏时光</div><div className="spark s1"/><div className="spark s2"/></div></section>}
 <PlatformOverview games={allGames} ready={!!current}/>

</>}
 {tab==='dusty'&&<DustyDetails items={dusty} onGame={openGame}/>}
 {tab==='achievements'&&<AchievementJourney games={allGames} records={records} playtimeLedger={combinedLedger} dayId={dayId} showcase={showcase} gapShowcase={gapShowcase} onBack={dayId?back:()=>setTab('overview')} onOpenDay={openAchievementDay} onChangeDay={changeAchievementDay} onOpenGame={openAchievementGame}/>} 
 {tab==='library'&&<section className="panel games-panel library-games-panel" data-title-foil={mythicTitleFoil(mythicRotationDay)}><div className="toolbar"><div className="filters"><PlatformFilters filter={filter} platform={platform} onFilter={changeLibraryFilter} onPlatform={changePlatform} onOpenMythic={openMythicShowcase} mythicDisabled={!mythicPosters.length} hasPlayStation={!!playstation?.games.length}/><div className="library-toolbar-actions"><GameLibrarySortControl sort={sort} filter={filter} platform={platform} onChange={setSort}/><GameLibrarySearchControl query={query} onChange={setQuery}/><span className="library-game-count" role="status" aria-live="polite">游戏数：{visible.length}</span></div></div></div>{renderGames(visible)}</section>}
 {tab==='manage'&&<DeferredPanel><div className="manage-page" data-page="manage">
  <section className="manage-section" aria-label="Xbox 同步设置">
   <XboxManage record={current} loading={loading} phase={manualPhase} onSync={sync} onArtwork={()=>setModal('artwork')} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()}/>
  </section>
  <section className="manage-section" aria-label="Nintendo Switch 同步设置">
   <NintendoManage library={nintendo} onRefresh={refreshNintendoAfterManual} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()} onManageCartridges={()=>setManageCartridges(true)}/>
  </section>
  <section className="manage-section" aria-label="PlayStation 同步设置">
   <PlayStationManage library={playstation} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()}/>
  </section>
  <section className="manage-section display-management-section" aria-label="跨平台展示设置">
   <button type="button" className="panel visibility-panel display-management-entry" aria-label="管理展示" disabled={loading||!officialAvailableGames.length} onClick={openDisplayManager}>
    <span className="display-management-icon"><SlidersHorizontal size={22} aria-hidden="true"/></span><span className="display-management-copy"><strong>管理展示</strong><small>展示 {displayGames.length} · 隐藏 {hiddenCount}</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>
  </section>
  <section className="manage-section" id="sync-history" aria-labelledby="manage-history-title">
   <div className="manage-section-heading"><div><h2 id="manage-history-title">同步历史</h2></div></div>
   <SyncHistory records={records} nintendoHistory={nintendo?.history||[]} playstationHistory={playstation?.history||[]} checking={cloudChecking||platformChecking}
    onCheckCloud={()=>void checkAllCloud()}/>
  </section>
 </div></DeferredPanel>}
 {tab!=='manage'&&<footer><span><span className="dot green"/>GameTime</span><span>{current?'最后记录 '+dt(current.at):'连接账号后开始记录'} · 时间显示为北京时间</span></footer>}</div></main>
 {modal&&<DeferredPanel onClose={()=>setModal(null)}><ManualSyncDialog onClose={()=>setModal(null)} mode={modal} lastArtworkRefresh={current?.artworkRefresh} lastAt={current?.at||null} onUpdated={setRecords} onPhase={setManualPhase}/></DeferredPanel>}
 {manageDisplay&&<Modal title="游戏库显示管理" onClose={()=>{if(!savingDisplay)setManageDisplay(false);}} className="display-manager">
   <h2>管理展示</h2>
   <div className="display-platform-filter" role="group" aria-label="展示管理平台筛选">{([["all","全部"],["xbox","Xbox"],["nintendo","Switch"],["playstation","PlayStation"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={displayPlatform===id} disabled={savingDisplay} onClick={()=>setDisplayPlatform(id)}>{id==="xbox"?<XboxOutlineMark/>:id==="nintendo"?<NintendoMark/>:id==='playstation'?<PlayStationMark/>:null}<span>{label}</span></button>)}</div>
   <label className="search"><Search size={17}/><input aria-label="搜索展示管理中的游戏" placeholder="搜索游戏名称…" value={displayQuery} onChange={e=>setDisplayQuery(e.target.value)}/></label>
   <div className="display-manager-actions"><label><input type="checkbox" checked={onlyHidden} onChange={e=>setOnlyHidden(e.target.checked)}/>仅看已隐藏</label><button className="text-button" disabled={savingDisplay} onClick={()=>setDraftHidden(ids=>ids.filter(id=>!officialAvailableIds.has(id)))}>{displayPlatform==='all'?'全部展示':'全部平台展示'}</button></div>
   <p className="display-manager-count" role="status">展示 {managementPlatformGames.filter(g=>!draftHidden.includes(g.id)).length} · 隐藏 {managementPlatformGames.filter(g=>draftHidden.includes(g.id)).length}</p>
   <div className="display-manager-list" key={displayPlatform}>{managementGames.length?(['xbox','nintendo','playstation'] as const).map(p=>{
    const group=managementGames.filter(g=>matchesPlatform(g,p));
    if(!group.length)return null;
    return <section key={p} className="display-platform-group" data-platform={p} aria-label={p==='xbox'?'Xbox':p==='playstation'?'PlayStation':'Nintendo Switch'}>
     <h3 className="display-platform-heading">{p==='xbox'?<XboxOutlineMark/>:p==='playstation'?<PlayStationMark/>:<NintendoMark/>}<span>{p==='xbox'?'Xbox':p==='playstation'?'PlayStation':'Nintendo Switch'}</span><small>{group.length} 款</small></h3>
     {group.map(g=><label key={g.id} className={'display-game-choice'+(draftHidden.includes(g.id)?' is-hidden':'')}><input type="checkbox" aria-label={'显示 '+g.name} checked={!draftHidden.includes(g.id)} disabled={savingDisplay} onChange={e=>setDraftHidden(ids=>e.target.checked?ids.filter(id=>id!==g.id):[...ids,g.id])}/><span className="display-game-cover"><GameCover game={g}/></span><span className="display-game-name">{g.name}</span>{draftHidden.includes(g.id)&&<EyeOff size={16} aria-label="已隐藏"/>}</label>)}
    </section>;
   }):<p className="small-empty">{onlyHidden?'没有符合条件的已隐藏游戏':'没有匹配的游戏'}</p>}</div>
   {displayError&&<p className="inline-error" role="alert">{displayError}</p>}
   <div className="display-manager-footer"><button className="secondary" disabled={savingDisplay} onClick={()=>setManageDisplay(false)}>取消</button><button className="primary" disabled={savingDisplay} onClick={saveDisplay}>{savingDisplay?'保存中…':'保存展示设置'}</button></div>
 </Modal>}
 {manageCartridges&&tab==='manage'&&<CartridgeManager games={nintendo?.games||[]} hiddenIds={hiddenIds} preferences={cartridge.preferences} onSave={cartridge.save} onClose={()=>setManageCartridges(false)} loading={cartridge.loading} syncError={cartridge.error}/>}
  {mythicShowcase&&tab==='library'&&current&&<MythicShowcase posters={mythicPosters} profile={current.profile}
   onClose={back} onOpen={openMythicPoster}/>}
 {selected&&!mythicPosterId&&!mythicShowcase&&!fontDemoOpen&&!goldDemoOpen&&!momentDemoOpen&&!particleLabOpen&&(isNintendoGame(selected)?<NintendoGameDetail key="nintendo-gallery" game={selected} games={nintendo?.games||[]} shelfGames={shelfGames} preferences={cartridge.preferences} coverageDates={nintendo?.coverageDates||[]} max={nintendoMax} onClose={back} onSelect={changeGame}/>:<GameDetail game={selected} onClose={back}
   titleFoil={mythicTitleFoil(mythicRotationDay)}
   onOpenMythic={mythicPosters.some(p=>p.game.id===selected.id)?
    ()=>openMythicPoster(selected.id):undefined}/>)}
  {mythicPosterId&&current&&mythicPosters.length>0&&
   <MythicPosterWall posters={mythicPosters} profile={current.profile}
    initialGameId={mythicPosterId} allowNavigation={mythicShowcase}
    onClose={back}/>} 
 {fontDemoOpen&&current&&mythicPosters.length>0&&
  <DeferredPanel onClose={()=>setFontDemoOpen(false)}><MythicFontDemo posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-font-demo');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setFontDemoOpen(false);
  }}/></DeferredPanel>} 
 {goldDemoOpen&&current&&mythicPosters.length>0&&
  <DeferredPanel onClose={()=>setGoldDemoOpen(false)}><MythicGoldDemo posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-gold-demo');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setGoldDemoOpen(false);
  }}/></DeferredPanel>} 
 {particleLabOpen&&!loading&&current&&<DeferredPanel onClose={()=>setParticleLabOpen(false)}><ParticleLab posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-particle-lab');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setParticleLabOpen(false);
  }}/></DeferredPanel>}
 {momentDemoOpen&&current&&mythicPosters.length>0&&
  <DeferredPanel onClose={()=>setMomentDemoOpen(false)}><MythicMomentDemo posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-moment-demo');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setMomentDemoOpen(false);
  }}/></DeferredPanel>} 
 <nav className={'mobile-nav'+(mobileNavVisible?' is-visible':'')} aria-label="主导航">{nav.map(([id,label,Icon])=><button key={id} onClick={event=>{
   event.currentTarget.blur();
   ignoreMobileScrollUntil.current=performance.now()+350;
   mobileNavKeepUntil.current=performance.now()+MOBILE_NAV_TAP_MS;
   setMobileNavVisible(true);
   window.clearTimeout(mobileNavHideTimer.current);
   // Each tap restarts the visibility window, even when selecting the
   // already-active tab. This timer is shared with the scroll logic.
   mobileNavHideTimer.current=window.setTimeout(()=>{
    mobileNavKeepUntil.current=0;
    setMobileNavVisible(false);
   },MOBILE_NAV_TAP_MS);
   setTab(id);
  }} aria-current={tab===id?'page':undefined}><Icon size={21}/><span>{label}</span></button>)}</nav>

 </div>;
 function renderGames(list:Game[]){return list.length?<div className="game-cards">{list.map((g,index)=>isNintendoGame(g)?<NintendoGameCard key={g.id} game={g} max={nintendoMax} priority={index<2} onOpen={()=>loadAchievements(g)}/>:<GameCard key={g.id} game={g} priority={index<2} playtimeLedger={playtimeLedger} onOpen={()=>loadAchievements(g)}/>)}</div>:<Empty title={loading?'正在读取记录…':hiddenCount===officialAvailableGames.length&&officialAvailableGames.length?'所有游戏已隐藏':query||filter!=='all'?'没有匹配的游戏':'游戏故事，从连接开始'} text={hiddenCount===officialAvailableGames.length&&officialAvailableGames.length?'前往「管理」页面，恢复想展示的游戏。':query||filter!=='all'?'试试其他名称或筛选条件。':'微软 首次同步成功后，你的游戏会出现在这里。'}/>;}

}
function Empty({title,text,action}:{title:string;text:string;action?:React.ReactNode}){return <div className="empty"><div className="empty-icon"><Gamepad2 size={32}/></div><h3>{title}</h3><p>{text}</p>{action}</div>}
