import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {Sparkles} from 'lucide-react';
import type {Game} from '../data';
import {platformOverview,type OverviewPlatform} from '../platform-overview';
import {odysseyArc,odysseyPoint,odysseySegments} from '../odyssey-geometry';
import {XboxLogoMark} from './xbox-brand-mark';
import {NintendoMark,PlayStationMark,SteamMark} from './platform-mark';
import {SteamPerfectGameArt} from './steam-perfect-game';
import {MythicBadgeArt} from './mythic-badge';
import {PlayStationTrophy} from './playstation-art';

const platforms={xbox:{name:'Xbox',Mark:XboxLogoMark},nintendo:{name:'Nintendo Switch',Mark:NintendoMark},playstation:{name:'PlayStation',Mark:PlayStationMark},steam:{name:'Steam',Mark:SteamMark}};
const count=(n:number)=>n.toLocaleString('zh-CN');
const hours=(minutes:number)=>(minutes/60).toLocaleString('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1});
const honorName={xbox:'Mythic',playstation:'Platinum',steam:'Perfect Game'};
const stars=[[38,73],[279,62],[60,247],[267,257],[159,19],[303,175]];
export function PlatformOverview({games,ready}:{games:Game[];ready:boolean}){
 const summary=useMemo(()=>platformOverview(games),[games]),segments=useMemo(()=>odysseySegments(summary.rows),[summary]);
 const root=useRef<HTMLElement>(null),entered=useRef(false);
 const [focus,setFocus]=useState<OverviewPlatform|null>(null),[visible,setVisible]=useState(false),[animate,setAnimate]=useState(false),[displayMinutes,setDisplayMinutes]=useState<number|null>(null);
 const selected=summary.rows.find(row=>row.platform===focus);
 const SelectedMark=selected?platforms[selected.platform].Mark:null;
 const toggle=(platform:OverviewPlatform)=>setFocus(value=>value===platform?null:platform);
 useEffect(()=>{
  const element=root.current;if(!element)return;
  const observer=new IntersectionObserver(entries=>{
   const inView=entries.some(entry=>entry.isIntersecting);setVisible(inView);
   if(inView&&ready&&!entered.current){entered.current=true;setAnimate(true);}
  },{threshold:.12});
  observer.observe(element);return()=>observer.disconnect();
 },[ready]);
 useEffect(()=>{
  if(!animate||!ready||!summary.known||matchMedia('(prefers-reduced-motion: reduce)').matches){setDisplayMinutes(null);return;}
  const start=performance.now();let frame=0;
  const tick=(time:number)=>{const t=Math.min(1,(time-start)/900);setDisplayMinutes(summary.minutes*(1-Math.pow(1-t,3)));if(t<1)frame=requestAnimationFrame(tick);else setDisplayMinutes(null);};
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[animate]);
 const label=(r:typeof summary.rows[number])=>r.known?hours(r.minutes):'—';
 return <section ref={root} className="stats platform-overview odyssey" data-overview-section="stats" data-entered={animate} data-visible={visible} aria-label="游戏生涯星盘" onClick={()=>setFocus(null)} onKeyDown={e=>{if(e.key==='Escape')setFocus(null);}}>
  <h2 className="odyssey-heading"><Sparkles size={19} strokeWidth={1.5}/><span>游戏生涯星盘</span><small>GAMING ODYSSEY</small></h2>
  <div className="odyssey-layout">
   {summary.rows.map(r=><button type="button" key={r.platform} data-platform={r.platform} className="odyssey-corner platform-overview-row" data-dimmed={!!focus&&focus!==r.platform} aria-pressed={focus===r.platform} aria-label={platforms[r.platform].name+' '+label(r)+' 小时'} onClick={e=>{e.stopPropagation();toggle(r.platform);}}>
    <span className="odyssey-platform-name"><i/>{platforms[r.platform].name}</span><strong><span data-metric="hours">{label(r)}</span><small>h</small></strong>
   </button>)}
   <div className="odyssey-dial">
    <svg className="odyssey-chart" viewBox="0 0 320 320" aria-label="各平台真实游玩时间比例">
     <circle className="odyssey-ticks" cx="160" cy="160" r="147" pathLength="100" strokeDasharray=".17 .83"/>
     <circle className="odyssey-inner" cx="160" cy="160" r="106" pathLength="100" strokeDasharray=".28 1.02"/>
     {stars.map(([x,y],i)=><circle key={i} className="odyssey-star" cx={x} cy={y} r={i%3===0?1.3:.8} style={{animationDelay:(-i*.73)+'s',animationDuration:(3+i%3)+'s'}}/>)}
     {segments.map(({row,start,end},i)=>{
      const platform=row.platform,active=focus===platform,dim=!!focus&&!active;
      return <g key={platform} data-platform={platform} data-dimmed={dim} data-selected={active} className="odyssey-segment" style={{'--arc-delay':i*60+'ms'} as CSSProperties}>
       <path className="odyssey-glow" d={odysseyArc(start,end,114)} strokeWidth="10"/>
       <path className="odyssey-arc" d={odysseyArc(start,end)} pathLength="100"/>
       <path className="odyssey-hit" d={odysseyArc(start,end)} role="button" tabIndex={0} aria-label={platforms[platform].name+' 星轨'} aria-pressed={active} onClick={e=>{e.stopPropagation();toggle(platform);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(platform);}}}/>
      </g>;
     })}
    </svg>
    {segments.map(({row,mid},i)=>{const {x,y}=odysseyPoint(mid),{Mark,name}=platforms[row.platform];return <button key={row.platform} type="button" className="odyssey-marker platform-overview-mark" data-platform={row.platform} data-dimmed={!!focus&&focus!==row.platform} aria-pressed={focus===row.platform} aria-label={name+' 轨道图标'} style={{left:x/3.2+'%',top:y/3.2+'%','--arc-delay':i*60+'ms'} as CSSProperties} onClick={e=>{e.stopPropagation();toggle(row.platform);}}><Mark/></button>;})}
    <button type="button" className="odyssey-center" aria-label="恢复生涯总览" onClick={e=>{e.stopPropagation();setFocus(null);}}>
     <span className="odyssey-center-content" key={focus||'all'} aria-live="polite">
      {selected?<><span className="odyssey-center-platform" data-platform={selected.platform}>{SelectedMark&&<SelectedMark/>}{platforms[selected.platform].name}</span><strong>{label(selected)} <small>h</small></strong><span className="odyssey-center-meta">占比 {summary.minutes>0&&selected.known?(selected.minutes/summary.minutes*100).toFixed(1)+'%':'—'} · <span data-metric="games">{count(selected.games)}</span> 款游戏</span>
      {selected.platform!=='nintendo'&&<span className="odyssey-honor" aria-label={honorName[selected.platform]+' '+count(selected.honors)}>{selected.platform==='xbox'?<MythicBadgeArt compact/>:selected.platform==='steam'?<SteamPerfectGameArt/>:<PlayStationTrophy type="platinum"/>}<span data-metric="honors">{count(selected.honors)}</span></span>}</>:
      <><Sparkles className="odyssey-center-star" size={17} strokeWidth={1.4}/><span className="odyssey-center-label">累计游玩时间</span><strong><span data-overview-total="hours">{summary.known?hours(displayMinutes??summary.minutes):'—'}</span> <small>h</small></strong><span className="odyssey-center-meta"><span data-overview-total="games">{ready?count(summary.games):'—'}</span> 款游戏</span></>}
     </span>
    </button>
   </div>
  </div>
 </section>;
}
