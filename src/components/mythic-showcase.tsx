import {useEffect,useRef} from 'react';
import {ArrowLeft,ArrowUpRight,CircleUserRound,Diamond,Sparkles} from 'lucide-react';
import type {Profile} from '../data';
import {isSteamGame} from '../data';
import type {MythicPoster} from '../mythic-posters';
import {MYTHIC_BADGE_URL,posterLocalDate} from '../mythic-posters';
import {isPlayStationGame} from '../playstation';
import {PlayStationTrophy} from './playstation-art';
import {PlayStationMark,SteamMark} from './platform-mark';
import {SteamPerfectGameArt} from './steam-perfect-game';
import {XboxBrandMark} from './xbox-brand-mark';
import {mythicAvatar,mythicBackdropPreview,mythicCover,mythicBackdropCandidates,mythicCoverCandidates,prepareMythicPoster,useMythicRotationDay,warmMythicFonts} from '../mythic-assets';

function nextImage(img:HTMLImageElement,urls:string[]){const index=urls.findIndex(url=>new URL(url,document.baseURI).href===img.src);if(index>=0&&index+1<urls.length)img.src=urls[index+1];}
function CollectionPreview({entry,profile,index,total,rotationDay,onOpen,onPrefetch}:{
 entry:MythicPoster;profile:Profile;index:number;total:number;rotationDay:number;
 onOpen:()=>void;onPrefetch:()=>void;
}){
 const {game,firstAt,mythicAt,firstAchievement,lastBaseAchievement,daysToMythic,baseTotal}=entry;
 const ps=isPlayStationGame(game),steam=isSteamGame(game);
 const background=mythicBackdropPreview(game,rotationDay),cover=mythicCover(game),avatar=steam?undefined:mythicAvatar(profile);
 const first=posterLocalDate(firstAt),finish=posterLocalDate(mythicAt);
 const firstArt=firstAchievement?.cachedImage||firstAchievement?.image;
 const lastArt=lastBaseAchievement?.cachedImage||lastBaseAchievement?.image;
 return <button type="button" className="mythic-showcase-item" data-showcase-game={game.id} data-platform={steam?'steam':ps?'playstation':undefined}
  aria-label={`放大 ${game.name} 纪念卡`} onClick={onOpen}
  onPointerEnter={onPrefetch} onFocus={onPrefetch} onPointerDown={onPrefetch}>
  <div className="mythic-showcase-seat">
   <div className="mythic-showcase-poster">
    {background&&<img key={background} className="mythic-showcase-backdrop" src={background} alt="" loading="lazy" decoding="async" onError={e=>nextImage(e.currentTarget,mythicBackdropCandidates(game,rotationDay,true))}/> }
    <div className="mythic-showcase-shade" aria-hidden="true"/>
    <div className="mythic-showcase-engraving" aria-hidden="true"/>
    <div className="mythic-showcase-card-caption"><span>{steam?'PERFECT GAME':ps?'PLATINUM':'MYTHIC'}</span><span>NO. {String(total-index).padStart(3,'0')}</span></div>
    <div className="mythic-showcase-portrait">
     {cover?<img key={cover} src={cover} alt="" loading="lazy" decoding="async" width={256} height={256} onError={e=>nextImage(e.currentTarget,mythicCoverCandidates(game))}/>:
      <Diamond size={24} strokeWidth={1} aria-hidden="true"/>}
    </div>
    <span className="mythic-showcase-emblem">
     {steam?<SteamPerfectGameArt/>:ps?<PlayStationTrophy type="platinum"/>:<img src={MYTHIC_BADGE_URL} alt="" loading="lazy" decoding="async" width={360} height={360}/>}
    </span>
    <div className="mythic-showcase-greeting"><span>✧</span> 恭喜 {steam?'PERFECT GAME':ps?'PLATINUM':'MYTHIC'} <span>✧</span></div>
    <strong className="mythic-showcase-game-name" title={game.name}><span>{game.name}</span></strong>
    <div className="mythic-showcase-player">
     {steam?<span className="mythic-showcase-steam-player-mark"><SteamMark/></span>:avatar?<img src={avatar} alt="" width={26} height={26} loading="lazy" decoding="async"/>:
      <CircleUserRound aria-hidden="true" size={14}/>}
     <span>{steam?'Steam 玩家':profile.gamertag||'Xbox 玩家'}</span>
    </div>
    <div className="mythic-showcase-achievements">
     <div className="mythic-showcase-moment">
      <span className="mythic-showcase-achievement-art">{firstArt?
       <img src={firstArt} alt="" loading="lazy" decoding="async" width={48} height={48}/>:
       <Sparkles aria-hidden="true"/>}</span>
      <small>{ps?'首项奖杯':'首项成就'}</small>
      <b>{first.date}</b>
     </div>
     <span className="mythic-showcase-moment-separator" aria-hidden="true">✦</span>
     <div className="mythic-showcase-moment">
      <span className="mythic-showcase-achievement-art">{lastArt?
       <img src={lastArt} alt="" loading="lazy" decoding="async" width={48} height={48}/>:
       <Sparkles aria-hidden="true"/>}</span>
      <small>{steam?'Perfect Game 达成':ps?'白金达成':'Mythic 达成'}</small>
      <b>{finish.date}</b>
     </div>
    </div>
    <div className="mythic-showcase-stats">
     <span><b>{game.minutes===null?'—':(game.minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})}</b><small>小时</small></span>
     <span><b>{daysToMythic===null?'—':daysToMythic}</b><small>天</small></span>
     <span><b>{baseTotal}</b><small>{ps?'奖杯':'成就'}</small></span>
    </div>
    <div className="mythic-showcase-signature">{steam?<SteamMark className="mythic-steam-mark"/>:ps?<PlayStationMark className="mythic-ps-mark"/>:<XboxBrandMark/>}<span>GameTime</span></div>
   </div>
   <span className="mythic-showcase-seat-light" aria-hidden="true"/>
  </div>
  <span className="mythic-showcase-meta">
   <span className="mythic-showcase-meta-title" title={game.name}>{game.name}</span>
   <span className="mythic-showcase-meta-date">{steam?'Perfect Game':ps?'Platinum':'Mythic'} · {finish.date}</span>
   <ArrowUpRight aria-hidden="true" className="mythic-showcase-open-icon" size={18}/>
  </span>
 </button>;
}

/** A vertically scrolling, 3-column collectible gallery before the full-size poster carousel. */
export function MythicShowcase({posters,profile,onClose,onOpen}:{
 posters:MythicPoster[];profile:Profile;onClose:()=>void;onOpen:(gameId:string)=>void;
}){
 const screenRef=useRef<HTMLElement>(null);
 const rotationDay=useMythicRotationDay();
 useEffect(()=>{
  const before=document.body.style.overflow;
  document.body.style.overflow='hidden';
  return()=>{document.body.style.overflow=before;};
 },[]);
 // The idle queue warms every 480px preview without fetching all 70 HD
 // screenshots. Intentional hover/focus preloads that poster's HD artwork.
 useEffect(()=>{
  const root=screenRef.current;
  if(!root)return;
  let active=true;
  const byId=new Map(posters.map(p=>[p.game.id,p]));
  const requested=new Set<string>();
  let idleCursor=0,backgroundInFlight=0;
  const timers=new Set<number>();
  const later=(fn:()=>void,ms:number)=>{
   const timer=window.setTimeout(()=>{timers.delete(timer);fn();},ms);
   timers.add(timer);
  };
  void warmMythicFonts();
  const prefetch=(id:string):Promise<void>|null=>{
   if(requested.has(id))return null;
   const poster=byId.get(id);
   if(!poster)return null;
   requested.add(id);
   return prepareMythicPoster(poster,profile).then(()=>{
    if(active)root.querySelector<HTMLElement>(
     '.mythic-showcase-item[data-showcase-game="'+CSS.escape(id)+'"]'
    )?.setAttribute('data-poster-prepared','true');
   });
  };
  // The first visible row must always take priority over the idle queue.
  for(const poster of posters.slice(0,2))void prefetch(poster.game.id);
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries)
    if(entry.isIntersecting)void prefetch((entry.target as HTMLElement).dataset.showcaseGame||'');
  },{root,rootMargin:'400px 0px',threshold:0});
  root.querySelectorAll('.mythic-showcase-item').forEach(el=>observer.observe(el));
  // Gradually make *every* collectible warm if the page remains open. Visible
  // cards can still jump the queue when scrolling (through the observer).
  const fillBackground=()=>{
   if(!active)return;
   while(backgroundInFlight<2&&idleCursor<posters.length){
    const id=posters[idleCursor++].game.id;
    const job=prefetch(id);
    if(!job)continue;
    backgroundInFlight++;
    void job.finally(()=>{
     backgroundInFlight--;
     if(active)later(fillBackground,100);
    });
   }
  };
  later(fillBackground,700);
  return()=>{
   active=false;observer.disconnect();
   for(const timer of timers)window.clearTimeout(timer);
  };
 },[posters,profile,rotationDay]);
 return <section ref={screenRef} className="mythic-showcase-screen" aria-label="Mythic纪念墙展示柜" data-showcase="grid">
  <div className="mythic-showcase-inner">
   <div className="mythic-showcase-toolbar">
    <button type="button" className="mythic-showcase-back" onClick={onClose}>
     <ArrowLeft size={18} aria-hidden="true"/>返回游戏库
    </button>
    
   </div>
   <div className="mythic-showcase-hero">
    <div className="mythic-showcase-hero-copy">
     <h1>{[posters.some(p=>p.kind==='mythic')?'Mythic':null,posters.some(p=>p.kind==='platinum')?'Platinum':null,posters.some(p=>p.kind==='perfect')?'Perfect Game':null].filter(Boolean).join(' · ')} 纪念墙</h1>
     
    </div>
    <div className="mythic-showcase-counter">
     <span className="mythic-showcase-count">{String(posters.length).padStart(2,'0')}</span><span className="mythic-showcase-unit">张</span>
    </div>
   </div>
   <div className="mythic-showcase-rule" aria-hidden="true"/>
   <div className="mythic-showcase-section-heading">
    <strong>✦ <span>我的纪念卡</span></strong>
    
   </div>
   <div className="mythic-showcase-grid">
    {posters.map((entry,index)=><CollectionPreview key={entry.game.id}
     entry={entry} profile={profile} index={index} total={posters.length} rotationDay={rotationDay}
     onOpen={()=>onOpen(entry.game.id)}
     onPrefetch={()=>{void prepareMythicPoster(entry,profile,true);}}/>)}
   </div>
   
  </div>
 </section>;
}
