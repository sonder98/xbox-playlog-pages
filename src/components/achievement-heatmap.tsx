import './play-wall.css';
import {coverLayout,periodMinutes} from '../play-wall';
import {AchievementRarityIcon} from './achievement-rarity-icon';
import {YearbookButton} from './yearbook';
import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,CalendarDays,ChevronLeft,ChevronRight,Clock3,Gamepad2,Layers3,Trophy} from 'lucide-react';
import type {Game,RecordData} from '../data';
import {dailyGameMinutes,type DailyPlaytimeLedger} from '../playtime-ledger';
import {GameCover} from './game';
import {isNintendoGame} from '../nintendo';
import {PlatformBadge} from './platform-mark';
import {OverviewHeading} from './overview-link';
import {monthlyPlayedGames,type MonthlyPlayed} from '../monthly-played';
import {GamerscoreIcon} from './gamerscore-icon';
import {AchievementSortControl} from './achievement-sort-control';
import {sortAchievements,type AchievementSort} from '../achievement-sort';
import {shanghaiDay,adjacentDay,buildActivity,calendarMonth,dayLabel,recentCalendar,recentDays,type Activity,type UnlockEvent} from '../achievement-activity';
import {buildHeatmapIntensities,heatmapDayIntensity,type HeatmapDayIntensity} from '../achievement-heat-intensity';
import {rareAchievementTop,achievementRarityTier,type RareAchievement,type RareAchievementFilter} from '../rare-achievements';
import {longestAchievementGaps} from '../achievement-gaps';
import {dailyAchievementRecap,dayRecapBackdropCandidates} from '../daily-achievement-recap';
import {AchievementGapRail,AchievementGapDetails} from './achievement-gap-showcase';

const fmt=(n:number)=>n.toLocaleString('zh-CN');
const fmtDailyHours=(minutes:number|null)=>minutes===null?'— 小时':(minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 小时';
const time=(value:number)=>new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false});
const fullTime=(value:number)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const showcaseTime=(value:number|null)=>{
 if(value===null)return '时间未知';
 const parts=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(value);
 const part=(type:'year'|'month'|'day'|'hour'|'minute')=>parts.find(p=>p.type===type)?.value||'';
 return `${part('year')}.${part('month')}.${part('day')} ${part('hour')}:${part('minute')}`;
};
function Art({src,alt='',className}:{src?:string;alt?:string;className:string}){
 const [broken,setBroken]=useState(false),[artRatio,setArtRatio]=useState<number|null>(null);
 useEffect(()=>{setBroken(false);setArtRatio(null);},[src]);
 const tokens=className.split(' ');
 const isAchievement=tokens.includes('ah-achievement-art');
 const artwork=isAchievement||tokens.includes('ah-showcase-art');
 const square=isAchievement&&artRatio!==null&&artRatio<1.35;
 return <span className={className+(square?' ah-art-square':'')}
  style={artwork&&artRatio?{aspectRatio:String(artRatio)}:undefined}>
  {src&&!broken?<img src={src} alt={alt} loading="lazy"
   onLoad={e=>{if(artwork){const img=e.currentTarget;setArtRatio(Math.min(2.5,Math.max(.7,img.naturalWidth/img.naturalHeight)));}}}
   onError={()=>setBroken(true)}/>:<Trophy size={19} aria-hidden="true"/>}
 </span>;
}
const weekdays=['一','二','三','四','五','六','日'];
function MonthPlayedList({month,played,onOpenGame,overview=false}:{month:string;played:MonthlyPlayed;onOpenGame:(id:string)=>void;overview?:boolean}){
 const games=played.get(month)||[];
 return <div className="ah-month-played" data-played-month={month}>
  <div className="ah-month-played-title">
   {overview?<span className="ah-month-played-label">本月在玩</span>:<span><Gamepad2 size={15} aria-hidden="true"/>本月在玩</span>}
   {overview?<span className="overview-section-badge">{games.length} 款</span>:<small>{games.length} 款</small>}
  </div>
  {games.length?<div className="ah-month-played-list">{games.map(game=>
   <button type="button" className="ah-month-played-game" key={game.id} data-game-id={game.id}
    aria-label={'查看 '+game.name+' 游戏详情'} onClick={()=>onOpenGame(game.id)}>
    <span className="ah-month-played-cover"><GameCover game={game}/></span>
    <span className="ah-month-played-copy"><span className="ah-month-played-name">{game.name}</span><PlatformBadge game={game}/></span>
    <ChevronRight size={16} aria-hidden="true"/>
   </button>)}</div>:<p className="ah-month-played-empty">暂无可确认的游玩记录</p>}
 </div>;
}
function heatCellLabel(day:string,count:number,intensity:HeatmapDayIntensity):string{
 const date=dayLabel(day);
 if(intensity.source==='nintendo')return date+'，记录时长 '+fmtDailyHours(intensity.minutes);
 if(intensity.source==='combined'||intensity.source==='playtime-only')return date+'，记录时长 '+fmtDailyHours(intensity.minutes)+'，解锁 '+count+' 个成就';
 if(intensity.source==='achievement-only'&&day>='2026-11-07')return date+'，每日时长未记录，解锁 '+count+' 个成就';
 return date+'，解锁 '+count+' 个成就';
}
function useDatedActivity(games:Game[]){
 const [today,setToday]=useState(()=>shanghaiDay(new Date()));
 useEffect(()=>{
  let timer:number;
  const refresh=()=>{
   window.clearTimeout(timer);
   const day=shanghaiDay(new Date());
   setToday(day);
   timer=window.setTimeout(refresh,Math.max(100,Date.parse(day+'T16:00:00Z')-Date.now()+50));
  };
  refresh();
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pageshow',refresh);
  return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('pageshow',refresh)};
 },[]);
 return useMemo(()=>buildActivity(games,new Date(today+'T04:00:00Z')),[games,today]);
}

function PlayWall({games,ledger,start,end,onOpenGame,overview=false}:{games:Game[];ledger?:DailyPlaytimeLedger|null;start:string;end:string;onOpenGame:(id:string)=>void;overview?:boolean}){
 const {rows,unknown,total,layout}=useMemo(()=>{
  const times=periodMinutes(ledger?.days,start,end);
  const rows=games.filter(g=>times.has(g.id)).map(game=>({game,minutes:times.get(game.id)!})).sort((a,b)=>b.minutes-a.minutes||a.game.id.localeCompare(b.game.id));
  const unknown=games.filter(g=>!times.has(g.id));
  return {rows,unknown,total:rows.reduce((s,r)=>s+r.minutes,0),layout:coverLayout(rows.map(r=>r.minutes))};
 },[games,ledger,start,end]);
 return <div className="ah-month-played" data-played-month={overview?'rolling':start.slice(0,7)}>
  <div className="ah-month-played-title"><span className="ah-month-played-label">{overview?'近期游玩':'本月游玩'}</span><small>{games.length} 款{total>0&&' · '+fmtDailyHours(total)}</small></div>
  {total>0&&<div className="play-wall" style={{aspectRatio:layout.width+'/'+layout.height}}>
   {layout.tiles.map(({x,y,side},i)=>{
    const {game,minutes}=rows[i],share=minutes/total*100;
    const label=game.name+' · '+fmtDailyHours(minutes)+' · '+share.toFixed(1)+'%';
    return <button key={game.id} type="button" className="play-tile" data-game-id={game.id} aria-label={label} title={label} onClick={()=>onOpenGame(game.id)}
     style={{top:y/layout.height*100+'%',left:x/layout.width*100+'%',width:side/layout.width*100+'%'}}>
     <GameCover game={game}/>
     {i<3&&<b>{share<1?'<1':Math.round(share)}%</b>}
    </button>
   })}
  </div>}
  {!!unknown.length&&<div className="play-untimed"><small>时长未记录</small>{unknown.map(game=><button key={game.id} type="button" aria-label={game.name} onClick={()=>onOpenGame(game.id)}><GameCover game={game}/></button>)}</div>}
  {!games.length&&<p className="ah-month-played-empty">暂无游玩记录</p>}
 </div>
}

function Calendar({games,ledger,activity,year,month,selected,played,intensities,onSelect,onOpenGame}:{games:Game[];ledger?:DailyPlaytimeLedger|null;activity:Activity;year:number;month:number;selected:string|null;played:MonthlyPlayed;intensities:ReadonlyMap<string,HeatmapDayIntensity>;onSelect:(day:string,button:HTMLButtonElement)=>void;onOpenGame:(id:string)=>void}){
 const key=year+'-'+String(month).padStart(2,'0');
 const end=key<activity.today.slice(0,7)?key+'-31':activity.today;
 const monthGames=useMemo(()=>{
  if(key<'2026-11')return [];
  const times=periodMinutes(ledger?.days,key+'-01',end);
  const evidence=new Set((played.get(key)||[]).map(g=>g.id));
  return games.filter(g=>times.has(g.id)||evidence.has(g.id));
 },[games,ledger,key,end,played]);
 const calendar=useMemo(()=>calendarMonth(year,month,activity.today),[year,month,activity.today]);
 const monthEvents=calendar.days.reduce((sum,d)=>sum+(d.day?activity.byDay.get(d.day)?.events.length||0:0),0);
 return <section className="ah-month-card" data-year={year} data-month={month} aria-label={year+' 年 '+month+' 月'}>
  <div className="ah-month-title"><h2>{year} 年 {month} 月</h2><span>{monthEvents} 个成就</span></div>
  <div className="ah-calendar-weekdays" aria-hidden="true">{weekdays.map(w=><span key={w}>{w}</span>)}</div>
  <div className="ah-month-calendar" data-rows={calendar.rows}>
   {calendar.days.map((d,i)=>{
    if(!d.day)return <span key={'pad-'+i} className="ah-calendar-placeholder" aria-hidden="true"/>;
    const count=activity.byDay.get(d.day)?.events.length||0;
    const intensity=heatmapDayIntensity(d.day,count,intensities),label=heatCellLabel(d.day,count,intensity);
    return <button key={d.day} type="button"
      className={'ah-cell'+(selected===d.day?' is-selected':'')}
      data-day={d.day} data-heat-source={intensity.source}
      data-heat-score={intensity.score===null?undefined:intensity.score.toFixed(4)}
      data-heat-minutes={intensity.minutes===null?undefined:String(intensity.minutes)}
      aria-label={label}
      aria-pressed={selected===d.day} disabled={d.future}
      title={label}
      onClick={e=>onSelect(d.day!,e.currentTarget)}><span className={'ah-dot ah-level-'+intensity.level} aria-hidden="true">{Number(d.day.slice(-2))}</span></button>;
   })}
  </div>
  {key<'2026-11'?<MonthPlayedList month={key} played={played} onOpenGame={onOpenGame}/>:<PlayWall games={monthGames} ledger={ledger} start={key+'-01'} end={end} onOpenGame={onOpenGame}/>}
 </section>;
}
export function AchievementPreview({games,records=[],playtimeLedger,onOpen,onOpenDay,onOpenGame}:{games:Game[];records?:RecordData[];playtimeLedger?:DailyPlaytimeLedger|null;onOpen:()=>void;onOpenDay:(day:string)=>void;onOpenGame:(id:string)=>void}){
 const activity=useDatedActivity(games);
 const intensities=useMemo(()=>buildHeatmapIntensities(activity,playtimeLedger),[activity,playtimeLedger]);

 const days=recentDays(activity),calendar=recentCalendar(activity);
 const recentGames=useMemo(()=>{
  const first=recentDays(activity)[0].day;
  const ids=new Set(periodMinutes(playtimeLedger?.days,first,activity.today).keys());
  for(const [day,bucket] of activity.byDay)if(day>=first)for(const row of bucket.games)ids.add(row.game.id);
  for(const g of [...games,...records.flatMap(r=>r.games)])if(g.lastPlayed&&Number.isFinite(Date.parse(g.lastPlayed))){
   const day=shanghaiDay(g.lastPlayed);
   if(day>=first&&day<=activity.today)ids.add(g.id);
  }
  return games.filter(g=>ids.has(g.id));
 },[games,records,activity,playtimeLedger]);
 const [sheetDay,setSheetDay]=useState<string|null>(null);
 const count=days.reduce((sum,d)=>sum+d.count,0),active=days.filter(d=>d.count>0||((intensities.get(d.day)?.minutes??0)>0)).length;
 return <section className="panel ah-preview" data-overview-section="heatmap">
  <OverviewHeading title="成就热力图" badge="最近 30 天" label="查看全部成就热力图" onOpen={onOpen}/>
  <div className="ah-preview-weekdays" aria-hidden="true">{weekdays.map(w=><span key={w}>{w}</span>)}</div>
  <div className="ah-preview-grid">
   {calendar.map((d,i)=>{
    if(!d.day)return <span className="ah-preview-placeholder" key={'pad-'+i} aria-hidden="true"/>;
    const intensity=heatmapDayIntensity(d.day,d.count,intensities),label=heatCellLabel(d.day,d.count,intensity);
    return <button type="button" key={d.day} data-day={d.day}
     data-heat-source={intensity.source} data-heat-score={intensity.score===null?undefined:intensity.score.toFixed(4)}
     data-heat-minutes={intensity.minutes===null?undefined:String(intensity.minutes)}
     className="ah-preview-cell" aria-label={label} title={label}
     onClick={()=>setSheetDay(d.day!)}><span aria-hidden="true" className={'ah-dot ah-level-'+intensity.level}>{Number(d.day.slice(-2))}</span></button>;
   })}
  </div>
  <PlayWall games={recentGames} ledger={playtimeLedger} start={days[0].day} end={activity.today} onOpenGame={onOpenGame} overview/>
  <div className="ah-preview-footer">解锁 {fmt(count)} 个 · 活跃 {active} 天</div>
  {sheetDay&&<Sheet day={sheetDay} activity={activity} allGames={games} playtimeLedger={playtimeLedger} minDay={days[0].day} onChangeDay={setSheetDay} onClose={()=>setSheetDay(null)} onOpenGame={onOpenGame} onDetail={()=>{const day=sheetDay;setSheetDay(null);onOpenDay(day);}}/>}
 </section>;
}
/** Centered achievement captions beneath original-ratio artwork in the overview carousel. */
function ShowcaseRail({items,onOpen}:{items:RareAchievement[];onOpen:()=>void}){
 const rail=useRef<HTMLDivElement>(null);
 return <section className="ah-showcase" aria-label="稀有成就展柜" data-achievement-showcase="preview">
  <OverviewHeading title="稀有成就展柜" badge="TOP 100" label="查看稀有成就展柜详情" onOpen={onOpen} disabled={!items.length}/>
  {items.length?
   <div className="ah-showcase-rail" role="region" aria-label="稀有成就 TOP 100 名称、解锁时间及稀有度，横向滚动查看" tabIndex={0} ref={rail}>
    {items.map((item,i)=>{
     const tier=achievementRarityTier(item.achievement.rarity);
     return <span key={item.key} className="ah-showcase-tile" data-rarity-tier={tier}
       title={`第 ${i+1} 名 · ${item.achievement.name} · ${showcaseTime(item.time)} · ${item.achievement.rarity}% · ${item.game.name}`}>
      <Art src={item.achievement.cachedImage||item.achievement.image} alt={item.achievement.name}
       className={'ah-showcase-art ah-rarity-'+tier+(tier!=='common'?' ah-rarity-gold':'')}/>
      <span className={'ah-showcase-rarity-value'+(tier!=='common'?' is-rare':'')}>
       <AchievementRarityIcon rarity={item.achievement.rarity} size={12}/><strong>{item.achievement.rarity}%</strong>
      </span>
      <span className="ah-showcase-name" title={item.achievement.name}>{item.achievement.name}</span>
      {item.time===null?
       <span className="ah-showcase-unlock-time">时间未知</span>:
       <time className="ah-showcase-unlock-time" dateTime={item.achievement.unlockedAt||undefined}>{showcaseTime(item.time)}</time>}
     </span>;
    })}
   </div>
  :<p className="ah-showcase-empty">暂时没有可用于排名的已解锁成就，等待官方稀有度数据更新。</p>}
  {items.length>0&&<div className="ah-showcase-foot">
   <div className="ah-showcase-rail-actions">
    <button type="button" aria-label="向左滚动展柜" onClick={()=>rail.current?.scrollBy({left:-420,behavior:'smooth'})}><ChevronLeft size={17}/></button>
    <button type="button" aria-label="向右滚动展柜" onClick={()=>rail.current?.scrollBy({left:420,behavior:'smooth'})}><ChevronRight size={17}/></button>
   </div>
  </div>}
 </section>;
}

/** Both achievement cabinets belong to the overview, immediately after Recent Games. */
export function AchievementShowcases({games,onOpenRare,onOpenGap}:{games:Game[];onOpenRare:()=>void;onOpenGap:()=>void}){
 const rare=useMemo(()=>rareAchievementTop(games),[games]);
 const gaps=useMemo(()=>longestAchievementGaps(games),[games]);
 return <section className="ah-home-showcases" data-overview-section="showcases" aria-label="成就展柜">
  <ShowcaseRail items={rare} onOpen={onOpenRare}/>
  <AchievementGapRail items={gaps} onOpen={onOpenGap}/>
 </section>;
}

function RecapBackdrop({game}:{game:Game|null}){
 const candidates=dayRecapBackdropCandidates(game);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>setAttempt(0),[game?.id]);
 const src=candidates[attempt];
 return <span className="ah-day-recap-backdrop" aria-hidden="true">
  {src&&<img src={src} alt="" decoding="async" loading="eager" onError={()=>setAttempt(n=>n+1)}/>}
 </span>;
}
function Sheet({day,activity,allGames,playtimeLedger,minDay='2022-01-01',onChangeDay,onClose,onOpenGame,onDetail}:{day:string;activity:Activity;allGames:Game[];playtimeLedger?:DailyPlaytimeLedger|null;minDay?:string;onChangeDay:(day:string)=>void;onClose:()=>void;onOpenGame:(id:string)=>void;onDetail:()=>void}){
 const prev=adjacentDay(day,-1),next=adjacentDay(day,1);
 const bucket=activity.byDay.get(day);
 const recap=dailyAchievementRecap(day,bucket,allGames,playtimeLedger);
 const games=recap.games;
 const count=recap.achievementCount;
 const totalHours=recap.totalMinutes===null?null:(recap.totalMinutes/60).toLocaleString('zh-CN',{maximumFractionDigits:2});
 const anyUnknown=recap.games.some(g=>g.minutes===null);
 const handle=useRef<HTMLElement|null>(null),touchY=useRef<number|null>(null);
 useEffect(()=>{
  const before=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const nextAction=handle.current?.querySelector<HTMLButtonElement>('.ah-sheet-date-arrow:not(:disabled)');
  if(nextAction)nextAction.focus({preventScroll:true});
  else handle.current?.focus({preventScroll:true});
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();onClose();}};
  document.addEventListener('keydown',key);
  return ()=>{document.body.style.overflow=before;document.removeEventListener('keydown',key);};
 },[onClose]);
 return <div className="ah-sheet-backdrop" onClick={onClose}>
  <section ref={handle} tabIndex={-1} className="ah-sheet" role="dialog" aria-modal="true" aria-label={dayLabel(day)+' 成就摘要'} onClick={e=>e.stopPropagation()}>
   <div className="ah-sheet-grab" onTouchStart={e=>{touchY.current=e.touches[0]?.clientY??null;}} onTouchEnd={e=>{if(touchY.current!==null&&(e.changedTouches[0]?.clientY??0)-touchY.current>70)onClose();touchY.current=null;}}><i/></div>
   <header className="ah-sheet-heading" aria-label="日期及前后导航">
    <button type="button" className="ah-sheet-date-arrow" aria-label={'前一天 '+dayLabel(prev)} title="前一天" disabled={prev<minDay} onClick={()=>onChangeDay(prev)}><ChevronLeft size={20} aria-hidden="true"/></button>
    <strong>{dayLabel(day)}</strong>
    <button type="button" className="ah-sheet-date-arrow" aria-label={'后一天 '+dayLabel(next)} title="后一天" disabled={next>activity.today} onClick={()=>onChangeDay(next)}><ChevronRight size={20} aria-hidden="true"/></button>
   </header>
   <section className="ah-day-recap" aria-label="当日游戏活动总结" data-hero-game-id={recap.heroGame?.id||undefined}>
    <RecapBackdrop key={recap.heroGame?.id||'none'} game={recap.heroGame}/>
    <div className="ah-day-recap-content">
     <div className="ah-day-recap-title"><CalendarDays size={17} aria-hidden="true"/><span>当日游戏活动总结</span></div>
     <div className="ah-day-recap-stats">
      <div className="ah-day-recap-stat"><Trophy aria-hidden="true"/><strong>{fmt(count)}</strong><small>解锁成就</small></div>
      <div className="ah-day-recap-stat"><Gamepad2 aria-hidden="true"/><strong>{totalHours===null?'—':<>{totalHours}<em>小时</em></>}</strong><small>{anyUnknown?'已记录时长':'总游戏时长'}</small></div>
      <div className="ah-day-recap-stat"><Layers3 aria-hidden="true"/><strong>{games.length}<em>款</em></strong><small>游玩游戏数</small></div>
     </div>
    </div>
   </section>
   <div className="ah-sheet-games" style={{maxHeight:"36dvh",overflowY:"auto"}}>
    {games.length?games.map(({game,count:num,minutes})=>
     <button type="button" className="ah-sheet-game" key={game.id} data-game-id={game.id}
      aria-label={'查看 '+game.name+' 游戏详情'} onClick={()=>{onClose();onOpenGame(game.id);}}>
      <span className="ah-sheet-game-cover"><GameCover game={game}/></span>
      <span className="ah-sheet-game-info"><span className="ah-sheet-game-name">{game.name}</span>
      </span>
      <span className="ah-sheet-game-count">
       {num>0&&!isNintendoGame(game)&&<span className="ah-sheet-game-achievements"><Trophy size={16} aria-hidden="true"/><b>{num}</b><small>个成就</small></span>}
       {minutes!==null&&<span className="ah-sheet-game-hours"><Clock3 size={15} aria-hidden="true"/><b>{fmtDailyHours(minutes)}</b></span>}
      </span>
      <ChevronRight size={17} aria-hidden="true" className="ah-sheet-game-chevron"/>
     </button>):<p className="ah-no-activity">这一天没有可确认的游戏活动</p>}
   </div>
   <button type="button" className="ah-sheet-action" disabled={!count} onClick={onDetail}>查看当天全部成就 <ArrowRight size={18}/></button>
  </section>
 </div>;
}
function DayCard({event,onGame,rank,showFullDate=false}:{event:Pick<UnlockEvent,'achievement'|'game'> & {time:number|null};onGame:(id:string)=>void;rank?:number;showFullDate?:boolean}){
 const a=event.achievement,g=event.game,rare=a.rarity!==null&&a.rarity<10;
 const tier=achievementRarityTier(a.rarity);
 const frameClass='ah-achievement-art ah-rarity-'+tier+(tier!=='common'?' ah-rarity-gold':'');
 const group=g.groupStatus==='verified'?g.groups?.find(v=>v.achievementIds.includes(a.id)):undefined;
 return <article className={'ah-achievement-card'+(rank!==undefined?' ah-showcase-card ah-showcase-card-'+tier:'')}
  data-rarity-tier={tier} data-achievement-id={a.id} data-game-id={g.id}>
  <div className="ah-achievement-primary">
   {rank===undefined?<Art src={a.cachedImage||a.image} className={frameClass} alt={a.name}/>:
    <div className="ah-showcase-ranked-art"><Art src={a.cachedImage||a.image}
     className={frameClass} alt={a.name}/>
     <span className={'ah-showcase-rank'+(rank<=3?' is-top':'')}>#{String(rank).padStart(2,'0')}</span></div>}
   <div className="ah-achievement-main">
    <div className="ah-achievement-heading"><h3>{a.name}</h3>{event.time===null?<span className="ah-unlock-unknown">解锁时间未知</span>:<time dateTime={a.unlockedAt||undefined}>{showFullDate?fullTime(event.time):time(event.time)}</time>}</div>
    {a.description&&<p className="ah-achievement-desc">{a.description}</p>}
    <div className="ah-achievement-meta">
     <span className={rare?'ah-rare':''} aria-label={a.rarity===null?'稀有度未知':'稀有度 '+a.rarity+'%'}><AchievementRarityIcon rarity={a.rarity} size={14}/>{a.rarity===null?'—':a.rarity+'%'}</span>
     <span aria-label={(a.points||0)+' 玩家积分'}><GamerscoreIcon size={14}/>{fmt(a.points||0)}</span>
    </div>
   </div>
  </div>
  <button type="button" className="ah-game-source" onClick={()=>onGame(g.id)} aria-label={'打开 '+g.name+' 的游戏详情'}>
   <Art src={g.cachedImage||g.image} className="ah-mini-art"/><span>{g.name}</span><span className="ah-game-group">{group?.kind==='base'?'本体':group?.kind==='dlc'?'DLC':group?.kind==='update'?(rank!==undefined?'DLC':'更新'):''}</span><ChevronRight size={15}/>
  </button>
 </article>;
}
export function AchievementJourney({games,records=[],playtimeLedger,dayId,showcase,gapShowcase,onBack,onOpenDay,onChangeDay,onOpenGame}:{games:Game[];records?:RecordData[];playtimeLedger?:DailyPlaytimeLedger|null;dayId:string|null;showcase:boolean;gapShowcase:boolean;onBack:()=>void;onOpenDay:(day:string)=>void;onChangeDay:(day:string)=>void;onOpenGame:(id:string)=>void}){
 const activity=useDatedActivity(games);
 const intensities=useMemo(()=>buildHeatmapIntensities(activity,playtimeLedger),[activity,playtimeLedger]);
 const played=useMemo(()=>monthlyPlayedGames(games,records,activity),[games,records,activity]);
 const [rareFilter,setRareFilter]=useState<RareAchievementFilter>('all');
 const rare=useMemo(()=>rareAchievementTop(games,100,rareFilter),[games,rareFilter]);
 const gaps=useMemo(()=>longestAchievementGaps(games),[games]);
 const [selected,setSelected]=useState<string|null>(null);
 const [sheetDay,setSheetDay]=useState<string|null>(null);
 const [order,setOrder]=useState<AchievementSort>('date-asc');
 const [activeYear,setActiveYear]=useState<number|null>(null);
 const lastFocus=useRef<HTMLButtonElement|null>(null);
 const closeSheet=()=>{setSheetDay(null);requestAnimationFrame(()=>lastFocus.current?.focus({preventScroll:true}));};
 const selectDay=(date:string,button:HTMLButtonElement)=>{
  lastFocus.current=button;setSelected(date);setSheetDay(date);
 };
 const nowYear=Number(activity.today.slice(0,4)),nowMonth=Number(activity.today.slice(5,7));
 const years=Array.from({length:Math.max(0,nowYear-2021)},(_,i)=>nowYear-i);
 const months=years.flatMap(y=>Array.from({length:y===nowYear?nowMonth:12},(_,i)=>({year:y,month:(y===nowYear?nowMonth:12)-i})));
 useEffect(()=>{
  if(dayId||showcase||gapShowcase)return;
  const current=()=>{let active=years[0];for(const year of years){
   const target=document.getElementById('ah-year-'+year);
   if(target&&target.getBoundingClientRect().top<135)active=year;
  }setActiveYear(active);};
  window.addEventListener('scroll',current,{passive:true});
  window.addEventListener('resize',current);
  current();
  return ()=>{window.removeEventListener('scroll',current);window.removeEventListener('resize',current);};
 },[dayId,showcase,gapShowcase,years.join(',')]);
 if(showcase){
  return <section className="ah-page ah-showcase-detail" data-achievement-showcase="detail">
   <button type="button" className="ah-back" onClick={onBack}><ArrowLeft size={20}/> 返回概览</button>
   <div className="ah-intro-block"><h1>稀有成就展柜</h1></div>
   <div className="filter-pills ah-rare-filters" role="group" aria-label="稀有成就筛选">
    {([['all','全部'],['base','本体'],['dlc','DLC']] as const).map(([value,label])=><button type="button" key={value} className={rareFilter===value?'active':''} aria-pressed={rareFilter===value} onClick={()=>setRareFilter(value)}>{label}</button>)}
   </div>
   <div className="ah-showcase-detail-count"><span>已解锁成就</span><strong>TOP {rare.length}</strong></div>
   {rare.length?<div className="ah-achievement-list">{rare.map((item,i)=><DayCard key={item.key} event={item} rank={i+1} showFullDate onGame={onOpenGame}/>)}</div>:
    <p className="ah-empty-day">{rareFilter==='all'?'尚无可用的稀有成就数据。':'暂无符合条件的已解锁成就。'}</p>}
  </section>;
 }
 if(gapShowcase)return <AchievementGapDetails items={gaps} onBack={onBack} onGame={onOpenGame}/>;
 const bucket=dayId?activity.byDay.get(dayId):undefined;
 if(dayId){
  const entries=bucket?.events||[];
  const byAchievement=new Map(entries.map(e=>[e.achievement,e]));
  const events=sortAchievements(entries.map(e=>e.achievement),order).map(a=>byAchievement.get(a)!);
  const prev=adjacentDay(dayId,-1),next=adjacentDay(dayId,1);
  return <section className="ah-page ah-day-detail">
   <button className="ah-back" onClick={onBack}><ArrowLeft size={20}/> 返回热力图</button>
   <div className="ah-day-title"><h1>{dayLabel(dayId)}</h1><div className="ah-date-arrows">
    <button type="button" aria-label={'前一天 '+dayLabel(prev)} title="前一天" disabled={prev<'2022-01-01'} onClick={()=>onChangeDay(prev)}><ChevronLeft size={22}/></button>
    <button type="button" aria-label={'后一天 '+dayLabel(next)} title="后一天" disabled={next>activity.today} onClick={()=>onChangeDay(next)}><ChevronRight size={22}/></button>
   </div></div>
   <div className="ah-day-toolbar"><span>{events.length} 个成就</span><AchievementSortControl order={order} onChange={setOrder}/></div>
   {events.length?<div className="ah-achievement-list">{events.map(e=><DayCard key={e.key} event={e} onGame={onOpenGame}/>)}</div>:<p className="ah-empty-day">这一天没有可查询的已解锁成就。</p>}
  </section>;
 }
 return <section className="ah-page ah-full-history">
  <nav className="ah-year-jump" aria-label="按年份定位热力图">{years.map(y=><Fragment key={y}><button type="button"
   className={activeYear===y?'is-active':''} aria-current={activeYear===y?'location':undefined} aria-controls={'ah-year-'+y}
   onClick={()=>{setActiveYear(y);document.getElementById('ah-year-'+y)?.scrollIntoView({behavior:'smooth',block:'start'});}}>{y}</button>{y===2026&&<YearbookButton active={activeYear===y}/>}</Fragment>)}</nav>
  <div className="ah-month-list">{months.map(({year,month},index)=><div key={year+'-'+month} id={index===0||months[index-1].year!==year?'ah-year-'+year:undefined}>
   <Calendar games={games} ledger={playtimeLedger} activity={activity} year={year} month={month} selected={selected} played={played} intensities={intensities} onSelect={selectDay} onOpenGame={onOpenGame}/>
  </div>)}</div>
  {!activity.total&&<p className="ah-empty-day">尚无带有效解锁时间的成就。完成 Xbox 同步后会自动显示。</p>}
  
  {sheetDay&&<Sheet day={sheetDay} activity={activity} allGames={games} playtimeLedger={playtimeLedger} onChangeDay={day=>{setSelected(day);setSheetDay(day);}} onClose={closeSheet} onOpenGame={onOpenGame} onDetail={()=>{setSheetDay(null);onOpenDay(sheetDay);}}/>}
 </section>;
}
