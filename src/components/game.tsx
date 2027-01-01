import {ScorePreview} from './score-preview';
import {focusModal} from '../modal-focus';
import {isPlayStationGame} from '../playstation';
import {PlayStationTrophy,PlayStationLaurel} from './playstation-art';
import {SteamCompletionOrnament} from './steam-perfect-game';
import {AchievementRarityIcon} from './achievement-rarity-icon';
import {useEffect,useLayoutEffect,useMemo,useRef,useState,useId,type ReactNode,type RefObject} from 'react';
import {Gamepad2,Trophy,X,Lock,Check,Clock3,CalendarDays,LayoutGrid} from 'lucide-react';
import {completion} from '../completion';
import {GamerscoreIcon} from './gamerscore-icon';
import {GameJourney} from './game-journey';
import {PlatformTitleMark,PlatformBadge} from './platform-mark';

// Temporarily unpublished: retain the journey implementation for a future redesign.
// Flip this flag only when the redesigned experience is approved for release.
const GAME_JOURNEY_ENABLED = false;
import {AchievementSortControl,AchievementUnlockFilterControl} from './achievement-sort-control';
import {AchievementWall} from './achievement-wall';
import {sortAchievements,filterAchievements,type AchievementSort,type AchievementUnlockFilter} from '../achievement-sort';
import type {Game,Achievement} from '../data';
import {coverArtwork,preloadDetailArtwork} from '../cover-artwork';
import {type AchievementTimeSpan} from '../achievement-time-span';
import {achievementRarityTier} from '../rare-achievements';

export const hours=(minutes:number|null)=>minutes===null?'暂无时长':`${(minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})} 小时`;
export const date=(value:string|null)=>value?new Date(value).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}):'暂无记录';
function CompletionOrnament({apex=false}:{apex?:boolean}){
  const metal=useId(),gold=useId();
  return <svg className="completion-ornament" viewBox="0 0 140 34" aria-hidden="true" focusable="false">
    <defs><linearGradient id={metal} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f1fff7"/><stop offset=".48" stopColor="#abd3bb"/><stop offset=".55" stopColor="#578d72"/><stop offset="1" stopColor="#d6efdf"/></linearGradient>{apex&&<linearGradient id={gold} x1="0" y1="0" x2=".2" y2="1"><stop offset="0" stopColor="#fff3c4"/><stop offset=".43" stopColor="#e5bb68"/><stop offset=".56" stopColor="#986629"/><stop offset="1" stopColor="#f5d99a"/></linearGradient>}</defs>
    <path d="M6 26H30M110 26H134M16 29H39M101 29H124" fill="none" stroke="currentColor" strokeWidth=".7" opacity=".65"/>
    <g fill={`url(#${metal})`}>
      <path d="M61 28C43 30 30 23 20 11C34 18 41 25 61 28ZM79 28C97 30 110 23 120 11C106 18 99 25 79 28Z"/>
      <path d="M34 23Q22 25 17 19Q27 17 34 23ZM42 27Q29 31 25 26Q34 22 42 27ZM51 29Q41 34 35 30Q43 25 51 29ZM32 20Q25 16 28 8Q35 12 32 20ZM41 25Q34 20 37 13Q44 17 41 25ZM50 28Q44 24 46 18Q53 21 50 28Z"/>
      <path d="M106 23Q118 25 123 19Q113 17 106 23ZM98 27Q111 31 115 26Q106 22 98 27ZM89 29Q99 34 105 30Q97 25 89 29ZM108 20Q115 16 112 8Q105 12 108 20ZM99 25Q106 20 103 13Q96 17 99 25ZM90 28Q96 24 94 18Q87 21 90 28Z"/>
    </g>
    {apex&&<g fill={`url(#${gold})`} stroke="#d9b86d" strokeWidth=".25">
      <path d="M42 27Q29 31 25 26Q34 22 42 27ZM32 20Q25 16 28 8Q35 12 32 20ZM50 28Q44 24 46 18Q53 21 50 28Z"/>
      <path d="M98 27Q111 31 115 26Q106 22 98 27ZM108 20Q115 16 112 8Q105 12 108 20ZM90 28Q96 24 94 18Q87 21 90 28Z"/>
    </g>}
    <path d="M70 1L75 12L88 16L77 21L70 33L63 21L52 16L65 12Z" fill={`url(#${metal})`} stroke="#b0dcc2" strokeWidth="1"/>
    <path d="M70 5L70 16L58 16L66 19L70 29L70 16L82 16L74 13Z" fill={apex?`url(#${gold})`:"#45b880"}/>
    <path d="M70 8L73 14L80 16L73 19L70 25L67 19L60 16L67 14Z" fill={apex?"#fff3bf":"#f0fff5"}/>
  </svg>;
}
export function Progress({earned,total,label,complete=false,className='',minimumFill=false,visualWidth}:{earned:number;total:number;label:string;complete?:boolean;className?:string;minimumFill?:boolean;visualWidth?:number}){
  const percent=total?Math.min(100,Math.round(earned/total*100)):0;
  return <span className={'progress'+(complete?' complete':'')+(className?' '+className:'')} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:(visualWidth??percent)+'%',...(minimumFill&&earned>0&&total>0?{minWidth:2}:{})}}/></span>;
}
export function GameCover({game,wide=false,priority=false,posterButton}:{game:Game;wide?:boolean;priority?:boolean;posterButton?:ReactNode}){
  const {landscapes,candidates}=coverArtwork(game,wide,import.meta.env.BASE_URL);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>setAttempt(0),[game.id,wide,candidates.join('|')]);
  const source=candidates[attempt],landscape=wide&&landscapes.includes(source),state=completion(game),ps=isPlayStationGame(game),steam=game.platform==='steam'||game.id.startsWith('steam:'),completed=steam?state.full:state.mythic;
  return <span className={'game-cover'+(wide?' detail-cover':'')+(landscape?' has-landscape':'')+(state.mythic?' completion-frame':'')+(state.apexVisual?' full-completion':'')+(ps?' playstation-cover':'')+(steam?' steam-cover':'')}>
    {wide&&source&&!landscape&&<img className="detail-backdrop" src={source} alt="" aria-hidden="true" decoding="async"/>}
    {source?<img className="cover-artwork" src={source} alt="" loading={wide||priority?'eager':'lazy'} fetchPriority={wide||priority?'high':'auto'} decoding="async" width={landscape?1600:1080} height={landscape?900:1080} onError={()=>setAttempt(a=>a+1)}/>:<span className="cover-fallback" role="img" aria-label="游戏封面暂不可用"><Gamepad2 size={28}/></span>}
    {completed&&(ps?<PlayStationLaurel apex={state.apexVisual}/>:steam?<SteamCompletionOrnament/>:<CompletionOrnament apex={state.apexVisual}/>)}
    {posterButton}
  </span>;
}
// One observer for the entire library: only on-screen eligible cards run the
// continuous progress foil. No frame callbacks, extra assets or per-card observers.
let progressObserver:IntersectionObserver|undefined;
const progressCards=new Set<HTMLElement>();
const visibleProgressCards=new Set<HTMLElement>();
function updateProgressVisibility(card:HTMLElement){
 if(visibleProgressCards.has(card)&&!document.hidden)card.dataset.progressVisible='true';
 else delete card.dataset.progressVisible;
}
function refreshProgressVisibility(){for(const card of progressCards)updateProgressVisibility(card);}
export function observeLibraryProgress(card:HTMLElement){
 if(typeof IntersectionObserver==='undefined')return ()=>{};
 if(!progressObserver){
  progressObserver=new IntersectionObserver(entries=>{
   for(const entry of entries){
    const target=entry.target as HTMLElement;
    if(!progressCards.has(target))continue;
    if(entry.isIntersecting)visibleProgressCards.add(target);
    else visibleProgressCards.delete(target);
    updateProgressVisibility(target);
   }
  });
  document.addEventListener('visibilitychange',refreshProgressVisibility);
 }
 progressCards.add(card);progressObserver.observe(card);
 return ()=>{
  progressObserver?.unobserve(card);progressCards.delete(card);visibleProgressCards.delete(card);
  delete card.dataset.progressVisible;
  if(!progressCards.size){progressObserver?.disconnect();progressObserver=undefined;document.removeEventListener('visibilitychange',refreshProgressVisibility);}
 };
}
export function GameCard({game,onOpen,priority=false,span,previewScore}:{previewScore?:number|null;game:Game;onOpen:(id:string)=>void;priority?:boolean;span:AchievementTimeSpan|null}){
  const state=completion(game);
  const cardRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(state.mythic&&cardRef.current)return observeLibraryProgress(cardRef.current);},[state.mythic]);
  const extra=state.base?{earned:game.earned-state.base.earned,total:game.total-state.base.total}:null;
  const steam=game.platform==='steam'||game.id.startsWith('steam:');
  return <button ref={cardRef} className="game-card" data-game-id={game.id} data-platform={steam?'steam':isPlayStationGame(game)?'playstation':undefined} data-mythic={state.mythic?"true":undefined} data-apex={state.apexVisual?"true":undefined} onPointerEnter={()=>preloadDetailArtwork(game,import.meta.env.BASE_URL)} onFocus={()=>preloadDetailArtwork(game,import.meta.env.BASE_URL)} onPointerDown={()=>preloadDetailArtwork(game,import.meta.env.BASE_URL)} onClick={()=>onOpen(game.id)} aria-label={`查看 ${game.name} 的游戏详情${state.mythic?'，本体全成就':''}`}>
    <span className="game-art"><GameCover game={game} priority={priority}/></span>
    <span className="game-copy"><span className="game-title">{game.name}</span><span className="game-last"><span className="game-last-played" title={'最近游玩 '+date(game.lastPlayed)}><PlatformBadge game={game}/>{date(game.lastPlayed)}</span>{previewScore!==undefined?<ScorePreview score={previewScore}/>:span&&<span className="game-time-span" title={(span.basis==='first-play'?'首次记录游玩：'+span.firstPlayedDate+'；按上海自然日计算':'首次解锁成就：'+new Date(span.firstUnlockedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'；按成就解锁时间间隔计算')+'；最后解锁成就：'+new Date(span.lastUnlockedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}><span className={Math.round(span.days)>=10?'span-prefix':undefined}>时间</span>跨度：{Math.round(span.days)}天</span>}</span></span>
    <span className="game-progress"><span className="game-achievement"><span className="achievement-metric" aria-label={steam&&game.steamAchievementStatus==='unknown'?'Steam 成就数据暂不可用':`${state.base?'本体':'已同步'}成就 ${state.earned}/${state.total}`} title={state.base?'本体成就':'成就总数 · 本体分组待确认'}><Trophy size={14}/><span>{steam&&game.steamAchievementStatus==='unknown'?'—':state.earned+'/'+state.total}</span></span>{extra&&extra.total>0&&<span className="achievement-metric" aria-label={`追加内容成就 ${extra.earned}/${extra.total}`} title="DLC 与更新成就"><span className="dlc-mark">DLC</span><span>{extra.earned}/{extra.total}</span></span>}<span className="achievement-metric game-playtime" aria-label={'游玩时长 '+hours(game.minutes)}><Clock3 size={13}/>{hours(game.minutes)}</span></span><Progress earned={state.earned} total={state.total} complete={state.mythic} label={game.name+' 成就完成度'}/></span>
  </button>;
}
export function Modal({title,onClose,children,className='',toolbarContent,bodyRef,detailPageLab=false}:{title:string;onClose:()=>void;children:ReactNode;className?:string;toolbarContent?:ReactNode;bodyRef?:RefObject<HTMLDivElement|null>;detailPageLab?:boolean}){
  const [expanded,setExpanded]=useState(detailPageLab);
  const mobileSheet=className.split(' ').includes('mobile-sheet');
  const fullPage=className.split(' ').includes('game-detail')&&(!detailPageLab||expanded);
  const panel=useRef<HTMLElement>(null),close=useRef(onClose);close.current=onClose;
  useEffect(()=>{
    const original=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';if(panel.current)focusModal(panel.current);
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();close.current();}
      if(event.key==='Tab'){
        const controls=[...(panel.current?.querySelectorAll<HTMLElement>('button,a[href],input,select,summary,[tabindex="0"]')||[])].filter(el=>el.tabIndex>=0&&!el.hasAttribute('disabled')&&el.getClientRects().length);
        const first=controls[0],last=controls[controls.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',key);
    return ()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',key);original?.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{
    const el=panel.current;
    if(!fullPage||!el)return;
    let start:{x:number;y:number;at:number;id:number}|null=null;
    const begin=(event:TouchEvent)=>{
      start=null;
      if(event.touches.length!==1||!(event.target instanceof Element))return;
      if(event.target.closest('.cartridge-gallery,.achievement-wall-inspect,input,select,textarea,[role="menu"],[role="listbox"],[role="slider"]'))return;
      for(let node:Element|null=event.target;node&&node!==el;node=node.parentElement){
        if(node instanceof HTMLElement&&node.scrollWidth>node.clientWidth+3&&/auto|scroll/.test(getComputedStyle(node).overflowX))return;
      }
      const t=event.touches[0];start={x:t.clientX,y:t.clientY,at:performance.now(),id:t.identifier};
    };
    const move=(event:TouchEvent)=>{if(event.touches.length!==1)start=null;};
    const cancel=()=>{start=null;};
    const end=(event:TouchEvent)=>{
      const first=start;start=null;
      if(!first||event.touches.length||performance.now()-first.at>1000)return;
      const t=Array.from(event.changedTouches).find(t=>t.identifier===first.id);
      if(!t)return;
      const dx=first.x-t.clientX,dy=Math.abs(first.y-t.clientY);
      if(dx>=Math.max(72,Math.min(120,el.clientWidth*.17))&&dx>dy*1.6)close.current();
    };
    el.addEventListener('touchstart',begin,{passive:true});
    el.addEventListener('touchmove',move,{passive:true});
    el.addEventListener('touchcancel',cancel,{passive:true});
    el.addEventListener('touchend',end,{passive:true});
    return ()=>{el.removeEventListener('touchstart',begin);el.removeEventListener('touchmove',move);el.removeEventListener('touchcancel',cancel);el.removeEventListener('touchend',end);};
  },[fullPage]);
  return <div className={'modal-backdrop'+(fullPage?' detail-page-backdrop':'')} onClick={e=>{if(!fullPage&&e.target===e.currentTarget)onClose();}}><section ref={panel} className={'dialog '+className+(fullPage?' detail-page-full':'')} role="dialog" aria-modal="true" aria-label={title}>{(!fullPage||toolbarContent||detailPageLab)&&<div className="dialog-toolbar">{mobileSheet&&<strong className="dialog-toolbar-title">{title}</strong>}{toolbarContent}{detailPageLab&&<button type="button" className="detail-page-lab-toggle" onClick={()=>setExpanded(value=>!value)} aria-label={fullPage?'切换卡片模式':'切换全屏模式'}>{fullPage?'卡片模式':'全屏模式'}</button>}{!fullPage&&<button className="icon-button close" aria-label="关闭详情" onClick={onClose}><X size={20}/></button>}</div>}<div className="dialog-body" ref={bodyRef}>{children}</div></section></div>;
}
function AchievementItem({achievement:a,ps=false,steam=false,priority=false}:{achievement:Achievement;ps?:boolean;steam?:boolean;priority?:boolean}){
  const rare=a.rarity!==null&&a.rarity<10;
  const tier=achievementRarityTier(a.rarity);
  const frameClass='achievement-image ah-rarity-'+tier+(tier!=='common'?' ah-rarity-gold':'')+(steam?' steam-achievement-image':'');
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>setAttempt(0),[a.id,a.image,a.cachedImage]);
  const images=[a.cachedImage,a.image].filter((url,index,all):url is string=>!!url&&all.indexOf(url)===index);
  const image=images[attempt];
  return <article className={'achievement '+(!a.unlocked?'locked':'')} data-achievement-id={a.id} data-frame-tier={tier}>
    <span className={frameClass}><Trophy size={24}/>{image&&<img src={image} alt="" width={ps||steam?144:160} height={ps||steam?144:90} loading={steam&&priority?'eager':'lazy'} fetchPriority={steam&&priority?'high':undefined} decoding="async" onError={()=>setAttempt(n=>n+1)}/>}</span>
    <div className="achievement-copy">
      <div className="achievement-title-row"><h4>{a.name}</h4>{(a.points??0)>0&&<span className="achievement-points" aria-label={`${a.points} 玩家积分`}><GamerscoreIcon size={14}/><span>{a.points}</span></span>}</div>
      <div className="achievement-description-row">
        {a.description&&<p className="achievement-description">{a.description}</p>}
        {a.rarity!==null?<span className={'achievement-rarity'+(rare?' rare':'')} data-rarity-tier={rare?'rare':'common'} aria-label={`${rare?'稀有成就，':''}稀有度 ${a.rarity}%`}>{ps?<PlayStationTrophy type={a.trophyType}/>:<AchievementRarityIcon rarity={a.rarity} size={16} commonSize={15}/>}{a.rarity}%</span>:<span className="achievement-rarity unknown" aria-label="稀有度暂缺">{ps?<PlayStationTrophy type={a.trophyType}/>:<AchievementRarityIcon rarity={null} size={15}/>}—</span>}
      </div>
      <div className="achievement-status-row">
        <small className={'achievement-unlock'+(a.unlocked?' unlocked':'')}>
          {a.unlocked?<Check size={14} aria-hidden="true"/>:<Lock size={14} aria-hidden="true"/>}
          {a.unlocked?<span><span>已解锁 · </span>{(a.unlockedDates?.length?a.unlockedDates:a.unlockedAt?[a.unlockedAt]:[]).map((value,index)=><span key={value}>{index>0?' · ':''}<time dateTime={value}>{new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}</time></span>)}</span>:<span>未解锁</span>}
        </small>
        {!a.unlocked&&a.progressPercent!==undefined&&<span className="achievement-progress-value">{a.progressPercent}%</span>}
      </div>
      {!a.unlocked&&a.progressPercent!==undefined&&
        <div className="achievement-progress-track" role="progressbar" aria-label="成就完成进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.progressPercent}>
          <span style={{width:a.progressPercent+'%'}}/>
        </div>}
    </div>
  </article>;
}
const tones=new Map<string,{light:string;dark:string}>();
function tintCover(img:HTMLImageElement,body:HTMLElement){
  const key=img.currentSrc||img.src;
  if(!tones.has(key)){
    try{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=32;
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.drawImage(img,0,0,32,32);
      const data=ctx.getImageData(0,0,32,32).data;
      const bins=Array<number>(24).fill(0);
      const accents=Array<number>(24).fill(0);
      for(let i=0;i<data.length;i+=4){
        const r=data[i],g=data[i+1],b=data[i+2];
        const delta=Math.max(r,g,b)-Math.min(r,g,b);
        if(delta<12||data[i+3]<128)continue;
        const angle=Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b);
        const index=(24+Math.round(angle*12/Math.PI))%24;
        if(delta>=22)bins[index]+=Math.sqrt(delta);
        const saturation=delta/Math.max(r,g,b);
        const warm=index>=1&&index<=3;
        accents[index]+=delta*(0.25+0.75*saturation)*(warm?0.55:1);
      }
      const peak=Math.max(...bins);
      const weights=accents.map((v,i)=>v+0.4*(accents[(i+23)%24]+accents[(i+1)%24]));
      const strongest=Math.max(...weights);
      const light=peak>150?String(bins.indexOf(peak)*15):'';
      // Map the RGB hue wheel to perceptual hue angles, keeping blue distinct from violet.
      const angles=[25,37,57,82,108,122,132,139,143,148,155,171,195,221,250,262,269,282,294,311,328,342,356,12];
      const bin=weights.indexOf(strongest);
      const cool=bin>=11&&bin<=19;
      const dark=strongest<180?'':CSS.supports('color','oklch(32% 0.05 250)')
        ?'oklch('+(cool?'34% 0.064 ':'31% 0.052 ')+angles[bin]+')'
        :'hsl('+bin*15+' 40% 21%)';
      tones.set(key,{light,dark});
    }catch{tones.set(key,{light:'',dark:''})}
  }
  const hue=tones.get(key);
  if(hue?.light)body.style.setProperty('--cover-tone','hsl('+hue.light+' var(--tone-sl))');
  else body.style.removeProperty('--cover-tone');
  if(hue?.dark)body.style.setProperty('--dark-cover',hue.dark);
  else body.style.removeProperty('--dark-cover');
}

export function GameDetail({game,onClose,onOpenMythic,titleFoil,detailPageLab=false,previewScore}:{previewScore?:number|null;game:Game;onClose:()=>void;onOpenMythic?:()=>void;titleFoil?:'satin'|'ember';detailPageLab?:boolean}){
  // Verified base/DLC memberships are the only source of truth for the category tabs.
  // A title with just one group or unverified grouping has no tabs at all.
  const groups=game.groupStatus==='verified'?game.groups||[]:[];
  const base=groups.find(group=>group.kind==='base');
  const addOns=groups.filter(group=>group.kind!=='base');
  const categorized=!!base&&addOns.length>0;
  const [order,setOrder]=useState<AchievementSort>('date-desc');
  const [unlockFilter,setUnlockFilter]=useState<AchievementUnlockFilter>('all');
  const [category,setCategory]=useState<'all'|'base'|'dlc'>('all');
  const [achievementView,setAchievementView]=useState<'list'|'wall'>('list');
  const [view,setView]=useState<'detail'|'journey'>('detail');
  const scrollRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const body=scrollRef.current;
    if(!body)return;
    const refresh=()=>{
      const img=body.querySelector<HTMLImageElement>('.detail-cover img.cover-artwork');
      if(img?.naturalWidth)tintCover(img,body);
    };
    refresh();
    body.addEventListener('load',refresh,true);
    const summary=body.querySelector<HTMLElement>('.detail-summary');
    const measure=()=>{
      if(!summary||!summary.offsetHeight)return;
      const top=summary.getBoundingClientRect().top-body.getBoundingClientRect().top+body.scrollTop;
      body.style.setProperty('--summary-y',Math.round(top+summary.offsetHeight/2)+'px');
    };
    const observer=new ResizeObserver(measure);
    body.querySelectorAll('.detail-cover,.detail-heading,.detail-summary').forEach(el=>observer.observe(el));
    measure();
    return ()=>{observer.disconnect();body.style.removeProperty('--summary-y');body.removeEventListener('load',refresh,true);body.style.removeProperty('--cover-tone');body.style.removeProperty('--dark-cover')};
  },[game.id]);
  const scrollHistory=useRef({detail:0,journey:0});
  const viewId=useId();
  useLayoutEffect(()=>{if(scrollRef.current)scrollRef.current.scrollTop=scrollHistory.current[view];},[view]);
  function changeView(next:'detail'|'journey'){
    if(next===view)return;
    scrollHistory.current[view]=scrollRef.current?.scrollTop??0;
    setView(next);
  }
  function changeUnlockFilter(next:AchievementUnlockFilter){
    if(next==='locked'&&order.startsWith('date'))setOrder('rarity-asc');
    setUnlockFilter(next);
  }
  const selectedCategory=categorized?category:'all';
  const selectedGroups=selectedCategory==='base'?base?[base]:[]:selectedCategory==='dlc'?addOns:groups;
  const categoryAchievements=useMemo(()=>{
    const source=game.achievements||[];
    if(!categorized||selectedCategory==='all')return source;
    const ids=new Set((game.groups||[]).filter(group=>selectedCategory==='base'?group.kind==='base':group.kind!=='base').flatMap(group=>group.achievementIds));
    return source.filter(achievement=>ids.has(achievement.id));
  },[game.achievements,game.groups,categorized,selectedCategory]);
  const achievements=useMemo(()=>sortAchievements(filterAchievements(categoryAchievements,unlockFilter),order),[categoryAchievements,unlockFilter,order]);
  const earned=selectedCategory==='all'?game.earned:selectedGroups.reduce((sum,g)=>sum+g.earned,0);
  const total=selectedCategory==='all'?game.total:selectedGroups.reduce((sum,g)=>sum+g.total,0);
  const ps=isPlayStationGame(game),steam=game.platform==='steam'||game.id.startsWith('steam:');
  const hasFullBadge=steam?completion(game).full:completion(game).mythic;
 const awards=game.achievements??[];
 const rareAwards=steam?awards.filter(a=>a.rarity!=null&&a.rarity>=0&&a.rarity<10):[];
 const recent=game.steamRecentMinutes??0;
 const medals=[['gold','金'],['silver','银'],['bronze','铜']] as const;
 const categories=[{id:'all',name:ps?'全部奖杯':'全部成就'},{id:'base',name:ps?'本体奖杯':'本体成就'},{id:'dlc',name:ps?'DLC奖杯':'DLC成就'}] as const;
  const numberFormat=(value:number)=>value.toLocaleString('zh-CN');
  return <Modal title={game.name+' · 游戏详情'} onClose={onClose} className={'game-detail tint-lab'+(ps?' playstation-detail':'')+(steam?' steam-detail':'')}
    detailPageLab={detailPageLab}
    bodyRef={scrollRef}
    toolbarContent={GAME_JOURNEY_ENABLED?<div className="journey-view-switch" role="group" aria-label="详情页面切换">
      <button type="button" aria-pressed={view==='detail'} onClick={()=>changeView('detail')}>游戏详情</button>
      <button type="button" aria-pressed={view==='journey'} onClick={()=>changeView('journey')}>游戏历程</button>
    </div>:undefined}>
    <section className="game-detail-content" id={viewId+'-detail'} hidden={view!=='detail'}>
    <GameCover game={game} wide posterButton={hasFullBadge&&onOpenMythic?
      <button type="button" className="cover-poster" onClick={onOpenMythic}
       aria-label={`打开 ${game.name} 的${steam?'Perfect Game':ps?'Platinum':'Mythic'}纪念卡`}/>:null}/>
    <div className="detail-heading" data-title-foil={completion(game).mythic?titleFoil:undefined} data-apex={completion(game).apexVisual?"true":undefined}><h2>{game.name+'\u00a0'}<PlatformTitleMark game={game}/></h2></div>
    <div className="detail-summary">
      <div className="detail-metrics" aria-label="游戏统计">
        <span className="detail-stat detail-playtime"><Clock3 size={16} aria-hidden="true"/><span>{hours(game.minutes)}</span></span>
        <span className="detail-stat detail-achievements" aria-label={`已解锁 ${game.earned} / ${game.total} 成就`}><Trophy size={16} aria-hidden="true"/><span>{steam&&game.steamAchievementStatus==='unknown'?'—':game.earned+'/'+game.total}</span></span>
        {!ps&&!steam&&<span className="detail-stat detail-gamerscore" aria-label={`已获得 ${numberFormat(game.score)} / ${numberFormat(game.maxScore)} 玩家积分`}><GamerscoreIcon size={16}/><span>{numberFormat(game.score)}/{numberFormat(game.maxScore)}</span></span>}
        {ps&&awards.some(a=>a.trophyType)&&<span className="ps-medals">{medals.map(([tier,label])=>{
          const count=awards.filter(a=>a.unlocked&&a.trophyType===tier).length;
          return <span key={tier} data-medal={tier} aria-label={label+'杯 '+count} title={label+'杯'}>{count}</span>;
        })}</span>}
        {steam&&(rareAwards.length?
          <span className="detail-stat steam-rares" title="稀有成就（全球解锁率低于 10%）"><AchievementRarityIcon rarity={1} size={15} commonSize={15}/><span>{rareAwards.filter(a=>a.unlocked).length}/{rareAwards.length}</span></span>:
          recent>0&&recent<(game.minutes??0)?
          <span className="detail-stat" title="近14天游玩时长">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="近14天">
              <rect x="2" y="4" width="20" height="18" rx="3"/><path d="M7 2v4m10-4v4M2 9h20M6 14l2-2v7m9 0v-7l-5 5h7"/>
            </svg>
            <span>{recent<6?recent+' 分钟':hours(recent)}</span>
          </span>:game.lastPlayed?
          <span className="detail-stat" title="最后游玩"><CalendarDays size={15} aria-label="最后游玩" role="img"/><time dateTime={game.lastPlayed}>{date(game.lastPlayed)}</time></span>:null)}
      </div>
      <ScorePreview detail score={previewScore}/>

    </div>
    {!!game.achievements?.length&&<div>
      {categorized&&<div className="achievement-tabs" role="tablist" aria-label="成就分类">
        {categories.map(({id,name},i)=><button
          type="button" key={id} role="tab" className={'achievement-tab'+(selectedCategory===id?' active':'')}
          id={'achievement-tab-'+id} aria-controls="achievement-panel" aria-selected={selectedCategory===id} tabIndex={selectedCategory===id?0:-1}
          onClick={()=>setCategory(id)}
          onKeyDown={event=>{
            if(event.key!=='ArrowRight'&&event.key!=='ArrowLeft'&&event.key!=='Home'&&event.key!=='End')return;
            event.preventDefault();
            const next=event.key==='Home'?0:event.key==='End'?categories.length-1:(i+(event.key==='ArrowRight'?1:-1)+categories.length)%categories.length;
            setCategory(categories[next].id);
            (event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next])?.focus();
          }}
        >{name}</button>)}
      </div>}
      <section className="achievement-group detail-achievement-section" data-group-id={selectedCategory}>
        <div className="achievement-sort-row">
          <div className="achievement-sort-actions">
            <AchievementSortControl order={order} onChange={setOrder} lockedOnly={unlockFilter==='locked'}/>
            <AchievementUnlockFilterControl filter={unlockFilter} onChange={changeUnlockFilter}/>
            <button type="button" className={'achievement-view-toggle'+(achievementView==='wall'?' is-active':'')}
              aria-label="成就墙" aria-pressed={achievementView==='wall'} onClick={()=>setAchievementView(value=>value==='wall'?'list':'wall')}>
              <LayoutGrid size={17} aria-hidden="true"/><span>成就墙</span>
            </button>
          </div>
          <div className="achievement-progress-actions">
           <span className="achievement-filter-count" aria-live="polite">{total?Math.floor(earned*100/total)+"%":earned+"/"+total}</span>
          </div>
        </div>
        <Progress earned={earned} total={total} complete={earned===total&&total>0} label="当前成就分类完成度"/>
        <div className={achievementView==='wall'?'achievement-wall-panel':'achievement-list'} id="achievement-panel" data-view={achievementView} data-unlock-filter={unlockFilter} role={categorized?'tabpanel':undefined} aria-labelledby={categorized?'achievement-tab-'+selectedCategory:undefined}>
          {achievementView==='wall'?<AchievementWall renderItem={a=><AchievementItem key={a.id} achievement={a} ps={ps} steam={steam} priority/>} key={selectedCategory} game={game} achievements={categoryAchievements} category={selectedCategory}/>:<>
            {achievements.map((a,index)=><AchievementItem key={a.id} achievement={a} ps={ps} steam={steam} priority={index<6}/>)}
            {!achievements.length&&<p className="achievement-filter-empty">当前筛选条件下没有成就。</p>}
          </>}
        </div>
      </section>
    </div>}
    {!game.achievements?.length&&<div className="empty"><Trophy/><h3>成就明细尚未同步</h3><p>下一次同步成功后将在这里展示。</p></div>}
    </section>
    {GAME_JOURNEY_ENABLED&&<section className="game-journey-content" id={viewId+'-journey'} hidden={view!=='journey'}>
      <GameJourney game={game} cover={<GameCover game={game}/>} bodyRef={scrollRef}/>
    </section>}
  </Modal>;
}
