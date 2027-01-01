import {syncAlerts} from './platform-health';
import {createPortal} from 'react-dom';
import {addMissingPublicReviews} from './score-reference';
import {NAV_DIAGNOSTICS_KEY} from './nav-diagnostics';
import {sortNintendoByPlaytime} from './nintendo-game-detail';
'use client';
import {Suspense,lazy,memo,useEffect,useMemo,useRef,useState} from 'react';
import {Gamepad2,LayoutDashboard,Library,Settings,CalendarDays,Search,Clock3,Trophy,X,ArrowRight,ChevronRight,SlidersHorizontal,EyeOff,Sun,Moon,Type,Check} from 'lucide-react';
import {officialGameVisible,type Game,type RecordData} from './data';
import {GameCard,GameCover,GameDetail,Modal} from './components/game';
import {coverArtwork,preloadDetailArtwork} from './cover-artwork';
import {NintendoGameCard,NintendoGameDetail} from './components/nintendo-game';
import {PlatformFilters,LibraryCollectionEntry,LibraryProgressFilter} from './components/platform-filter';
import {PlatformOverview} from './components/platform-overview';
import {CartridgeManager} from './components/nintendo-cartridge';
import {loadCartridgeCatalog} from './cartridge-catalog';
import {scheduleInspectionWarmup} from './cartridge/preload.js';
import {useCartridgePreferences} from './use-cartridge-preferences';
import {useSteamCoverPreferences} from './use-steam-cover-preferences';
import {useArchiveRefresh} from './use-archive-refresh';
import {useMobileNavigationVisibility} from './use-mobile-navigation-visibility';
import {NintendoMark,XboxOutlineMark,PlayStationMark,SteamMark} from './components/platform-mark';
import {XboxLogoMark} from './components/xbox-brand-mark';
import {isPlayStationGame,type PlayStationLibrary} from './playstation';
import {combinedPlaytimeLedger,isNintendoGame,matchesPlatform,withNintendoArtworkChoice,type NintendoLibrary,type PlatformFilter} from './nintendo';
import {MythicPosterWall} from './components/mythic-wall';
import {MythicShowcase} from './components/mythic-showcase';
import {mythicPosterWall} from './mythic-posters';
import {mythicTitleFoil,useMythicRotationDay,warmMythicFonts,warmMythicPoster} from './mythic-assets';
import {RecentGamesRail,totalGameHours} from './components/recent-games';
import {OverviewHeading} from './components/overview-link';
import {DustyPreview,DustyDetails} from './components/dusty-games';
import {rankDustyGames} from './dusty-games';
import {AchievementPreview,AchievementJourney,AchievementShowcases} from './components/achievement-heatmap';
import {createLibraryMetrics,selectLibraryGames} from './library-view';
import {loadScorePreview,syncDisplay,api,playtimeLedgerForBackup,pcMetascoresForDisplay,startupSnapshot} from './vault';
import {loadFrameLab,loadSteamPreview} from './vault';
import {composedCovers,type CompositionIndex,toSteamGame,type SteamLibrary} from './steam.ts';
import {steamSyncHistory} from './steam-history';
import {GameLibrarySortControl,GameLibrarySearchControl} from './components/achievement-sort-control';
import {normalizeGameLibrarySort,type GameLibraryFilter,type GameLibrarySort} from './game-library-sort';
import {usePageNavigation} from './navigation';
import {PullToRefresh} from './pull-to-refresh';
import {DeferredPanel} from './components/deferred-panel';
import {type ThemePreference,type PlaylogTheme} from './theme';
import {MYTHIC_FONTS,readMythicFont,applyMythicFont,saveMythicFont,loadMythicTitleFont,type MythicFont} from './mythic-font';
const dt=(s:string|null)=>s?new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'尚未同步';
// Keep all heavily used browsing components eager. Only management and
// explicitly opened design labs are split from the initial application.
const milestoneLab=typeof window!=="undefined"&&new URLSearchParams(window.location.search).get('milestone-lab')==='1';
const MilestoneLab=lazy(()=>import('./components/milestone-lab'));
const loadManagement=()=>import('./components/management-panels');
const NintendoManage=lazy(()=>loadManagement().then(m=>({default:m.NintendoManage})));
const PlayStationManage=lazy(()=>loadManagement().then(m=>({default:m.PlayStationManage})));
const SteamManage=lazy(()=>loadManagement().then(m=>({default:m.SteamManage})));
const FrameLab=lazy(()=>import("./components/frame-lab"));
const CoverLab=lazy(()=>import("./components/cover-lab"));
const loadSteamCovers=()=>import('./components/steam-cover-manager');
const SteamCoverManager=lazy(()=>loadSteamCovers().then(m=>({default:m.SteamCoverManager})));
const XboxManage=lazy(()=>loadManagement().then(m=>({default:m.XboxManage})));
const SyncHistory=lazy(()=>loadManagement().then(m=>({default:m.SyncHistory})));
const ManualSyncDialog=lazy(()=>loadManagement().then(m=>({default:m.ManualSyncDialog})));
const MythicFontDemo=lazy(()=>import('./components/mythic-font-demo').then(m=>({default:m.MythicFontDemo})));
const MythicGoldDemo=lazy(()=>import('./components/mythic-gold-demo').then(m=>({default:m.MythicGoldDemo})));
const MythicMomentDemo=lazy(()=>import('./components/mythic-moment-demo').then(m=>({default:m.MythicMomentDemo})));
const ParticleLab=lazy(()=>import('./components/mythic-particle-lab'));
const StardewWallLab=lazy(()=>import('./components/stardew-wall-lab'));
 const CropLab=lazy(()=>new URLSearchParams(window.location.search).get('crop-lab')==='4'?import('./components/crop-v4'):import('./components/crop-lab'));
 const WallSizeLab=lazy(()=>import('./components/wall-size-lab'));
const MemoGameCard=memo(GameCard);
const MemoNintendoGameCard=memo(NintendoGameCard);
export default function Dashboard({refreshFromCache=false,theme,chooseTheme}:{refreshFromCache?:boolean;theme:PlaylogTheme;chooseTheme:(next:ThemePreference)=>void}){
 const [initial]=useState(startupSnapshot);
 const [scoreShortcut]=useState(()=>new URLSearchParams(window.location.search).get('score-lab')==='1');
 const [scoreLoadFailed,setScoreLoadFailed]=useState(false);
 const [snapshotScores,setScores]=useState<Map<string,number>>();
 const [records,setRecords]=useState<RecordData[]>(initial.records),[modal,setModal]=useState<'sync'|'artwork'|null>(null),[error,setError]=useState(initial.preferenceError),[notice,setNotice]=useState(''),[loading]=useState(false),[query,setQuery]=useState(''),[sort,setSort]=useState<GameLibrarySort|'metacritic'>(scoreShortcut?'metacritic':'recent'),[filter,setFilter]=useState<GameLibraryFilter>('all');
 const [playstation,setPlayStation]=useState<PlayStationLibrary|null>(initial.playstation);
 const [nintendo,setNintendo]=useState<NintendoLibrary|null>(initial.nintendo),[platform,setPlatform]=useState<PlatformFilter>('all');
 const [nintendoActions,setnintendoActions]=useState<HTMLDivElement|null>(null);
 const [steamActions,setsteamActions]=useState<HTMLDivElement|null>(null);
 const [steamCoverManagerOpen,setSteamCoverManagerOpen]=useState(false);
 const [rawSteam,setSteam]=useState<SteamLibrary|null>(initial.steam);
 const [compositions,setCompositions]=useState<CompositionIndex|null>(null);
 useEffect(()=>{
  if(!rawSteam||rawSteam.archive.compositions||compositions)return;
  let active=true;
  Promise.allSettled([loadSteamPreview(),loadFrameLab()]).then(([original,updated])=>{
   if(!active)return;
   const rows:CompositionIndex=original.status==='fulfilled'?original.value.rows:{};
   if(updated.status==='fulfilled'){
    const changes:CompositionIndex=updated.value.rows;
    for(const [id,items] of Object.entries(changes)){
     rows[id]=[...items,...(rows[id]||[]).filter(old=>!items.some(item=>item.before===old.hash||item.lang===old.lang&&item.pos===old.pos))];
    }
   }
   if(original.status==='fulfilled'||updated.status==='fulfilled')setCompositions(rows);
  }).catch(()=>{});
  return ()=>{active=false};
 },[rawSteam,compositions,steamCoverManagerOpen]);
 const steam=useMemo(()=>rawSteam?{...rawSteam,archive:{...rawSteam.archive,games:rawSteam.archive.games.map(row=>({...row,composed:[
   ...composedCovers((rawSteam.archive.compositions??compositions)?.[row.appid]),
   ...(row.nativeArtwork?.center?[{...row.nativeArtwork.center,source:'composed',gridId:2100000008,tier:'居中'}]:[])
  ]}))}}:rawSteam,[rawSteam,compositions]);
 const [framing,setFraming]=useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("cover-lab")==="2");
 const [study,setStudy]=useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("cover-lab")==="1");
 
 const [manualPhase,setManualPhase]=useState<'idle'|'queued'|'running'|'deploying'|'ready'|'error'>('idle');

 const [mythicFont,setMythicFont]=useState(readMythicFont);
 const [fontSettingsOpen,setFontSettingsOpen]=useState(false),[fontPending,setFontPending]=useState<MythicFont|null>(null),[fontError,setFontError]=useState('');
 useEffect(()=>{applyMythicFont(mythicFont);},[mythicFont]);
 function openFontSettings(){
  setFontError('');setFontSettingsOpen(true);
  void Promise.allSettled((Object.keys(MYTHIC_FONTS) as MythicFont[]).map(loadMythicTitleFont));
 }
 async function changeMythicFont(id:MythicFont){
  if(id===mythicFont)return;
  setFontPending(id);setFontError('');
  try{await loadMythicTitleFont(id);saveMythicFont(id);setMythicFont(id);}
  catch{setFontError('字体加载失败，请重试。');}
  finally{setFontPending(null);}
 }
 const mythicRotationDay=useMythicRotationDay();


 // Private preview URL: uses only the current unlocked Xbox data, never mock cards.
 const [fontDemoOpen,setFontDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-font-demo')==='1');
 const [goldDemoOpen,setGoldDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-gold-demo')==='1');
 const [stardewLabOpen,setStardewLabOpen]=useState(()=>new URLSearchParams(window.location.search).get('stardew-wall-lab')==='1');
 const [cropOpen,setCropOpen]=useState(()=>['1','4'].includes(new URLSearchParams(window.location.search).get('crop-lab')||''));
 function closeCrop(){
  const url=new URL(window.location.href);
  url.searchParams.delete('crop-lab');
  window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  setCropOpen(false);
 }
 const [wallSizeLabOpen,setWallSizeLabOpen]=useState(()=>new URLSearchParams(window.location.search).get('wall-size-lab')==='1');
 const [detailPageLab]=useState(()=>new URLSearchParams(window.location.search).get('detail-page-lab')==='1');
 const [particleLabOpen,setParticleLabOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-particle-lab')==='1');
 const [momentDemoOpen,setMomentDemoOpen]=useState(()=>new URLSearchParams(window.location.search).get('mythic-moment-demo')==='1');
  const [hiddenIds,setHiddenIds]=useState<string[]>(initial.hiddenIds),[manageDisplay,setManageDisplay]=useState(false),[draftHidden,setDraftHidden]=useState<string[]>([]),[displayQuery,setDisplayQuery]=useState(''),[displayPlatform,setDisplayPlatform]=useState<PlatformFilter>('all'),[onlyHidden,setOnlyHidden]=useState(false),[savingDisplay,setSavingDisplay]=useState(false),[displayError,setDisplayError]=useState('');
 const {tab,navigate:setTab,back,openLibrary,openAchievementHistory,openDusty,gameId,dayId,showcase,gapShowcase,mythicShowcase,mythicPosterId,openGame,changeGame,openAchievementDay,openAchievementShowcase,openAchievementGapShowcase,openAchievementGame,openMythicShowcase,openMythicPoster,changeAchievementDay}=usePageNavigation();
 const {mobileNavVisible,keepVisibleAfterTap,mobileNavRef,navGeneration}=useMobileNavigationVisibility(tab,gameId,dayId,showcase,gapShowcase);
 const current=records[0],games=current?.games||[];
 const steamCoverSync=useSteamCoverPreferences(current?.profile.xuid,steam?.archive.games.map(game=>game.appid),initial.steamPreferences);
 const steamCoverChoices=steamCoverSync.choices;
 const initialScope=useRef(current?.profile.xuid);
 useEffect(()=>{if(initialScope.current===current?.profile.xuid)return;initialScope.current=current?.profile.xuid;setNintendo(null);setPlayStation(null);setSteam(null);setSteamCoverManagerOpen(false);},[current?.profile.xuid]);
 const [navDiagnostics,setNavDiagnostics]=useState(true);
 const [navDiagnosticsReady,setNavDiagnosticsReady]=useState(false);
 useEffect(()=>{try{setNavDiagnostics(localStorage.getItem(NAV_DIAGNOSTICS_KEY)!=='0');}catch{}setNavDiagnosticsReady(true);},[]);
 useEffect(()=>{
  if(!current||!navDiagnosticsReady||!navDiagnostics||!window.matchMedia('(max-width:700px)').matches)return;
  let stop:(()=>void)|undefined,cancelled=false;
  const timer=window.setTimeout(()=>{void import('./nav-diagnostics-runtime').then(m=>{if(!cancelled)stop=m.startNavDiagnostics();}).catch(()=>{});},5000);
  return()=>{cancelled=true;window.clearTimeout(timer);stop?.();};
 },[Boolean(current),navDiagnosticsReady,navDiagnostics]);
 function toggleNavDiagnostics(){const next=!navDiagnostics;setNavDiagnostics(next);try{localStorage.setItem(NAV_DIAGNOSTICS_KEY,next?'1':'0');}catch{}if(!next)void import('./nav-diagnostics-runtime').then(m=>m.clearNavDiagnostics()).catch(()=>{});}
 const cartridge=useCartridgePreferences(current?.profile.xuid,nintendo?.games);
 const steamGames=useMemo(()=>{
  if(!steam)return [];
  return steam.archive.games.map(row=>toSteamGame(row,steam.images,'all',steamCoverChoices,import.meta.env.BASE_URL));
 },[steam,steamCoverChoices]);
 const allGames=useMemo(()=>[...games,...(nintendo?.games||[]).map(g=>withNintendoArtworkChoice(g,cartridge.preferences[g.id])),...(playstation?.games||[]),...steamGames],[current,nintendo,playstation,cartridge.preferences,steamGames]);
 const achievementGames=allGames;const playtimeLedger=playtimeLedgerForBackup();const combinedLedger=useMemo(()=>combinedPlaytimeLedger(playtimeLedger,nintendo?.games||[],steam?.archive.dailyState?.days),[playtimeLedger,nintendo,steam]);const nintendoMax=Math.max(0,...(nintendo?.games||[]).map(g=>g.minutes||0));const pcScores=pcMetascoresForDisplay();const dusty=useMemo(()=>rankDustyGames(games,pcScores,Date.now(),current?.source||''),[current,pcScores]);const dustyIds=new Set(dusty.map(item=>item.game.id));const selected=allGames.find(g=>g.id===gameId&&(tab==='achievements'||dustyIds.has(g.id)||((isNintendoGame(g)||isPlayStationGame(g)||officialGameVisible(g,current?.source||''))&&!hiddenIds.includes(g.id))));
 const [displayBase,setDisplayBase]=useState<string[]>([]);
 const displayScope=current?.profile.xuid;
 useEffect(()=>{
  if(!displayScope)return;
  let active=true,busy=false;
  const refresh=async()=>{
   if(busy||document.hidden)return;
   busy=true;
   try{
    const value=await syncDisplay();
    if(active&&value)setHiddenIds(prev=>JSON.stringify(prev)===JSON.stringify(value.hiddenGameIds)?prev:value.hiddenGameIds);
   }catch{ /* Keep the encrypted device cache until the next refresh. */ }
   finally{busy=false;}
  };
  void refresh();
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
  const timer=setInterval(refresh,90000);
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh);};
 },[displayScope]);
 const {cloudChecking,platformChecking,healthFeed,healthNow,checkRefreshRecords,checkAllCloud,refreshNintendoAfterManual,steamState,retrySteam}=useArchiveRefresh({refreshFromCache,tab,accountId:current?.profile.xuid,setRecords,setNintendo,setPlayStation,setSteam,setError});
 const hiddenSet=useMemo(()=>new Set(hiddenIds),[hiddenIds]);
 const officialAvailableGames=useMemo(()=>allGames.filter(g=>isNintendoGame(g)||isPlayStationGame(g)||officialGameVisible(g,current?.source||'')),[allGames,current?.source]);
 const officialAvailableIds=useMemo(()=>new Set(officialAvailableGames.map(g=>g.id)),[officialAvailableGames]);
 const displayGames=useMemo(()=>officialAvailableGames.filter(g=>!hiddenSet.has(g.id)),[officialAvailableGames,hiddenSet]);
 const hiddenCount=officialAvailableGames.length-displayGames.length;
 const [manageCartridges,setManageCartridges]=useState(false);
 const hasNintendoGames=Boolean(nintendo?.games.length);
 useEffect(()=>{
  if(!hasNintendoGames)return;
  const timer=window.setTimeout(()=>{void loadCartridgeCatalog(import.meta.env.BASE_URL);},250);
  const cancelWarmup=scheduleInspectionWarmup(import.meta.env.BASE_URL+'cartridge-models/');
  return()=>{window.clearTimeout(timer);cancelWarmup();};
 },[hasNintendoGames]);
 const shelfGames=useMemo(()=>sortNintendoByPlaytime((nintendo?.games||[]).filter(g=>!hiddenIds.includes(g.id)||g.id===gameId&&tab==='achievements')),[nintendo,hiddenIds,tab,gameId]);
 const mythicPosters=useMemo(()=>mythicPosterWall([...(current?.games||[]),...(playstation?.games||[]),...steamGames].filter(g=>
  (isPlayStationGame(g)||officialGameVisible(g,current?.source||''))&&!hiddenIds.includes(g.id))),[current,hiddenIds,playstation,steamGames]);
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
 function openDisplayManager(){setDisplayError('');setDisplayBase(hiddenIds);setDraftHidden([...hiddenIds]);setDisplayQuery('');setDisplayPlatform('all');setOnlyHidden(false);setManageDisplay(true);}
 async function saveDisplay(){setSavingDisplay(true);setDisplayError('');try{const saved=await api('/api/display-preferences',{hiddenGameIds:draftHidden,previous:displayBase});setHiddenIds(saved.hiddenGameIds);setManageDisplay(false);setNotice('游戏库显示设置已保存。');}catch(e){setDisplayError('显示设置保存失败：'+(e as Error).message);}finally{setSavingDisplay(false);}}

 const libraryMetrics=useMemo(()=>createLibraryMetrics(playtimeLedger),[current,playstation,playtimeLedger]);
 const needsScores=tab==='library'||!!gameId;
 useEffect(()=>{
  if(!current||!needsScores)return;
  let live=true;
  const refresh=()=>{loadScorePreview().then(data=>{if(live){setScores(data);setScoreLoadFailed(false);}}).catch(()=>{if(live)setScoreLoadFailed(true);});};
  refresh();const timer=window.setInterval(refresh,15*60_000);
  return ()=>{live=false;clearInterval(timer);};
 },[current?.profile.xuid,needsScores]);
 const scores=useMemo(()=>{
  if(!snapshotScores&&!steam)return undefined;
  const merged=snapshotScores?new Map(addMissingPublicReviews(snapshotScores,officialAvailableGames.filter(g=>!isNintendoGame(g)&&!isPlayStationGame(g)&&g.platform!=='steam'))):new Map<string,number>();
  for(const row of steam?.archive.games||[])if(typeof row.score==='number'&&Number.isFinite(row.score))merged.set('steam:'+row.appid,row.score);
  return merged;
 },[snapshotScores,officialAvailableGames,steam]);
 const visible=useMemo(()=>{
  const list=selectLibraryGames(displayGames,{platform,query,filter,sort:sort==='metacritic'?'recent':sort},libraryMetrics);
  return sort==='metacritic'?[...list].sort((a,b)=>(scores?.get(b.id)??-1)-(scores?.get(a.id)??-1)):list;
 },[displayGames,platform,query,filter,sort,libraryMetrics,scores]);
 const cardScore=(id:string)=>sort==='metacritic'?scores?.get(id)??null:undefined;
 const scoreAudit=new URLSearchParams(window.location.search).get('score-audit')==='1';
 const xboxAudit=scoreAudit&&scores?officialAvailableGames.filter(g=>!isNintendoGame(g)&&!isPlayStationGame(g)&&g.platform!=='steam'):[];
 const missingXboxScores=xboxAudit.filter(g=>!scores?.has(g.id));
 function changeLibraryFilter(next:GameLibraryFilter){
  setFilter(next);
  setSort(current=>current==='metacritic'?current:normalizeGameLibrarySort(next,current,platform));
 }
 function changePlatform(next:PlatformFilter){setPlatform(next);if(next==='nintendo')setFilter('all');setSort(value=>value==='metacritic'?value:normalizeGameLibrarySort(next==='nintendo'?'all':filter,value,next));}
 function chooseSteamCover(appid:number,gridId:number|null){steamCoverSync.choose(appid,gridId);}
 function sync(){setModal('sync');}
 const nav=[['overview','概览',LayoutDashboard],['library','游戏库',Library],['achievements','成就',CalendarDays],['manage','管理',Settings]] as const;
 const recent=useMemo(()=>displayGames.filter(g=>g.lastPlayed).sort((a,b)=>Date.parse(b.lastPlayed!)-Date.parse(a.lastPlayed!)||a.name.localeCompare(b.name)).slice(0,10),[displayGames]);
 useEffect(()=>{
  if(tab==='manage'){
   void loadManagement().catch(()=>{});
   if(rawSteam)void loadSteamCovers().catch(()=>{});
  }
 },[tab,rawSteam]);
 useEffect(()=>{
  if(tab!=='overview'||document.hidden||(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData)return;
  const timer=window.setTimeout(()=>{
   if(document.hidden)return;
   const shown=new Set(recent.slice(0,4).map(g=>g.id));
   for(const game of visible.slice(0,6)){
    if(shown.has(game.id))continue;
    const src=coverArtwork(game,false,import.meta.env.BASE_URL).candidates[0];
    if(src){const img=new Image();img.fetchPriority='low';img.src=src;}
   }
  },250);
  return()=>window.clearTimeout(timer);
 },[tab,visible,recent]);
 useEffect(()=>{
  if(tab!=='overview'&&tab!=='library')return;
  const timer=window.setTimeout(()=>{
   if(document.hidden)return;
   for(const game of (tab==='library'?visible:recent).filter(g=>!isNintendoGame(g)).slice(0,3))preloadDetailArtwork(game,import.meta.env.BASE_URL);
  },500);
  return()=>window.clearTimeout(timer);
 },[tab,visible,recent]);
 return <div className="shell"><PullToRefresh checkRecords={checkRefreshRecords}/><aside className="sidebar"><a className="brand" href={import.meta.env.BASE_URL}><span className="brand-icon"><XboxLogoMark className="brand-xbox-mark"/></span><span>GameTime</span></a><nav>{nav.map(([id,label,Icon])=><button key={id} onPointerEnter={id==='manage'?()=>void loadManagement().catch(()=>{}):undefined} onFocus={id==='manage'?()=>void loadManagement().catch(()=>{}):undefined} onClick={()=>setTab(id)} className={tab===id?'active':''}><Icon size={19}/>{label}{tab===id&&<span className="nav-dot"/>}</button>)}</nav></aside><main><div className="content">
 {tab!=='dusty'&&(tab!=='achievements'||(!dayId&&!showcase&&!gapShowcase))&&<div className={'title-row app-page-heading'+(tab==='library'?' library-page-heading':'')}>
  <div className="page-heading-actions"><h1>{tab==='overview'?'我的游戏档案':tab==='library'?'全部游戏':tab==='achievements'?'成就热力图':'管理中心'}</h1>{tab==='library'&&<span className="library-game-count" role="status" aria-live="polite" aria-label={'游戏数：'+visible.length}>{visible.length}</span>}<button type="button" className="theme-toggle" aria-label={theme==='light'?'切换至深色模式':'切换至浅色模式'} title={theme==='light'?'切换至深色模式':'切换至浅色模式'} onClick={()=>chooseTheme(theme==='light'?'dark':'light')}>
    {theme==='light'?<Sun size={19} aria-hidden="true"/>:<Moon size={19} aria-hidden="true"/>}
   </button></div>
  <div className="account page-account">{tab==='library'&&platform!=='nintendo'&&<LibraryCollectionEntry onOpen={openMythicShowcase} disabled={!mythicPosters.length} hasPlayStation={!!playstation?.games.length}/>}<span className="gamertag">{current?.profile.gamertag||'Xbox 尚未连接'}</span><span className="avatar">{current?.profile.avatar&&<img src={current.profile.avatar} alt="玩家头像" onError={e=>{e.currentTarget.style.display='none';}}/>}<Gamepad2 size={18} aria-hidden="true"/></span></div>
 </div>}
 {error&&<div className="alert error" role="alert">{error}{error.includes('登录')&&<a href={import.meta.env.BASE_URL} target="_top">前往登录</a>}<button aria-label="关闭错误" onClick={()=>setError('')}><X size={16}/></button></div>}{notice&&<div className="alert success" role="status">{notice}<button aria-label="关闭提示" onClick={()=>setNotice('')}><X size={16}/></button></div>}
 {tab==='overview'&&<>
 <section className="panel games-panel" data-overview-section="recent"><OverviewHeading title="最近游玩" badge={recent.length} label="全部游戏" onOpen={openLibrary}/><RecentGamesRail games={recent} onGame={openGame} nintendoMax={nintendoMax}/></section>
 <AchievementPreview games={achievementGames} records={records} playtimeLedger={combinedLedger} onOpen={openAchievementHistory} onOpenDay={openAchievementDay} onOpenGame={openAchievementGame}/>
 {milestoneLab&&<PlatformOverview games={displayGames} ready={!!current} footer={focus=><Suspense fallback={null}><MilestoneLab key={focus||'all'} games={displayGames} focus={focus} onGame={openGame}/></Suspense>}/>}
 <AchievementShowcases games={games} onOpenRare={openAchievementShowcase} onOpenGap={openAchievementGapShowcase}/>
 <DustyPreview items={dusty} onOpen={openDusty} onGame={openGame}/>
 {!current&&!loading&&<section className="welcome"><div className="welcome-copy"><span className="pill"><span className="dot green"/>为你自己而建</span><h2>下一场冒险之前，<br/>先收藏走过的世界。</h2><p>读取 微软 Xbox 记录，汇集游戏、累计时长和成就。<br/>从今天开始，拥有一份持续生长的游戏档案。</p><button className="primary" onClick={()=>setModal('sync')}>开始连接 <ArrowRight size={17}/></button><small>数据来自微软 Xbox 官方接口</small></div><div className="hero-art" aria-hidden="true"><div className="orbit one"/><div className="orbit two"/><div className="orbit three"/><div className="controller"><Gamepad2 size={130} strokeWidth={1.1}/></div><div className="art-tag t1"><Trophy size={19}/>成就收藏</div><div className="art-tag t2"><Clock3 size={18}/>游戏时光</div><div className="spark s1"/><div className="spark s2"/></div></section>}
 {!milestoneLab&&<PlatformOverview games={allGames} ready={!!current}/>}

</>}
 {tab==='dusty'&&<DustyDetails items={dusty} onGame={openGame}/>}
 {tab==='achievements'&&<AchievementJourney games={achievementGames} records={records} playtimeLedger={combinedLedger} dayId={dayId} showcase={showcase} gapShowcase={gapShowcase} onBack={dayId?back:()=>setTab('overview')} onOpenDay={openAchievementDay} onChangeDay={changeAchievementDay} onOpenGame={openAchievementGame}/>} 
 {tab==='library'&&<section className="panel games-panel library-games-panel" data-title-foil={mythicTitleFoil(mythicRotationDay)}><div className="toolbar"><div className="filters"><PlatformFilters platform={platform} onPlatform={changePlatform} hasPlayStation={!!playstation?.games.length} hasSteam={!!steam?.archive.games.length||steamState==='error'}/><div className="library-toolbar-actions"><GameLibrarySortControl sort={sort} filter={filter} platform={platform} onChange={setSort}/>{platform!=='nintendo'&&<LibraryProgressFilter filter={filter} onChange={changeLibraryFilter}/>}<GameLibrarySearchControl query={query} onChange={setQuery}/></div></div></div>{steamState==='error'&&!steam&&<div className="steam-read-status" role="status"><span>Steam 档案暂未读取成功，其他平台不受影响。</span><button type="button" className="text-button" onClick={()=>void retrySteam()}>重试</button></div>}{platform==='steam'&&!steam&&steamState==='loading'&&<p className="steam-read-status" role="status">正在读取 Steam 档案…</p>}{scoreAudit&&scoreLoadFailed&&<p>评分档案加载失败，请重新打开页面。</p>}{scoreAudit&&scores&&<details open className="score-audit-panel"><summary>Xbox 评分核验：{xboxAudit.length-missingXboxScores.length}/{xboxAudit.length} · 未匹配 {missingXboxScores.length} 款</summary><p>仅显示本机已解锁档案中的未匹配游戏，不代表 Metacritic 没有评分。</p><textarea aria-label="Xbox 未匹配评分游戏名单" readOnly rows={Math.min(18,Math.max(3,missingXboxScores.length))} value={missingXboxScores.map(g=>g.name).sort((a,b)=>a.localeCompare(b)).join('\n')} style={{display:'block',width:'100%',resize:'vertical',marginBlock:'12px',font:'inherit',color:'inherit',background:'transparent'}}/></details>}{renderGames(visible)}</section>}
 {tab==='manage'&&<DeferredPanel><div className="manage-page" data-page="manage">
  <div className="sync-alerts" role="status">{syncAlerts(healthFeed,healthNow).map(item=>
   <a key={item.id} href={'https://github.com/sonder98/xbox-playlog-pages/actions/runs/'+item.id} target="_blank" rel="noopener noreferrer">{item.label}<ChevronRight size={15}/></a>
  )}</div>
  <div className="platform-management-list">
  <section className="manage-section" aria-label="Xbox 同步设置">
   <XboxManage record={current} loading={loading} phase={manualPhase} onSync={sync} onArtwork={()=>setModal('artwork')} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()}/>
  </section>
  <section className="manage-section" aria-label="Nintendo Switch 同步设置">
   <NintendoManage actionTarget={nintendoActions} closeManager={()=>setManageCartridges(false)} library={nintendo} onRefresh={refreshNintendoAfterManual} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()} onManageCartridges={()=>setManageCartridges(true)}/>
  </section>
  <section className="manage-section" aria-label="PlayStation 同步设置">
   <PlayStationManage library={playstation} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()}/>
  </section>
  <section className="manage-section" aria-label="Steam 同步设置">
   <SteamManage actionTarget={steamActions} closeManager={()=>setSteamCoverManagerOpen(false)} library={steam} healthFeed={healthFeed} healthNow={healthNow} onCheckHealth={()=>void checkAllCloud()} onManageCovers={()=>setSteamCoverManagerOpen(true)} onRetry={()=>void retrySteam()}/>
  </section>
  </div>
  <section className="manage-section display-management-section" aria-label="跨平台展示设置">
   <button type="button" className="panel visibility-panel display-management-entry" aria-label="管理展示" disabled={loading||!officialAvailableGames.length} onClick={openDisplayManager}>
    <span className="display-management-icon"><SlidersHorizontal size={22} aria-hidden="true"/></span><span className="display-management-copy"><strong>管理展示</strong><small>展示 {displayGames.length} · 隐藏 {hiddenCount}</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>
   <button type="button" className="panel display-management-entry" aria-label="纪念卡字体" onClick={openFontSettings}>
    <span className="display-management-icon"><Type size={22} aria-hidden="true"/></span><span className="display-management-copy"><strong>纪念卡字体</strong><small>{MYTHIC_FONTS[mythicFont].label}</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>
  </section>
  <section className="manage-section" id="sync-history" aria-labelledby="manage-history-title">
   <div className="manage-section-heading"><div><h2 id="manage-history-title">同步历史</h2></div></div>
   <SyncHistory records={records} playtimeLedger={playtimeLedger} nintendoHistory={nintendo?.history||[]} playstationHistory={playstation?.history||[]} steamHistory={steamSyncHistory(steam?.archive)} checking={cloudChecking||platformChecking}
    onCheckCloud={()=>void checkAllCloud()}/>
   <button type="button" className="panel display-management-entry" aria-pressed={navDiagnostics} onClick={toggleNavDiagnostics}><span className="display-management-icon"><Settings size={22} aria-hidden="true"/></span><span className="display-management-copy"><strong>底部导航故障诊断</strong><small>{navDiagnostics?'已开启 · 仅记录交互与渲染状态':'已关闭'}</small></span><span>{navDiagnostics?'开启':'关闭'}</span></button>
  </section>
 </div></DeferredPanel>}
 {tab!=='manage'&&<footer><span><span className="dot green"/>GameTime</span><span>{current?'最后记录 '+dt(current.at):'连接账号后开始记录'} · 时间显示为北京时间</span></footer>}</div></main>
 {modal&&<DeferredPanel onClose={()=>setModal(null)}><ManualSyncDialog onClose={()=>setModal(null)} mode={modal} lastArtworkRefresh={current?.artworkRefresh} lastAt={current?.at||null} onUpdated={setRecords} onPhase={setManualPhase}/></DeferredPanel>}
 {fontSettingsOpen&&tab==='manage'&&<Modal title="纪念卡字体" onClose={()=>setFontSettingsOpen(false)} className="mobile-sheet mythic-font-settings">
  <h2 className="mobile-sheet-body-title">纪念卡字体</h2>
  <div className="mythic-font-choices" role="group" aria-label="选择纪念卡字体">
   {(Object.keys(MYTHIC_FONTS) as MythicFont[]).map(id=>{
    const font=MYTHIC_FONTS[id];
    return <button key={id} type="button" aria-label={font.label} aria-pressed={mythicFont===id} disabled={fontPending!==null} onClick={()=>void changeMythicFont(id)}>
     <span className="mythic-font-choice-copy"><small className="mythic-font-option-label-desktop">{id} · {font.label}</small><small className="mythic-font-option-label-mobile">{font.label}</small><strong style={{fontFamily:'"'+font.family+'", Georgia, serif',fontWeight:font.weight}}>Ghost of Yōtei</strong></span>
     {fontPending===id?<span className="mythic-font-choice-status">加载中</span>:mythicFont===id?<Check size={20} aria-hidden="true"/>:null}
    </button>;
   })}
  </div>
  {fontError&&<p className="inline-error" role="alert">{fontError}</p>}
 </Modal>}
 {manageDisplay&&<Modal title="管理展示" onClose={()=>{if(!savingDisplay)setManageDisplay(false);}} className="mobile-sheet display-manager">
   <h2 className="mobile-sheet-body-title">管理展示</h2>
   <div className="display-platform-filter" role="group" aria-label="展示管理平台筛选">{([["all","全部"],["xbox","Xbox"],["nintendo","Switch"],["playstation","PlayStation"],["steam","Steam"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={displayPlatform===id} disabled={savingDisplay} onClick={()=>setDisplayPlatform(id)}>{id==="xbox"?<XboxOutlineMark/>:id==="nintendo"?<NintendoMark/>:id==='playstation'?<PlayStationMark/>:id==='steam'?<SteamMark/>:null}<span>{label}</span></button>)}</div>
   <label className="search"><Search size={17}/><input aria-label="搜索展示管理中的游戏" placeholder="搜索游戏名称…" value={displayQuery} onChange={e=>setDisplayQuery(e.target.value)}/></label>
   <div className="display-manager-actions"><label><input type="checkbox" checked={onlyHidden} onChange={e=>setOnlyHidden(e.target.checked)}/>仅看已隐藏</label><button className="text-button" disabled={savingDisplay} onClick={()=>setDraftHidden(ids=>ids.filter(id=>!officialAvailableIds.has(id)))}>{displayPlatform==='all'?'全部展示':'全部平台展示'}</button></div>
   <p className="display-manager-count" role="status">展示 {managementPlatformGames.filter(g=>!draftHidden.includes(g.id)).length} · 隐藏 {managementPlatformGames.filter(g=>draftHidden.includes(g.id)).length}</p>
   <div className="display-manager-list" key={displayPlatform}>{managementGames.length?(['xbox','nintendo','playstation','steam'] as const).map(p=>{
    const group=managementGames.filter(g=>matchesPlatform(g,p));
    if(!group.length)return null;
    return <section key={p} className="display-platform-group" data-platform={p} aria-label={p==='xbox'?'Xbox':p==='playstation'?'PlayStation':p==='steam'?'Steam':'Nintendo Switch'}>
     <h3 className="display-platform-heading">{p==='xbox'?<XboxOutlineMark/>:p==='playstation'?<PlayStationMark/>:p==='steam'?<SteamMark/>:<NintendoMark/>}<span>{p==='xbox'?'Xbox':p==='playstation'?'PlayStation':p==='steam'?'Steam':'Nintendo Switch'}</span><small>{group.length} 款</small></h3>
     {group.map(g=><label key={g.id} className={'display-game-choice'+(draftHidden.includes(g.id)?' is-hidden':'')}><input type="checkbox" aria-label={'显示 '+g.name} checked={!draftHidden.includes(g.id)} disabled={savingDisplay} onChange={e=>setDraftHidden(ids=>e.target.checked?ids.filter(id=>id!==g.id):[...ids,g.id])}/><span className="display-game-cover"><GameCover game={g}/></span><span className="display-game-name"><span>{g.name}</span><small className="display-game-playtime">{totalGameHours(g.minutes)}</small></span>{draftHidden.includes(g.id)&&<EyeOff size={16} aria-label="已隐藏"/>}</label>)}
    </section>;
   }):<p className="small-empty">{onlyHidden?'没有符合条件的已隐藏游戏':'没有匹配的游戏'}</p>}</div>
   {displayError&&<p className="inline-error" role="alert">{displayError}</p>}
   <div className="display-manager-footer"><button className="secondary" disabled={savingDisplay} onClick={()=>setManageDisplay(false)}>取消</button><button className="primary" disabled={savingDisplay} onClick={saveDisplay}>{savingDisplay?'保存中…':'保存展示设置'}</button></div>
 </Modal>}
 {framing&&steam&&<DeferredPanel><FrameLab library={steam} onClose={()=>setFraming(false)}/></DeferredPanel>}
 {study&&steam&&<DeferredPanel><CoverLab library={steam} onClose={()=>setStudy(false)}/></DeferredPanel>}
 {steamCoverManagerOpen&&tab==='manage'&&steam&&<DeferredPanel><SteamCoverManager actionRef={setsteamActions} library={steam} choices={steamCoverChoices} hiddenIds={hiddenSet} syncStatus={steamCoverSync.status} syncError={steamCoverSync.error} onChoose={chooseSteamCover} onClose={()=>setSteamCoverManagerOpen(false)}/></DeferredPanel>}
 {manageCartridges&&tab==='manage'&&<CartridgeManager actionRef={setnintendoActions} games={nintendo?.games||[]} hiddenIds={hiddenIds} preferences={cartridge.preferences} onSave={cartridge.save} onClose={()=>setManageCartridges(false)} loading={cartridge.loading} syncError={cartridge.error}/>}
  {mythicShowcase&&tab==='library'&&current&&<MythicShowcase posters={mythicPosters} profile={current.profile}
   onClose={back} onOpen={openMythicPoster}/>}
 {selected&&!mythicPosterId&&!mythicShowcase&&!fontDemoOpen&&!goldDemoOpen&&!momentDemoOpen&&!particleLabOpen&&!stardewLabOpen&&!cropOpen&&!wallSizeLabOpen&&(isNintendoGame(selected)?<NintendoGameDetail key="nintendo-gallery" previewScore={scores?.get(selected.id)} game={selected} games={nintendo?.games||[]} shelfGames={shelfGames} preferences={cartridge.preferences} coverageDates={nintendo?.coverageDates||[]} max={nintendoMax} onClose={back} onSelect={changeGame} detailPageLab={detailPageLab}/>:<GameDetail game={selected} previewScore={scores?.get(selected.id)} onClose={back} detailPageLab={detailPageLab}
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
 {stardewLabOpen&&!loading&&current&&<DeferredPanel onClose={()=>setStardewLabOpen(false)}><StardewWallLab game={games.find(g=>/^(Stardew Valley|星露谷物语)$/i.test(g.name))} at={current.at} onClose={()=>{
   const url=new URL(window.location.href);
   url.searchParams.delete('stardew-wall-lab');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   setStardewLabOpen(false);
  }}/></DeferredPanel>}
 {cropOpen&&!loading&&current&&<DeferredPanel onClose={closeCrop}><CropLab games={games} onClose={closeCrop}/></DeferredPanel>}
 {wallSizeLabOpen&&!loading&&current&&<DeferredPanel onClose={()=>setWallSizeLabOpen(false)}><WallSizeLab games={allGames} onClose={()=>{
    const url=new URL(window.location.href);
    url.searchParams.delete('wall-size-lab');
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    setWallSizeLabOpen(false);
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
 {createPortal(<nav key={navGeneration} ref={mobileNavRef} className={'mobile-nav'+(mobileNavVisible?' is-visible':'')} aria-label="主导航">{nav.map(([id,label,Icon])=><button key={id} onClick={event=>{
   event.currentTarget.blur();
   keepVisibleAfterTap();
   setTab(id);
  }} aria-current={tab===id?'page':undefined}><Icon size={21}/><span>{label}</span></button>)}</nav>,document.body)}

 </div>;
 function renderGames(list:Game[]){return list.length?<div className="game-cards">{list.map((g,index)=>isNintendoGame(g)?<MemoNintendoGameCard key={g.id} previewScore={cardScore(g.id)} game={g} max={nintendoMax} priority={index<6} onOpen={openGame}/>:<MemoGameCard key={g.id} previewScore={cardScore(g.id)} game={g} priority={index<6} span={libraryMetrics.span(g)} onOpen={openGame}/>)}</div>:<Empty title={loading?'正在读取记录…':hiddenCount===officialAvailableGames.length&&officialAvailableGames.length?'所有游戏已隐藏':query||filter!=='all'?'没有匹配的游戏':'游戏故事，从连接开始'} text={hiddenCount===officialAvailableGames.length&&officialAvailableGames.length?'前往「管理」页面，恢复想展示的游戏。':query||filter!=='all'?'试试其他名称或筛选条件。':'微软 首次同步成功后，你的游戏会出现在这里。'}/>;}

}
function Empty({title,text,action}:{title:string;text:string;action?:React.ReactNode}){return <div className="empty"><div className="empty-icon"><Gamepad2 size={32}/></div><h3>{title}</h3><p>{text}</p>{action}</div>}
