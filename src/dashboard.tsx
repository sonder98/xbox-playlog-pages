'use client';
import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Gamepad2,LayoutDashboard,Library,History,Settings,CalendarDays,ArrowUpRight,RefreshCw,Check,CircleHelp,Search,Clock3,Trophy,X,ArrowRight,ChevronRight,SlidersHorizontal,EyeOff,Medal,Sun,Moon,Image as ImageIcon} from 'lucide-react';
import {compareRecords,officialGameVisible,syncMechanismLabel,type Game,type RecordData} from './data';
import {GameCard,GameCover,GameDetail,Modal} from './components/game';
import {MythicPosterWall} from './components/mythic-wall';
import {MythicFontDemo} from './components/mythic-font-demo';
import {MythicGoldDemo} from './components/mythic-gold-demo';
import {MythicMomentDemo} from './components/mythic-moment-demo';
import {MythicShowcase} from './components/mythic-showcase';
import {mythicPosterWall} from './mythic-posters';
import {mythicTitleFoil,useMythicRotationDay,warmMythicFonts,warmMythicPoster} from './mythic-assets';
import {RecentGamesRail} from './components/recent-games';
import {DustyPreview,DustyDetails} from './components/dusty-games';
import {rankDustyGames} from './dusty-games';
import {AchievementPreview,AchievementJourney,AchievementShowcases} from './components/achievement-heatmap';
import {completion} from './completion';
import {achievementTimeSpan,compareAchievementTimeSpans} from './achievement-time-span';
import {compareGameCompletionDates} from './game-completion-date';
import {api,playtimeLedgerForBackup,pcMetascoresForDisplay,refreshCloudRecords,needsFullCloudCheckOnOpen,checkPublishedSnapshotFreshness} from './vault';
import {ManualSyncDialog} from './components/manual-sync';
import {GameLibrarySortControl,GameLibrarySearchControl} from './components/achievement-sort-control';
import {normalizeGameLibrarySort,type GameLibraryFilter,type GameLibrarySort} from './game-library-sort';
import {usePageNavigation} from './navigation';
import {PullToRefresh} from './pull-to-refresh';
import {applyTheme,readThemePreference,saveThemePreference,type PlaylogTheme} from './theme';
const fmt=(m:number|null)=>m===null?'暂无数据':(m/60).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 小时';
const dt=(s:string|null)=>s?new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'尚未同步';
const ParticleLab=lazy(()=>import('./components/mythic-particle-lab'));
const MOBILE_NAV_IDLE_MS=2000;
const MOBILE_NAV_TAP_MS=2500;
export default function Dashboard({onLock,locking=false,refreshFromCache=false}:{onLock:()=>void;locking?:boolean;refreshFromCache?:boolean}){
 const [records,setRecords]=useState<RecordData[]>([]),[modal,setModal]=useState<'sync'|'artwork'|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[query,setQuery]=useState(''),[sort,setSort]=useState<GameLibrarySort>('recent'),[filter,setFilter]=useState<GameLibraryFilter>('all');
 const [manualPhase,setManualPhase]=useState<'idle'|'queued'|'running'|'deploying'|'ready'|'error'>('idle');
 const [cloudFreshness,setCloudFreshness]=useState<'checking'|'latest'|'stale'|'unknown'>('checking');
 const [theme,setTheme]=useState<PlaylogTheme>(()=>readThemePreference());
 const mythicRotationDay=useMythicRotationDay();
 useEffect(()=>{applyTheme(theme);},[theme]);
 const toggleTheme=()=>{const next=theme==='dark'?'light':'dark';saveThemePreference(next);applyTheme(next);setTheme(next);};
 // Private preview URL: uses only the current unlocked Xbox data, never mock cards.
 const [fontDemoOpen,setFontDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-font-demo')==='1');
 const [goldDemoOpen,setGoldDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-gold-demo')==='1');
 const [particleLabOpen,setParticleLabOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-particle-lab')==='1');
 const [momentDemoOpen,setMomentDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-moment-demo')==='1');
  const [hiddenIds,setHiddenIds]=useState<string[]>([]),[manageDisplay,setManageDisplay]=useState(false),[draftHidden,setDraftHidden]=useState<string[]>([]),[displayQuery,setDisplayQuery]=useState(''),[onlyHidden,setOnlyHidden]=useState(false),[savingDisplay,setSavingDisplay]=useState(false),[displayError,setDisplayError]=useState('');
 const {tab,navigate:setTab,back,openLibrary,gameId,dayId,showcase,gapShowcase,mythicShowcase,mythicPosterId,openGame,openAchievementDay,openAchievementShowcase,openAchievementGapShowcase,openAchievementGame,openMythicShowcase,openMythicPoster,changeAchievementDay}=usePageNavigation();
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
 const current=records[0],games=current?.games||[];const playtimeLedger=playtimeLedgerForBackup();const pcScores=pcMetascoresForDisplay();const dusty=useMemo(()=>rankDustyGames(games,pcScores,Date.now(),current?.source||''),[current,pcScores]);const dustyIds=new Set(dusty.map(item=>item.game.id));const selected=games.find(g=>g.id===gameId&&(tab==='achievements'||dustyIds.has(g.id)||(officialGameVisible(g,current?.source||'')&&!hiddenIds.includes(g.id))));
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
 const [cloudChecking,setCloudChecking]=useState(false);
 const lastForcedCloudCheckAt=useRef(0);
 const autoRefreshPromise=useRef<Promise<void>|null>(null);
 const lastAutoRefreshAt=useRef(refreshFromCache?0:Date.now());
 const activeRef=useRef(true);
 useEffect(()=>()=>{activeRef.current=false;},[]);
 const refreshLatest=useCallback((warnForCachedStartup=false,minIntervalMs=15_000,force=false):Promise<void>=>{
  if(autoRefreshPromise.current)return force?autoRefreshPromise.current.then(()=>refreshLatest(warnForCachedStartup,0,true)):autoRefreshPromise.current;
  if(!force&&Date.now()-lastAutoRefreshAt.current<minIntervalMs)return Promise.resolve();
  lastAutoRefreshAt.current=Date.now();
  if(force){lastForcedCloudCheckAt.current=Date.now();setCloudChecking(true);}
  const task=(async()=>{
   let checkedFreshness:'latest'|'stale'|'unknown'='unknown';
   try{checkedFreshness=await checkPublishedSnapshotFreshness();}catch{}
   setCloudFreshness(force?'checking':checkedFreshness);
   try{
    const latest=await refreshCloudRecords({force:force||checkedFreshness==='unknown'});
    if(activeRef.current&&latest){setRecords(latest);setCloudFreshness('latest');}
    else if(activeRef.current&&(force||checkedFreshness==='unknown'))setCloudFreshness('latest');
   }catch{
    if(activeRef.current&&checkedFreshness!=='stale'&&(warnForCachedStartup||force))setCloudFreshness('unknown');
    if(activeRef.current&&(warnForCachedStartup||force))setNotice('最新云端档案暂时无法读取，当前仍显示此前同步的数据，请稍后重试。');
   }
  })().finally(()=>{autoRefreshPromise.current=null;if(activeRef.current)setCloudChecking(false);});
  autoRefreshPromise.current=task;
  return task;
 },[]);
 useEffect(()=>{
  // Start from encrypted IndexedDB immediately. A stale cache is checked
  // against the actual cloud vault even when Pages' tiny status is lagging.
  void refreshLatest(refreshFromCache,0,refreshFromCache&&needsFullCloudCheckOnOpen());
 },[refreshFromCache,refreshLatest]);
 useEffect(()=>{
  if(tab!=='manage')return;
  // The published status marker can lag behind an already-uploaded encrypted
  // Release. Verify the full vault on Manage entry, at most once per 5 min.
  void refreshLatest(false,0,Date.now()-lastForcedCloudCheckAt.current>=5*60_000);
 },[tab,refreshLatest]);
 useEffect(()=>{
  // Check the tiny published timestamp on EVERY unlocked page, not only Manage.
  // An open Overview/Library/Achievements tab must not sit on old Xbox data
  // indefinitely. The ~25 MB encrypted vault is fetched only if latestAt advanced.
  const interval=window.setInterval(()=>{
   if(document.visibilityState==='visible')void refreshLatest();
  },60_000);
  return()=>window.clearInterval(interval);
 },[refreshLatest]);
 useEffect(()=>{
  const onResume=()=>{
   if(document.visibilityState==='visible')void refreshLatest(false,0,Date.now()-lastForcedCloudCheckAt.current>=5*60_000);
  };
  document.addEventListener('visibilitychange',onResume);
  window.addEventListener('focus',onResume);
  window.addEventListener('pageshow',onResume);
  return()=>{
   document.removeEventListener('visibilitychange',onResume);
   window.removeEventListener('focus',onResume);
   window.removeEventListener('pageshow',onResume);
  };
 },[refreshLatest]);
 const hiddenSet=new Set(hiddenIds);
 const officialAvailableGames=games.filter(g=>officialGameVisible(g,current?.source||''));
 const officialAvailableIds=new Set(officialAvailableGames.map(g=>g.id));
 const displayGames=officialAvailableGames.filter(g=>!hiddenSet.has(g.id));
 const hiddenCount=officialAvailableGames.length-displayGames.length;
 const mythicPosters=useMemo(()=>mythicPosterWall((current?.games||[]).filter(g=>
  officialGameVisible(g,current?.source||'')&&!hiddenIds.includes(g.id))),[current,hiddenIds]);
 useEffect(()=>{
  if(!current||!mythicPosters.length)return;
  // Start downloading collectible fonts and only the first two posters when
  // the unlocked vault arrives, not at the moment the user taps Open.
  void warmMythicFonts();
  for(const poster of mythicPosters.slice(0,2))warmMythicPoster(poster,current.profile);
  // The details page can open any Mythic, not just the latest on the wall.
  const selectedPoster=mythicPosters.find(p=>p.game.id===selected?.id);
  if(selectedPoster)warmMythicPoster(selectedPoster,current.profile);
 },[mythicPosters,current?.profile,selected?.id]);
 const managementGames=officialAvailableGames.filter(g=>g.name.toLowerCase().includes(displayQuery.trim().toLowerCase())&&(!onlyHidden||draftHidden.includes(g.id)));
 function openDisplayManager(){setDisplayError('');setDraftHidden([...hiddenIds]);setDisplayQuery('');setOnlyHidden(false);setManageDisplay(true);}
 async function saveDisplay(){setSavingDisplay(true);setDisplayError('');try{const saved=await api('/api/display-preferences',{hiddenGameIds:draftHidden});setHiddenIds(saved.hiddenGameIds);setManageDisplay(false);setNotice('游戏库显示设置已保存。');}catch(e){setDisplayError('显示设置保存失败：'+(e as Error).message);}finally{setSavingDisplay(false);}}

 const known=games.filter(g=>g.minutes!==null);const totalMinutes=known.reduce((a,g)=>a+(g.minutes||0),0),totalEarned=games.reduce((a,g)=>a+g.earned,0),completed=games.filter(g=>completion(g).mythic).length;
 const achievementSpans=useMemo(()=>new Map((current?.games||[]).map(g=>[g.id,achievementTimeSpan(g,playtimeLedger)])),[current,playtimeLedger]);
 const visible=displayGames.filter(g=>g.name.toLowerCase().includes(query.toLowerCase())&&(filter==='all'||filter==='mythic'&&completion(g).mythic||filter==='full'&&completion(g).full||filter==='playing'&&!completion(g).full)).sort((a,b)=>{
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
 });
 function changeLibraryFilter(next:GameLibraryFilter){
  setFilter(next);
  setSort(current=>normalizeGameLibrarySort(next,current));
 }
 function sync(){setModal('sync');}
 const onSyncUpdated=useCallback((next:RecordData[])=>{setRecords(next);setCloudFreshness('latest');},[]);
 const onSyncPhase=useCallback((phase:'idle'|'queued'|'running'|'deploying'|'ready'|'error')=>{
  setManualPhase(phase);
  if(phase==='queued'||phase==='running'||phase==='deploying')setCloudFreshness('checking');
  else if(phase==='error')setCloudFreshness('unknown');
  else if(phase==='ready')setCloudFreshness('latest');
 },[]);
 function loadAchievements(g:Game){openGame(g.id);}
 const nav=[['overview','概览',LayoutDashboard],['library','游戏库',Library],['achievements','成就',CalendarDays],['manage','管理',Settings]] as const;
 const recent=[...displayGames].filter(g=>g.lastPlayed).sort((a,b)=>Date.parse(b.lastPlayed!)-Date.parse(a.lastPlayed!)||a.name.localeCompare(b.name)).slice(0,10);
 return <div className="shell"><PullToRefresh onUpdated={setRecords}/><aside className="sidebar"><a className="brand" href={import.meta.env.BASE_URL}><span className="brand-icon"><Gamepad2 size={24}/></span><span>XBOX Playlog</span></a><nav>{nav.map(([id,label,Icon])=><button key={id} onClick={()=>setTab(id)} className={tab===id?'active':''}><Icon size={19}/>{label}{tab===id&&<span className="nav-dot"/>}</button>)}</nav></aside><main><header><span className="breadcrumb">我的空间 <ChevronRight size={14}/> {tab==='achievements'?'成就热力图':tab==='dusty'?'吃灰游戏':nav.find(n=>n[0]===tab)?.[1]}</span><div className="account"><button className="account-lock secondary" onClick={onLock} disabled={locking}>锁定档案</button><span className={'dot '+(current?'green':'')}/><span className="gamertag">{current?.profile.gamertag||'Xbox 尚未连接'}</span><span className="avatar">{current?.profile.avatar&&<img src={current.profile.avatar} alt="玩家头像" onError={e=>{e.currentTarget.style.display='none';}}/>}<Gamepad2 size={18} aria-hidden="true"/></span></div></header><div className="content">{tab!=='achievements'&&tab!=='dusty'&&<div className="title-row"><div>{tab==='library'?<div className="library-heading-actions">
 <h1>我的游戏库</h1>
 <button type="button" className="mythic-wall-entry" onClick={openMythicShowcase}
  disabled={!mythicPosters.length} aria-label="打开Mythic纪念墙">
  <Medal size={17}/><span>Mythic纪念墙</span>
 </button>
 </div>:tab==='overview'?<div className="overview-heading-actions"><h1>我的游戏档案</h1><button className="theme-toggle" type="button" aria-label={theme==='dark'?'切换至浅色模式':'切换至深色模式'} title={theme==='dark'?'切换至浅色模式':'切换至深色模式'} onClick={toggleTheme}>{theme==='dark'?<Sun size={19} aria-hidden="true"/>:<Moon size={19} aria-hidden="true"/>}</button></div>:<h1>管理中心</h1>}</div><button className="primary overview-refresh" aria-label={['queued','running','deploying'].includes(manualPhase)?'同步进行中，点击查看同步任务':cloudFreshness==='checking'?'正在检查云端最新记录，点击可手动同步':cloudFreshness==='latest'?'云端记录已是最新，点击可手动同步':cloudFreshness==='stale'?'发现云端有更新，点击可手动同步':'暂时无法确认云端记录状态，点击可手动同步'} title={cloudFreshness==='latest'?'云端记录已是最新':cloudFreshness==='stale'?'发现云端有更新':cloudFreshness==='checking'?'正在检查云端记录':'立即同步'} disabled={loading} onClick={sync}>{['queued','running','deploying'].includes(manualPhase)||cloudFreshness==='checking'?<RefreshCw size={18} aria-hidden="true" className="spin"/>:cloudFreshness==='latest'?<Check size={20} aria-hidden="true"/>:<CircleHelp size={20} aria-hidden="true"/>}<span className="refresh-label">{['queued','running','deploying'].includes(manualPhase)?'同步中…':'立即同步'}</span></button></div>}
 {error&&<div className="alert error" role="alert">{error}{error.includes('登录')&&<a href={import.meta.env.BASE_URL} target="_top">前往登录</a>}<button aria-label="关闭错误" onClick={()=>setError('')}><X size={16}/></button></div>}{notice&&<div className="alert success" role="status">{notice}<button aria-label="关闭提示" onClick={()=>setNotice('')}><X size={16}/></button></div>}
 {tab==='overview'&&<>
 <section className="panel games-panel" data-overview-section="recent"><div className="section-title"><h2>最近游玩 <span className="count">{recent.length}</span></h2><button className="text-button" onClick={openLibrary}>全部游戏 <ArrowUpRight size={16}/></button></div><RecentGamesRail games={recent} onGame={openGame}/></section>
 <AchievementPreview games={games} records={records} playtimeLedger={playtimeLedger} onOpen={()=>setTab('achievements')} onOpenDay={openAchievementDay} onOpenGame={openAchievementGame}/>
 <AchievementShowcases games={games} onOpenRare={openAchievementShowcase} onOpenGap={openAchievementGapShowcase}/>
 <DustyPreview items={dusty} onOpen={()=>setTab('dusty')} onGame={openGame}/>
 {!current&&!loading&&<section className="welcome"><div className="welcome-copy"><span className="pill"><span className="dot green"/>为你自己而建</span><h2>下一场冒险之前，<br/>先收藏走过的世界。</h2><p>读取 微软 Xbox 记录，汇集游戏、累计时长和成就。<br/>从今天开始，拥有一份持续生长的游戏档案。</p><button className="primary" onClick={()=>setModal('sync')}>开始连接 <ArrowRight size={17}/></button><small>数据来自微软 Xbox 官方接口</small></div><div className="hero-art" aria-hidden="true"><div className="orbit one"/><div className="orbit two"/><div className="orbit three"/><div className="controller"><Gamepad2 size={130} strokeWidth={1.1}/></div><div className="art-tag t1"><Trophy size={19}/>成就收藏</div><div className="art-tag t2"><Clock3 size={18}/>游戏时光</div><div className="spark s1"/><div className="spark s2"/></div></section>}
<section className="stats" data-overview-section="stats"><Stat label="累计游玩" value={known.length?(totalMinutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1}):'—'} unit="小时" icon={<Clock3 size={19}/>}/><Stat label="玩过的游戏" value={current?String(games.length):'—'} unit="款" icon={<Gamepad2 size={19}/>}/><Stat label="已解锁成就" value={current?totalEarned.toLocaleString():'—'} unit="个" icon={<Trophy size={19}/>}/><Stat label="Mythic" value={current?String(completed):'—'} unit="款" icon={<Trophy size={19}/>}/></section>

</>}
 {tab==='dusty'&&<DustyDetails items={dusty} onBack={back} onGame={openGame}/>}
 {tab==='achievements'&&<AchievementJourney games={games} records={records} playtimeLedger={playtimeLedger} dayId={dayId} showcase={showcase} gapShowcase={gapShowcase} onBack={dayId?back:()=>setTab('overview')} onOpenDay={openAchievementDay} onChangeDay={changeAchievementDay} onOpenGame={openAchievementGame}/>} 
 {tab==='library'&&<section className="panel games-panel library-games-panel" data-title-foil={mythicTitleFoil(mythicRotationDay)}><div className="toolbar"><div className="filters"><div className="filter-pills" role="group" aria-label="筛选游戏">{([['all','全部'],['playing','未完成'],['mythic','Mythic'],['full','Full']] as const).map(([id,label])=><button key={id} aria-pressed={filter===id} className={filter===id?'active':''} onClick={()=>changeLibraryFilter(id)}>{label}</button>)}</div><div className="library-toolbar-actions"><GameLibrarySortControl sort={sort} filter={filter} onChange={setSort}/><GameLibrarySearchControl query={query} onChange={setQuery}/><span className="library-game-count" role="status" aria-live="polite">游戏数：{visible.length}</span></div></div></div>{renderGames(visible)}</section>}
 {tab==='manage'&&<div className="manage-page" data-page="manage">
  <section className="manage-section">
    <button type="button" className="panel visibility-panel manage-action-panel" aria-label="管理展示" disabled={!current||loading} onClick={openDisplayManager}>
     <SlidersHorizontal className="manage-action-icon" size={28} aria-hidden="true"/>
     <span className="manage-action-label"><span>管理展示</span><ChevronRight size={18} aria-hidden="true"/></span>
    </button>
   </section>
   <section className="manage-section">
    <button type="button" className="panel artwork-panel manage-action-panel" aria-label="刷新游戏封面" disabled={!current||loading} onClick={()=>setModal('artwork')}>
     <ImageIcon className="manage-action-icon" size={28} aria-hidden="true"/>
     <span className="manage-action-label"><span>刷新封面</span><RefreshCw size={18} aria-hidden="true"/></span>
    </button>
   </section>
   <section className="manage-section" id="sync-history" aria-labelledby="manage-history-title">
   <div className="manage-section-heading"><div><span className="eyebrow">SYNC HISTORY</span><h2 id="manage-history-title">同步历史</h2></div></div>
   <section className="panel"><div className="section-title"><h2>同步快照</h2><span>共 {records.length} 次</span><button type="button" className="text-button" disabled={cloudChecking} onClick={()=>void refreshLatest(true,0,true)}>{cloudChecking?'检查中…':'检查云端更新'}</button></div>{records.length?records.map((r,i)=>{const d=compareRecords(r,records[i+1]);return <div className="history-row" key={r.id}><span className="history-icon"><History size={18}/></span><div><b>{new Date(r.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</b><span className="history-sync-mechanism">{syncMechanismLabel(r.syncMechanism)}{r.syncReusedFromAt?' · 复用先前手动同步数据（未重新扫描）':''}</span><small>{r.source} · {r.games.length} 个游戏{r.warnings.length?` · ${r.warnings.join('；')}`:''}</small></div><div className="history-delta"><b>{d.minutes===null?'基线记录':'+'+fmt(d.minutes)}</b><small>{d.achievements===null?'从此刻开始':'+'+d.achievements+' 个成就'}{d.corrections>0?' · 存在时长修正':''}</small></div></div>}):<Empty title="第一份记录，等你开始" text="微软 首次同步会建立统计基线。"/>}</section>
  </section>
 </div>}
 <footer><span><span className="dot green"/>XBOX Playlog</span><span>{current?'最后记录 '+dt(current.at):'连接账号后开始记录'} · 时间显示为北京时间</span></footer></div></main>
 {modal&&<ManualSyncDialog onClose={()=>setModal(null)} mode={modal} lastArtworkRefresh={current?.artworkRefresh} lastAt={current?.at||null} onUpdated={onSyncUpdated} onPhase={onSyncPhase}/>}
 {manageDisplay&&<Modal title="游戏库显示管理" onClose={()=>{if(!savingDisplay)setManageDisplay(false);}} className="display-manager">
   <h2>管理游戏展示</h2>
   <label className="search"><Search size={17}/><input aria-label="搜索展示管理中的游戏" placeholder="搜索游戏名称…" value={displayQuery} onChange={e=>setDisplayQuery(e.target.value)}/></label>
   <div className="display-manager-actions"><label><input type="checkbox" checked={onlyHidden} onChange={e=>setOnlyHidden(e.target.checked)}/>仅看已隐藏</label><button className="text-button" disabled={savingDisplay} onClick={()=>setDraftHidden(ids=>ids.filter(id=>!officialAvailableIds.has(id)))}>全部展示</button></div>
   <p className="display-manager-count" role="status">展示 {officialAvailableGames.filter(g=>!draftHidden.includes(g.id)).length} · 隐藏 {officialAvailableGames.filter(g=>draftHidden.includes(g.id)).length}</p>
   <div className="display-manager-list">{managementGames.length?managementGames.map(g=><label key={g.id} className={'display-game-choice'+(draftHidden.includes(g.id)?' is-hidden':'')}><input type="checkbox" aria-label={'显示 '+g.name} checked={!draftHidden.includes(g.id)} disabled={savingDisplay} onChange={e=>setDraftHidden(ids=>e.target.checked?ids.filter(id=>id!==g.id):[...ids,g.id])}/><span className="display-game-cover"><GameCover game={g}/></span><span className="display-game-name">{g.name}</span>{draftHidden.includes(g.id)&&<EyeOff size={16} aria-label="已隐藏"/>}</label>):<p className="small-empty">{onlyHidden?'没有符合条件的已隐藏游戏':'没有匹配的游戏'}</p>}</div>
   {displayError&&<p className="inline-error" role="alert">{displayError}</p>}
   <div className="display-manager-footer"><button className="secondary" disabled={savingDisplay} onClick={()=>setManageDisplay(false)}>取消</button><button className="primary" disabled={savingDisplay} onClick={saveDisplay}>{savingDisplay?'保存中…':'保存展示设置'}</button></div>
 </Modal>}
 {mythicShowcase&&tab==='library'&&current&&<MythicShowcase posters={mythicPosters} profile={current.profile}
   onClose={back} onOpen={openMythicPoster}/>}
 {selected&&!mythicPosterId&&!mythicShowcase&&!fontDemoOpen&&!goldDemoOpen&&!momentDemoOpen&&!particleLabOpen&&<GameDetail game={selected} onClose={back}
   titleFoil={mythicTitleFoil(mythicRotationDay)}
   onOpenMythic={mythicPosters.some(p=>p.game.id===selected.id)?
    ()=>openMythicPoster(selected.id):undefined}/>}
  {mythicPosterId&&current&&mythicPosters.length>0&&
   <MythicPosterWall posters={mythicPosters} profile={current.profile}
    initialGameId={mythicPosterId} allowNavigation={mythicShowcase}
    onClose={back}/>} 
 {fontDemoOpen&&current&&mythicPosters.length>0&&
  <MythicFontDemo posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-font-demo');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setFontDemoOpen(false);
  }}/>} 
 {goldDemoOpen&&current&&mythicPosters.length>0&&
  <MythicGoldDemo posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-gold-demo');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setGoldDemoOpen(false);
  }}/>} 
 {particleLabOpen&&!loading&&current&&<Suspense fallback={null}><ParticleLab posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-particle-lab');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setParticleLabOpen(false);
  }}/></Suspense>}
 {momentDemoOpen&&current&&mythicPosters.length>0&&
  <MythicMomentDemo posters={mythicPosters} profile={current.profile} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('mythic-moment-demo');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setMomentDemoOpen(false);
  }}/>} 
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
 function renderGames(list:Game[]){return list.length?<div className="game-cards">{list.map((g,index)=><GameCard key={g.id} game={g} priority={index<2} playtimeLedger={playtimeLedger} onOpen={()=>loadAchievements(g)}/>)}</div>:<Empty title={loading?'正在读取记录…':hiddenCount===games.length&&games.length?'所有游戏已隐藏':query||filter!=='all'?'没有匹配的游戏':'游戏故事，从连接开始'} text={hiddenCount===games.length&&games.length?'前往「管理」页面，恢复想展示的游戏。':query||filter!=='all'?'试试其他名称或筛选条件。':'微软 首次同步成功后，你的游戏会出现在这里。'}/>;}

}
function Stat({label,value,unit,icon}:{label:string;value:string;unit:string;icon:React.ReactNode}){return <div className="stat"><div className="stat-label">{label}<span>{icon}</span></div><div className="stat-value">{value}<small>{unit}</small></div></div>}
function Empty({title,text,action}:{title:string;text:string;action?:React.ReactNode}){return <div className="empty"><div className="empty-icon"><Gamepad2 size={32}/></div><h3>{title}</h3><p>{text}</p>{action}</div>}
