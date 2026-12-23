import {useEffect,useMemo,useRef,useState,useId,type CSSProperties,type ReactNode} from 'react';
import {ChevronLeft,ChevronRight,CircleUserRound,Sparkles,X} from 'lucide-react';
import type {Profile,Achievement} from '../data';
import {isSteamGame} from '../data';
import {completion} from '../completion';
import type {MythicPoster} from '../mythic-posters';
import {posterLocalDate} from '../mythic-posters';
import {isPlayStationGame} from '../playstation';
import {PlayStationTrophy} from './playstation-art';
import {PlayStationMark,SteamMark} from './platform-mark';
import {SteamPerfectGameArt} from './steam-perfect-game';
import {MythicBadgeArt} from './mythic-badge';
import {XboxBrandMark} from './xbox-brand-mark';
import {mythicAvatar,mythicImageAlreadyDecoded,mythicTitleFoil,useMythicRotationDay,warmMythicFonts,warmMythicImage,warmMythicPoster} from '../mythic-assets';
import {useMythicFallback} from '../mythic-fallback';
import {mythicBackdropCandidates,mythicCoverCandidates} from '../mythic-assets';
import {MythicOpeningFireworks} from './mythic-fireworks';

const GOLD='#e6c47b';
function useDecodedArt(url:string|undefined){
 // Do not flash a placeholder on every reopen when the image was already
 // decoded by the dashboard's warmup or a previous visit.
 const [ready,setReady]=useState(()=>mythicImageAlreadyDecoded(url));
 useEffect(()=>{
  let active=true;
  setReady(mythicImageAlreadyDecoded(url));
  if(url)void warmMythicImage(url).then(ok=>{if(active)setReady(ok);});
  return()=>{active=false;};
 },[url]);
 return [ready,()=>setReady(true)] as const;
}
function MythicEmblem({className='',apex=false}:{className?:string;apex?:boolean}){
 const gold=useId(),green=useId(),sprig=useId();
 return <span className={'mythic-poster-emblem '+className} aria-label={apex?'Mythic 徽章 · 全成就金色版':'Mythic 徽章'}>
  <MythicBadgeArt/>
  {apex&&<>
   <span className="apex-medal-center" aria-hidden="true"><MythicBadgeArt/></span>
   <svg className="apex-medal-laurel" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
     <linearGradient id={gold} x1="0" y1="0" x2=".25" y2="1"><stop stopColor="#fff3c4"/><stop offset=".43" stopColor="#e5bb68"/><stop offset=".56" stopColor="#986629"/><stop offset="1" stopColor="#f5d99a"/></linearGradient>
     <linearGradient id={green} x1="0" y1="0" x2=".25" y2="1"><stop stopColor="#e8fae7"/><stop offset=".48" stopColor="#abd3bb"/><stop offset=".55" stopColor="#578d72"/><stop offset="1" stopColor="#d6efdf"/></linearGradient>
    </defs>
    <g stroke="#dcba78" strokeWidth=".45">
     <g id={sprig}>
      <path d="M47 91Q18 88 10 60Q9 54 10 48" stroke={`url(#${gold})`} strokeWidth="1.5" fill="none"/>
      <path d="M14 66Q4 61 5 50Q14 55 14 66Z M25 80Q11 81 7 72Q18 71 25 80Z M39 89Q26 95 20 87Q31 83 39 89Z" fill={`url(#${gold})`}/>
      <path d="M20 76Q18 64 24 60Q30 71 20 76Z M32 85Q31 73 37 70Q43 81 32 85Z" fill={`url(#${green})`}/>
      <path d="M13 61Q14 49 20 45Q25 56 13 61Z M28 83Q17 88 12 82Q22 77 28 83Z" fill={`url(#${gold})`}/>
     </g>
     <use href={`#${sprig}`} transform="translate(100 0) scale(-1 1)"/>
    </g>
   </svg>
  </>}
 </span>;
}
function MomentArt({achievement,active}:{achievement:Achievement|null;active:boolean}){
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[achievement?.id]);
 const image=achievement?.cachedImage||achievement?.image;
 const [ready,onLoaded]=useDecodedArt(image);
 return <span className="mythic-poster-achievement-art">
  <Sparkles size={25} strokeWidth={1.3} aria-hidden="true"/>
  {image&&!failed&&<img src={image} alt="" loading={active?'eager':'lazy'} decoding="async"
   className={ready?'is-loaded':''} onLoad={onLoaded} onError={()=>setFailed(true)}/>}
 </span>;
}
function OrnateBorder(){
 return <svg className="mythic-poster-ornament" viewBox="0 0 420 748" preserveAspectRatio="none" aria-hidden="true">
  <rect x="4" y="4" width="412" height="740" rx="22" stroke="#dcc084" strokeOpacity=".95" fill="none" strokeWidth="1.1"/>
  <rect x="12" y="12" width="396" height="724" rx="17" stroke="#e2c383" strokeOpacity=".42" fill="none" strokeWidth=".7"/>
  <path d="M25 87V48Q25 26 47 26H92 M395 87V48Q395 26 373 26H328
           M25 661V700Q25 722 47 722H92 M395 661V700Q395 722 373 722H328"
   fill="none" stroke="#d8b374" strokeWidth="1.15" strokeOpacity=".78"/>
  <path d="M22 374h21M377 374h21M210 9l5 6-5 6-5-6zM210 739l5-6-5-6-5 6z
           M7 374l7-4 7 4-7 4zM413 374l-7-4-7 4 7 4z"
   fill="#e9cb8b" stroke="#e9cb8b" strokeWidth=".75"/>
  {Array.from({length:12},(_,i)=><g key={i} fill="#d6b777" opacity=".58">
   <path d={`M${41+i*31} 14l2.6 2.6-2.6 2.6-2.6-2.6z`}/>
   <path d={`M${41+i*31} 734l2.6-2.6-2.6-2.6-2.6 2.6z`}/>
  </g>)}
  <g fill="#f0d9a2">
   <path d="M25 25l6-6 6 6-6 6zM395 25l6-6 6 6-6 6zM25 723l6-6 6 6-6 6zM395 723l6-6 6 6-6 6z"/>
  </g>
 </svg>;
}
export function MythicPosterCard({entry,profile,index,total,active,opening,fontReady,rotationDay,momentLayout='original',backgroundEffect}:{
 entry:MythicPoster;profile:Profile;index:number;total:number;active:boolean;opening:boolean;fontReady:boolean;rotationDay:number;
 momentLayout?:'original'|'one'|'two';backgroundEffect?:ReactNode;
}){
 const {game,firstAt,mythicAt,firstAchievement,lastBaseAchievement,daysToMythic,baseTotal}=entry;
 const first=posterLocalDate(firstAt),finish=posterLocalDate(mythicAt),apexDate=posterLocalDate(entry.apexAt);
 const state=completion(game),steam=isSteamGame(game),apex=state.apexVisual&&!steam,ps=isPlayStationGame(game);
 const completionDays=state.full?entry.daysToFull:daysToMythic;
 // Rotate AU Store Screenshots daily, preserving their original catalog order.
 // Older snapshots and titles without screenshots may fall back to wide Store art.
 // Never stretch a square library cover into this area.
 const screenshot=game.posterImagePurpose==='Screenshot';
 const [background,backdropReady]=useMythicFallback(mythicBackdropCandidates(game,rotationDay));
 const [previewBackground,previewReady]=useMythicFallback(mythicBackdropCandidates(game,rotationDay,true));
 const [cover,coverReady]=useMythicFallback(mythicCoverCandidates(game));
 const avatar=steam?undefined:mythicAvatar(profile);
  const [avatarReady,onAvatarLoaded]=useDecodedArt(avatar);
 return <article className={'mythic-poster'+(active?' is-active':'')+(opening?' is-opening':'')+(!fontReady?' is-type-loading':'')} data-poster-game={game.id} data-platform={steam?'steam':ps?'playstation':undefined} data-apex={apex?'true':undefined}
  aria-label={game.name+(steam?' Perfect Game':ps?' Platinum':' Mythic')+' 纪念卡'}>
  {previewBackground&&previewBackground!==background&&
   <div className={'mythic-poster-backdrop-preview'+(previewReady?' is-loaded':'')+(backdropReady?' is-replaced':'')}
    data-art-tier="preview" style={{backgroundImage:`url("${previewBackground.replaceAll('"','%22')}")`}}/>}
  <div className={'mythic-poster-backdrop'+(background?' has-promotional-art':'')+(backdropReady?' is-loaded':'')}
   data-art-source={steam?'steam-library-portrait':screenshot&&game.posterImage?'store-screenshot':game.posterImage?'store-poster':background?'store-hero':'no-promotional-art'}
   data-art-tier="full"
   style={background?{backgroundImage:`url("${background.replaceAll('"','%22')}")`}:undefined}/>
  <div className="mythic-poster-backdrop-shade"/>
  {backgroundEffect}
  <OrnateBorder/>
  <div className="mythic-poster-stars" aria-hidden="true">
   {Array.from({length:15},(_,i)=><span key={i} style={{'--i':i,left:`${12+(i*37)%74}%`,top:`${7+(i*31)%78}%`} as CSSProperties}>✦</span>)}
  </div>
  <header className="mythic-poster-caption"><span>{steam?'PERFECT GAME':ps?'PLATINUM':'MYTHIC'}</span><span>NO. {String(total-index).padStart(3,'0')}</span></header>
  <div className="mythic-poster-portrait">
   <Sparkles className="mythic-poster-image-placeholder" size={54} color={GOLD}/>
   {cover&&<img src={cover} alt="" width={256} height={256} loading={active?'eager':'lazy'}
    fetchPriority={active?'high':'auto'} decoding="async" className={coverReady?'is-loaded':''}
    />}
  </div>
  {steam?<span className="mythic-poster-emblem steam-poster-emblem"><SteamPerfectGameArt/></span>:ps?<span className="mythic-poster-emblem ps-poster-emblem"><PlayStationTrophy type="platinum"/></span>:<MythicEmblem apex={apex}/>}
  <div className="mythic-poster-congratulations">
   <span className="mythic-poster-gold-line">✧</span>
   <strong>恭喜 <span>{steam?'PERFECT GAME':ps?'PLATINUM':'MYTHIC'}</span></strong>
   <span className="mythic-poster-gold-line">✧</span>
  </div>
  <h2 className="mythic-poster-title" title={game.name}>{game.name}</h2>
  <div className="mythic-poster-player">
   {steam?<span className="mythic-poster-avatar-frame steam-player-mark"><SteamMark/></span>:avatar?<span className="mythic-poster-avatar-frame">
    <CircleUserRound size={24} color={GOLD} aria-hidden="true"/>
    <img src={avatar} alt="" className={'mythic-poster-avatar'+(avatarReady?' is-loaded':'')}
     width={36} height={36} loading="eager" fetchPriority="high" decoding="async"
     onLoad={onAvatarLoaded}/>
   </span>:<CircleUserRound size={33} color={GOLD} aria-hidden="true"/>}
   <strong>{steam?'Steam 玩家':profile.gamertag||'Xbox 玩家'}</strong>
  </div>
  <div className="mythic-poster-achievement-pair" data-moments={apex?3:2}>
   <div className="mythic-poster-achievement">
    <MomentArt achievement={firstAchievement} active={active}/>
    <small>{ps?'首项奖杯':'首项成就'}</small>
    {momentLayout==='original'?<><b>{first.date}</b><span>{first.time}</span></>:<>
     <strong className="mythic-poster-achievement-name" title={firstAchievement?.name||'名称暂缺'}>{firstAchievement?.name||'名称暂缺'}</strong>
     <span className="mythic-poster-achievement-datetime"><span className="mythic-poster-achievement-date">{first.date}</span><span className="mythic-poster-achievement-separator">·</span><span className="mythic-poster-achievement-time">{first.time}</span></span>
    </>}
   </div>
   <span className="mythic-poster-bridge" aria-hidden="true">✦</span>
   <div className="mythic-poster-achievement">
    <MomentArt achievement={lastBaseAchievement} active={active}/>
    <small>{steam?'Perfect Game 达成':ps?'白金达成':'Mythic 达成'}</small>
    {momentLayout==='original'?<><b>{finish.date}</b><span>{finish.time}</span></>:<>
     <strong className="mythic-poster-achievement-name" title={lastBaseAchievement?.name||'名称暂缺'}>{lastBaseAchievement?.name||'名称暂缺'}</strong>
     <span className="mythic-poster-achievement-datetime"><span className="mythic-poster-achievement-date">{finish.date}</span><span className="mythic-poster-achievement-separator">·</span><span className="mythic-poster-achievement-time">{finish.time}</span></span>
    </>}
   </div>
   {apex&&<>
    <span className="mythic-poster-bridge" aria-hidden="true">✦</span>
    <div className="mythic-poster-achievement apex-moment">
     <MomentArt achievement={entry.lastFullAchievement} active={active}/>
     <small>全成就达成</small>
     {momentLayout==='original'?<><b>{apexDate.date}</b><span>{apexDate.time}</span></>:<>
      <strong className="mythic-poster-achievement-name" title={entry.lastFullAchievement?.name||'名称暂缺'}>{entry.lastFullAchievement?.name||'名称暂缺'}</strong>
      <span className="mythic-poster-achievement-datetime"><span className="mythic-poster-achievement-date">{apexDate.date}</span><span className="mythic-poster-achievement-separator">·</span><span className="mythic-poster-achievement-time">{apexDate.time}</span></span>
     </>}
    </div>
   </>}
  </div>
  <div className="mythic-poster-stats" data-stats={entry.dlcTotal===null?3:4}>
   <div><strong>{game.minutes===null?'—':(game.minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})}</strong><small>小时</small><span>累计游玩</span></div>
   <div><strong>{completionDays===null?'—':completionDays}</strong><small>天</small><span>累计跨越</span></div>
   <div><strong>{baseTotal}</strong><small>个</small><span>{steam?(game.groupStatus==='verified'?'本体成就数':'总成就数'):ps?'本体奖杯数':'本体成就数'}</span></div>
   {entry.dlcTotal!==null&&<div><strong>{entry.dlcTotal}</strong><small>个</small><span>{steam?'DLC/更新成就数':ps?'DLC奖杯数':'DLC成就数'}</span></div>}
  </div>
  <div className="mythic-poster-footer" role="note">
   <span className="mythic-poster-brand">{steam?<SteamMark className="mythic-steam-mark"/>:ps?<PlayStationMark className="mythic-ps-mark"/>:<XboxBrandMark/>}<span>GameTime</span></span>
  </div>
  {!steam&&<div className="mythic-poster-gamepad" aria-hidden="true">
   {(ps?['△','○','×','□']:['A','B','X','Y']).map(s=><span key={s}>{s}</span>)}
  </div>}
  {!fontReady&&<div className="mythic-poster-type-placeholder" aria-hidden="true"><i/><i/></div>}
  <div className="mythic-poster-shimmer" aria-hidden="true"/>
  {opening&&<div className="mythic-poster-opening-glint" aria-hidden="true"/>}
 </article>;
}

export function MythicPosterWall({posters,profile,initialGameId,allowNavigation=false,onClose,previewToolbar,previewStyle,previewKind='font',previewVariant,previewPaused=false,previewLabel,previewMomentLayout='original',previewMomentFont='c'}:{
 posters:MythicPoster[];profile:Profile;initialGameId?:string|null;
 allowNavigation?:boolean;onClose:()=>void;
 /** Optional typography lab, never enabled by ordinary collectible views. */
 previewToolbar?:ReactNode;previewStyle?:CSSProperties;
 previewKind?:'font'|'gold'|'moment';previewVariant?:string;previewPaused?:boolean;previewLabel?:string;
 previewMomentLayout?:'original'|'one'|'two';previewMomentFont?:'a'|'b'|'c';
}){
 // Selecting a card in the cabinet chooses the initial index, not single-card
 // mode; the game-detail shortcut still opens only its own collectible.
 const single=!allowNavigation&&initialGameId!==null&&initialGameId!==undefined;
 const initial=Math.max(0,posters.findIndex(p=>p.game.id===initialGameId));
 const [index,setIndex]=useState(initial);
 const rotationDay=useMythicRotationDay();
 const [fontReady,setFontReady]=useState(false);
 useEffect(()=>{
  let mounted=true;
  void warmMythicFonts().then(()=>{if(mounted)setFontReady(true);});
  return()=>{mounted=false;};
 },[]);
 useEffect(()=>{
  for(let i=Math.max(0,index-1);i<=Math.min(posters.length-1,index+1);i++)
   warmMythicPoster(posters[i],profile,true);
 },[index,posters,profile,rotationDay]);
 const [celebrate,setCelebrate]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const touchStart=useRef<{x:number;y:number}|null>(null);
 const dismiss=useRef(onClose);dismiss.current=onClose;
 useEffect(()=>{
  const previous=document.body.style.overflow,focused=document.activeElement as HTMLElement|null;
  document.body.style.overflow='hidden';
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();dismiss.current();}
   if(!single&&event.key==='ArrowLeft'){event.preventDefault();setCelebrate(false);setIndex(i=>Math.max(0,i-1));}
   if(!single&&event.key==='ArrowRight'){event.preventDefault();setCelebrate(false);setIndex(i=>Math.min(posters.length-1,i+1));}
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);document.body.style.overflow=previous;focused?.focus({preventScroll:true});};
 },[posters.length,single]);
 useEffect(()=>{
  if(!celebrate||!fontReady)return;
  const timeout=window.setTimeout(()=>setCelebrate(false),4200);
  return()=>window.clearTimeout(timeout);
 },[celebrate,fontReady]);
 // Once the first card is left, the celebration does not replay on any swipe.
 useEffect(()=>{if(index!==initial)setCelebrate(false);},[index,initial]);
 const visiblePosters=useMemo(()=>posters.map((entry,i)=>({entry,i,visible:single?i===initial:Math.abs(i-index)<=1}))
  .filter(item=>!single||item.visible),[posters,index,initial,single]);
 function onTouchEnd(event:React.TouchEvent){
  if(single)return;
  const start=touchStart.current;touchStart.current=null;
  if(!start||event.changedTouches.length!==1)return;
  const dx=event.changedTouches[0].clientX-start.x;
  const dy=event.changedTouches[0].clientY-start.y;
  if(Math.abs(dx)<50||Math.abs(dx)<Math.abs(dy)*1.2)return;
  setCelebrate(false);
  setIndex(i=>Math.max(0,Math.min(posters.length-1,i+(dx<0?1:-1))));
 }
 return <div className="mythic-wall-overlay" role="dialog" aria-modal="true"
  data-font-demo={previewToolbar&&previewKind==='font'?'true':undefined}
  data-gold-demo={previewToolbar&&previewKind==='gold'?'true':undefined}
  data-moment-demo={previewToolbar&&previewKind==='moment'?'true':undefined}
  data-moment-layout={previewKind==='moment'?previewMomentLayout:undefined}
   data-moment-font={previewKind==='moment'?previewMomentFont:undefined}
  data-gold-effect={previewKind==='gold'?previewVariant:undefined}
  data-gold-paused={previewKind==='gold'&&previewPaused?'true':undefined}
  data-title-foil={previewToolbar&&previewKind!=='moment'?undefined:mythicTitleFoil(rotationDay)}
  style={previewStyle}
  aria-label={single?'Mythic纪念卡':'Mythic纪念墙'} data-display-mode={single?'single':'wall'}
  data-entry={allowNavigation?'showcase':single?'detail':'legacy'} data-transition="idle">
  <header className="mythic-wall-header">
   <div><strong>{previewToolbar?(previewLabel||'Mythic 字体对比'):single?(posters[initial]?.kind==='perfect'?'Steam Perfect Game 纪念卡':'Mythic纪念卡'):allowNavigation?'Mythic纪念卡':'Mythic纪念墙'}</strong></div>
   {!single&&<span className="mythic-wall-counter" aria-live="polite">{index+1} / {posters.length}</span>}
   <button type="button" className="mythic-wall-close" onClick={onClose} aria-label={previewToolbar?(previewKind==='gold'?'关闭鎏金预览':previewKind==='moment'?'关闭成就布局预览':'关闭字体预览'):allowNavigation?'返回展示柜':single?'关闭Mythic纪念卡':'关闭Mythic纪念墙'}><X size={20}/></button>
  </header>
  {previewToolbar&&<div className="mythic-font-demo-toolbar">{previewToolbar}</div>}
  <div className="mythic-wall-viewport" onTouchStart={e=>{
   if(!single&&e.touches.length===1)touchStart.current={x:e.touches[0].clientX,y:e.touches[0].clientY};
  }} onTouchEnd={onTouchEnd} onTouchCancel={()=>touchStart.current=null}>
   <div className="mythic-wall-track" style={{transform:single?'none':`translate3d(-${index*100}%,0,0)`}}>
    {visiblePosters.map(({entry,i,visible})=><div className="mythic-wall-slide" key={entry.game.id}
     aria-hidden={index!==i}>
     {visible&&<MythicPosterCard entry={entry} profile={profile} index={i} total={posters.length}
      active={i===index} opening={i===initial&&celebrate&&fontReady} fontReady={fontReady} rotationDay={rotationDay}
      momentLayout={previewKind==='moment'?previewMomentLayout:'two'}/>} 
    </div>)}
   </div>
  </div>
  {previewToolbar?<nav className="mythic-wall-controls" aria-label="切换Mythic纪念卡">
   <button type="button" onClick={()=>{setCelebrate(false);setIndex(i=>Math.max(0,i-1));}} disabled={index===0} aria-label="上一张Mythic纪念卡"><ChevronLeft size={22}/></button>
   <span>左右滑动，回顾每一次 Mythic</span>
   <button type="button" onClick={()=>{setCelebrate(false);setIndex(i=>Math.min(posters.length-1,i+1));}}
    disabled={index===posters.length-1} aria-label="下一张Mythic纪念卡"><ChevronRight size={22}/></button>
  </nav>:<div className="mythic-wall-bottom-spacer" aria-hidden="true"/>}
  {celebrate&&fontReady&&index===initial&&<MythicOpeningFireworks/>}
 </div>;
}
