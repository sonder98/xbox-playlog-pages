import {useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ChevronRight,Gamepad2,Images,LibraryBig,Moon,Settings2,Sun,UserRound} from 'lucide-react';
import {GameCard,GameDetail,Modal} from '../../../src/components/game';
import {GameLibrarySearchControl,GameLibrarySortControl} from '../../../src/components/achievement-sort-control';
import {SteamMark} from '../../../src/components/platform-mark';
import {XboxLogoMark} from '../../../src/components/xbox-brand-mark';
import {achievementTimeSpan} from '../../../src/achievement-time-span';
import {validateGroups} from '../../../src/completion';
import {decryptVault} from '../../../src/crypto';
import type {Game,Achievement} from '../../../src/data';
import type {GameLibrarySort} from '../../../src/game-library-sort';
import '../../../src/style.css';
import './style.css';

type ArchiveAchievement={id:string;name:string|null;description:string|null;icon:string|null;lockedIcon:string|null;unlocked:boolean|null;unlockedAt:string|null;rarity:number|null};
type ArchiveGroup={id:string;kind:'base'|'dlc'|'other';name:string;achievementIds:string[];archived?:boolean;total:number;earned:number|null};
type ArchiveProgress={total:number|null;unlocked:number|null;items:ArchiveAchievement[];groups?:ArchiveGroup[];groupStatus?:string;stale?:boolean};
type AccountRecord={account:number;minutes:number|null;lastPlayed:string|null;achievements:ArchiveProgress|null};
type NativeArt={type:string;data:string;width:number;height:number;source:string;gridId?:number;tier?:string;sourceWidth?:number;sourceHeight?:number;cropTop?:number};
type ArchiveGame={nativeArtwork?:{square:NativeArt|null;officialSquare?:NativeArt|null;hero:NativeArt|null;portraitCrop?:NativeArt|null;sgdb?:{selectedId:number|null;candidates:NativeArt[]}};appid:number;name:string;minutes:number|null;lastPlayed:string|null;score:number|null;header:string|null;capsule:string|null;libraryPortrait:string|null;accounts:number[];completionAccount:number;achievements:ArchiveProgress|null;accountRecords:AccountRecord[]};
type Archive={schemaVersion:1;platform:'Steam';checkedAt:string;complete:boolean;accounts:{account:number;status:string}[];games:ArchiveGame[];artwork?:{cache:Record<string,{type:string;data:string}>}};
type Sort=GameLibrarySort|'metacritic';
type Account='all'|number;
type CoverChoices=Record<string,number>;
const COVER_KEY='steam-cover-overrides-v1';
function readCoverChoices():CoverChoices{try{return JSON.parse(localStorage.getItem(COVER_KEY)||'{}')||{};}catch{return {};}}
function coverCandidates(row:ArchiveGame){return (row.nativeArtwork?.sgdb?.candidates??[]).filter(c=>Number.isSafeInteger(c.gridId)&&c.width===c.height&&c.width>=384&&imageTypes.has(c.type)&&typeof c.data==='string'&&c.data.length<=1_400_000).slice(0,5);}
const artSrc=(v:NativeArt)=>'data:'+v.type+';base64,'+v.data;
function officialCover(row:ArchiveGame){const n=row.nativeArtwork;const square=n?.officialSquare??n?.square;if(square&&square.width===square.height&&square.width>=128&&imageTypes.has(square.type))return square;const portrait=n?.portraitCrop;if(portrait&&portrait.width===portrait.height&&portrait.width>=128&&imageTypes.has(portrait.type))return portrait;return undefined;}
function selectedCover(row:ArchiveGame,choices:CoverChoices){const candidates=coverCandidates(row);return candidates.find(c=>c.gridId===choices[String(row.appid)])??candidates[0]??officialCover(row);}
function coverSourceLabel(row:ArchiveGame,choices:CoverChoices){const candidates=coverCandidates(row),selected=selectedCover(row,choices);if(candidates.length){const index=candidates.findIndex(c=>c.gridId===selected?.gridId);return index>0?'SteamGridDB · 手动选择 TOP'+(index+1):'SteamGridDB · 推荐封面';}const fallback=officialCover(row);return fallback?.tier==='official-portrait-crop'?'Steam 官方竖向封面裁剪':fallback?'Steam 官方正方形封面':'暂无可用封面';}
type Model={record:ArchiveGame;game:Game;score:number|null};
const safeCount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const safeTime=(v:unknown):string|null=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
const safeMinutes=(v:unknown):number|null=>safeCount(v)?v:null;
const imageTypes=new Set(['image/jpeg','image/png','image/webp','image/gif']);
async function imagesFor(report:Archive){
 const cache=report.artwork?.cache??{},urls=new Set<string>();
 const add=(url:unknown)=>{if(typeof url==='string'&&url.startsWith('https://'))urls.add(url)};
 for(const game of report.games){
  add(game.header);add(game.capsule);add(game.libraryPortrait);
  for(const progress of [game.achievements,...game.accountRecords.map(r=>r.achievements)])for(const a of progress?.items??[]){add(a.icon);add(a.lockedIcon);}
 }
 const results=new Map<string,string>(),encoder=new TextEncoder();
 await Promise.all([...urls].map(async url=>{
  const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(url))),b=>b.toString(16).padStart(2,'0')).join('');
  const item=cache[key];
  if(item&&imageTypes.has(item.type)&&typeof item.data==='string'&&item.data.length<=1_400_000){
   results.set(url,'data:'+item.type+';base64,'+item.data);
  }
 }));
 return results;
}
export function toGame(row:ArchiveGame,images:Map<string,string>,account:Account='all',choices:CoverChoices={}):Game{
 const r=account==='all'?null:row.accountRecords.find(a=>a.account===account);
 const a=r?r.achievements:row.achievements;
 const known=!!a&&!a.stale&&safeCount(a.total)&&safeCount(a.unlocked)&&a.unlocked<=a.total&&Array.isArray(a.items)&&a.items.length===a.total&&a.items.every(x=>typeof x.unlocked==='boolean')&&a.items.filter(x=>x.unlocked).length===a.unlocked;
 const img=(v:string|null|undefined)=>v?images.get(v)??'':'';
 const native=(kind:'hero'|'portraitCrop')=>{const v=row.nativeArtwork?.[kind];return v&&imageTypes.has(v.type)&&typeof v.data==='string'&&v.data.length<=1_400_000&&(kind==='portraitCrop'?v.width===v.height&&v.width>=128:v.width>=460&&v.height>=200&&v.width/v.height>=1.65&&v.width/v.height<=2.2)?artSrc(v):'';};
 const items:Achievement[]=known?a!.items.map(x=>{const dates=x.unlocked?[x.unlockedAt,...row.accountRecords.flatMap(record=>(record.achievements?.items??[]).filter(item=>item.id===x.id&&item.unlocked===true).map(item=>item.unlockedAt))].map(safeTime).filter((v):v is string=>!!v).filter((v,i,all)=>all.indexOf(v)===i).sort((a,b)=>Date.parse(a)-Date.parse(b)):[];return {id:x.id,name:x.name||x.id,description:x.description??undefined,image:img(x.unlocked?x.icon:x.lockedIcon)||img(x.icon),unlocked:x.unlocked===true,unlockedAt:x.unlocked?safeTime(x.unlockedAt):null,...(dates.length>1?{unlockedDates:dates}:{}),rarity:typeof x.rarity==='number'&&Number.isFinite(x.rarity)&&x.rarity>=0&&x.rarity<=100?x.rarity:null};}):[];
 // A single default group is not evidence that DLC has been correctly separated.
 const rawGroups=known&&a!.groupStatus==='explicit-membership'&&a!.groups?.some(g=>g.kind==='base')&&a!.groups?.some(g=>g.kind!=='base')?a!.groups.filter(g=>!g.archived).map(g=>({id:g.id,name:g.name,kind:g.kind==='other'?'update':g.kind,achievementIds:g.achievementIds})):undefined;
 const total=known?a!.total!:0,earned=known?a!.unlocked!:0;
 const groups=validateGroups(rawGroups,items,total,earned);
 return {id:'steam:'+row.appid,name:row.name,image:selectedCover(row,choices)?artSrc(selectedCover(row,choices)!):native('portraitCrop'),imageWide:native('hero'),devices:['Steam'],lastPlayed:safeTime(r?r.lastPlayed:row.lastPlayed),minutes:safeMinutes(r?r.minutes:row.minutes),earned,total,score:0,maxScore:0,achievements:items,groups,groupStatus:groups?'verified':'unavailable',steamAchievementStatus:known?'known':'unknown'};
}
function validateArchive(v:unknown):Archive{
 const r=v as Archive;
 if(!r||r.schemaVersion!==1||r.platform!=='Steam'||!r.complete||!Array.isArray(r.accounts)||!Array.isArray(r.games)||r.games.some(g=>!safeCount(g.appid)||typeof g.name!=='string'||!Array.isArray(g.accountRecords)))throw Error('Steam 档案格式不受支持。');
 return r;
}
function AccountPills({account,accounts,onChange}:{account:Account;accounts:Archive['accounts'];onChange:(v:Account)=>void}){
 return <div className="library-filter-row"><div className="library-platform-pills steam-account-pills" role="group" aria-label="Steam 账号筛选">
  <button type="button" data-platform="steam" aria-label="全部 Steam 账号" title="全部 Steam 账号" aria-pressed={account==='all'} onClick={()=>onChange('all')}><SteamMark/></button>
  {accounts.map(a=><button key={a.account} type="button" title={a.account===1?'主账号':'副账号 '+(a.account>2?a.account:'')} aria-label={a.account===1?'主账号':'副账号 '+a.account} aria-pressed={account===a.account} onClick={()=>onChange(a.account)}><UserRound size={15}/><span>{a.account}</span></button>)}
 </div></div>;
}
function CoverManagementRow({row,choices,onChoose}:{row:ArchiveGame;choices:CoverChoices;onChoose:(id:number|null)=>void}){
 const candidates=coverCandidates(row),selected=selectedCover(row,choices);
 const selectedId=candidates.find(c=>c.gridId===choices[String(row.appid)])?.gridId??candidates[0]?.gridId;
 return <article className="steam-cover-management-row" data-managed-game-id={row.appid}>
  <div className="steam-cover-management-game">
   {selected?<img className="steam-cover-current" src={artSrc(selected)} alt="" loading="lazy" decoding="async"/>:<span className="steam-cover-current steam-cover-empty"><Gamepad2 size={22}/></span>}
   <div><h3>{row.name}</h3><p>{coverSourceLabel(row,choices)}{candidates.length?' · '+candidates.length+' 张候选':''}</p></div>
  </div>
  {candidates.length>0?<div className="steam-cover-management-options" role="group" aria-label={row.name+' 封面候选'}>
   {candidates.map((candidate,index)=><button type="button" key={candidate.gridId} className="steam-cover-management-option" aria-label={'TOP '+(index+1)} aria-pressed={selectedId===candidate.gridId} onClick={()=>onChoose(candidate.gridId!)}><img src={artSrc(candidate)} alt="" loading="lazy" decoding="async"/><span>TOP {index+1}</span></button>)}
  </div>:<span className="steam-cover-fallback-note">当前已按官方素材顺序自动兜底，无可选的 SteamGridDB 封面。</span>}
  {candidates.length>0&&selectedId!==candidates[0]?.gridId&&<button type="button" className="steam-cover-reset" onClick={()=>onChoose(null)}>恢复推荐</button>}
 </article>;
}
function App(){
 const [theme,setTheme]=useState<'dark'|'light'>('dark');
 const [password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [archive,setArchive]=useState<Archive|null>(null),[images,setImages]=useState(new Map<string,string>());
 const [coverChoices,setCoverChoices]=useState<CoverChoices>(readCoverChoices);
 const [page,setPage]=useState<'library'|'management'>('library');
 const [managementQuery,setManagementQuery]=useState('');
 const [coverManagerOpen,setCoverManagerOpen]=useState(false);
 const openCoverManager=()=>{setManagementQuery('');setCoverManagerOpen(true);};
 function chooseCover(appid:number,gridId:number|null){const next={...coverChoices};if(gridId===null)delete next[String(appid)];else next[String(appid)]=gridId;setCoverChoices(next);try{localStorage.setItem(COVER_KEY,JSON.stringify(next));}catch{setError('封面选择无法保存到本机。');}}
 const [sort,setSort]=useState<Sort>('recent'),[query,setQuery]=useState(''),[account,setAccount]=useState<Account>('all');
 const [detailId,setDetailId]=useState<string|null>(null);
 useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
 useEffect(()=>{const back=()=>setDetailId(null);window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back);},[]);
 const closeDetail=()=>{setDetailId(null);if(history.state?.steamDetail)history.back();};
 async function unlock(){
  setBusy(true);setError('');
  try{
   const r=await fetch('/steam-archive.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(60000)});
   if(!r.ok)throw Error('无法读取 Steam 加密档案，请重试。');
   const data=validateArchive(await decryptVault(await r.json(),password));
   setImages(await imagesFor(data));setArchive(data);setPassword('');
  }catch(e){setError((e as Error).message||'无法解锁档案。');}finally{setBusy(false);}
 }
 const visible=useMemo(()=>{
  if(!archive)return [];
  const q=query.trim().toLowerCase();
  const models:Model[]=archive.games.filter(g=>(account==='all'||g.accountRecords.some(a=>a.account===account))&&g.name.toLowerCase().includes(q)).map(record=>({record,game:toGame(record,images,account,coverChoices),score:record.score}));
  const date=(g:Game)=>g.lastPlayed?Date.parse(g.lastPlayed):0;
  const spans=sort==='span-desc'?new Map(models.map(m=>[m.game.id,achievementTimeSpan(m.game,null)?.days??-1])):null;
  return models.sort((a,b)=>(sort==='time'?(b.game.minutes??-1)-(a.game.minutes??-1):sort==='metacritic'?(b.score??-1)-(a.score??-1):sort==='span-desc'?(spans!.get(b.game.id)??-1)-(spans!.get(a.game.id)??-1):0)||date(b.game)-date(a.game)||a.game.name.localeCompare(b.game.name));
 },[archive,images,account,query,sort,coverChoices]);
 const selected=archive?.games.find(g=>'steam:'+g.appid===detailId);
 const detail=selected?toGame(selected,images,'all',coverChoices):null;
 const managedGames=useMemo(()=>{const q=managementQuery.trim().toLowerCase();return (archive?.games??[]).filter(g=>!q||g.name.toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name));},[archive,managementQuery]);
 if(!archive)return <div className="overlay entry-screen"><section className="dialog">
  <span className="eyebrow">GameTime · Steam Lab</span><h2>欢迎回到 GameTime</h2>
  <form onSubmit={e=>{e.preventDefault();void unlock();}}><p>Steam 游戏记录已加密。输入应用密码，在本机解密查看。</p>
   <label className="field">应用访问密码<input autoFocus type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <button className="primary full" disabled={busy}>{busy?'正在解密…':'解锁我的游戏档案'}</button>
   <p className="note">独立实验室，不影响正式网站。</p>
   {error&&<p className="inline-error" role="alert">{error}</p>}
  </form></section></div>;
 return <div className="shell steam-lab-shell">
  <aside className="sidebar"><a className="brand" href="/"><span className="brand-icon"><XboxLogoMark className="brand-xbox-mark"/></span><span>GameTime</span></a><nav><button className={page==='library'?'active':''} aria-current={page==='library'?'page':undefined} onClick={()=>setPage('library')}><LibraryBig size={19}/>游戏库{page==='library'&&<span className="nav-dot"/>}</button><button className={page==='management'?'active':''} aria-current={page==='management'?'page':undefined} onClick={()=>setPage('management')}><Settings2 size={19}/>管理中心{page==='management'&&<span className="nav-dot"/>}</button></nav><small className="steam-lab-caption">Steam Lab</small></aside>
  <main><div className="content"><div className="title-row app-page-heading"><div className="page-heading-actions"><h1>{page==='library'?'全部游戏':'管理中心'}</h1><button className="theme-toggle" type="button" aria-label={theme==='dark'?'切换至浅色模式':'切换至深色模式'} onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</button></div><div className="account page-account"><span className="gamertag">Steam Lab</span><span className="avatar"><SteamMark/></span></div></div>
  <div className="steam-mobile-nav" role="group" aria-label="Steam Lab 页面导航"><button type="button" aria-pressed={page==='library'} onClick={()=>setPage('library')}>游戏库</button><button type="button" aria-pressed={page==='management'} onClick={()=>setPage('management')}>管理中心</button></div>
  {page==='library'?<section className="panel games-panel library-games-panel">
   <div className="toolbar"><div className="filters"><AccountPills account={account} accounts={archive.accounts} onChange={setAccount}/><div className="library-toolbar-actions"><GameLibrarySortControl sort={sort} filter="all" onChange={setSort}/><GameLibrarySearchControl query={query} onChange={setQuery}/><span className="library-game-count" role="status" aria-live="polite">游戏数：{visible.length}</span></div></div></div>
   {visible.length?<div className="game-cards">{visible.map(({game,score},index)=><GameCard key={game.id} game={game} priority={index<2} span={achievementTimeSpan(game,null)} previewScore={sort==='metacritic'?score:undefined} onOpen={id=>{history.pushState({steamDetail:true},'',location.pathname+'#game='+encodeURIComponent(id));setDetailId(id);}}/>)}</div>:<div className="empty"><div className="empty-icon"><Gamepad2 size={32}/></div><h3>没有匹配的游戏</h3><p>试试其他名称或筛选条件。</p></div>}
  </section>:<section className="manage-section display-management-section" aria-label="Steam 展示设置">
   <button type="button" className="panel display-management-entry" aria-label="Steam 封面管理" onClick={openCoverManager}>
    <span className="display-management-icon"><Images size={22} aria-hidden="true"/></span><span className="display-management-copy"><strong>Steam 封面管理</strong><small>{archive.games.length} 款游戏 · {archive.games.filter(g=>coverCandidates(g).length>0).length} 款可更换</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>
  </section>}<footer><span><span className="dot green"/>GameTime · Steam Lab</span><span>最后记录 {new Date(archive.checkedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}</span></footer></div></main>
  {page==='management'&&coverManagerOpen&&<Modal title="Steam 封面管理" className="steam-cover-manager" onClose={()=>setCoverManagerOpen(false)}>
   <div className="steam-management-heading"><div><h2>游戏封面管理</h2><p>每款游戏最多保留 5 张候选，点击即可更换游戏库封面。</p></div><label className="steam-management-search"><span>搜索游戏</span><input type="search" value={managementQuery} onChange={e=>setManagementQuery(e.target.value)} placeholder="输入游戏名称"/></label></div>
   <div className="steam-management-count" role="status">显示 {managedGames.length} / {archive.games.length} 款游戏</div>
   <div className="steam-cover-management-list">{managedGames.map(row=><CoverManagementRow key={row.appid} row={row} choices={coverChoices} onChoose={id=>chooseCover(row.appid,id)}/>)}</div>
  
  </Modal>}
  {selected&&detail&&<GameDetail key={detailId} game={detail} previewScore={selected.score} onClose={closeDetail}/ >}
 </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
