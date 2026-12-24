import {Trophy,Timer,Gamepad2} from 'lucide-react';
import type {Game} from '../data';
import {platformOverview} from '../platform-overview';
import {XboxLogoMark} from './xbox-brand-mark';
import {NintendoMark} from './platform-filter';
import {PlayStationMark,SteamMark} from './platform-mark';
import {SteamPerfectGameArt} from './steam-perfect-game';
import {MythicBadgeArt} from './mythic-badge';
import {PlayStationTrophy} from './playstation-art';

const platforms={xbox:{name:'Xbox',Mark:XboxLogoMark},nintendo:{name:'Nintendo Switch',Mark:NintendoMark},playstation:{name:'PlayStation',Mark:PlayStationMark},steam:{name:'Steam',Mark:SteamMark}};
const count=(n:number)=>n.toLocaleString('zh-CN');
const hours=(minutes:number)=> (minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1});
export function PlatformOverview({games,ready}:{games:Game[];ready:boolean}){
 const summary=platformOverview(games);
 const rows=summary.rows.filter(r=>r.platform==='xbox'||r.games>0);
 return <section className="stats platform-overview" data-overview-section="stats" aria-label="游戏档案统计">
  <div className="platform-overview-totals">
   <div><span><Timer size={17}/>累计游玩时间</span><strong><b data-overview-total="hours">{summary.known?hours(summary.minutes):'—'}</b><small>小时</small></strong></div>
   <div><span><Gamepad2 size={17}/>拥有游戏总数</span><strong><b data-overview-total="games">{ready?count(summary.games):'—'}</b><small>款</small></strong></div>
  </div>
  <div className="platform-overview-share" role="img" aria-label={rows.map(r=>platforms[r.platform].name+' '+(r.known?hours(r.minutes)+' 小时':'暂无时长')).join('，')}>
   {rows.filter(r=>r.minutes>0).map(r=><span key={r.platform} data-platform={r.platform} style={{flexGrow:r.minutes}}/>)}
  </div>
  <div className="platform-overview-rows">
   {rows.map(r=>{
    const {name,Mark}=platforms[r.platform],available=ready&&r.games>0;
    return <div className="platform-overview-row" data-platform={r.platform} key={r.platform}>
     <span className="platform-overview-mark"><Mark/></span>
     <div className="platform-overview-identity"><strong>{name}</strong><span><b data-metric="games">{ready?count(r.games):'—'}</b> 款游戏</span></div>
     <div className="platform-overview-metrics">
      <strong className="platform-overview-hours"><span data-metric="hours">{r.known?hours(r.minutes):'—'}</span><small>h</small></strong>
      <span className="platform-overview-percent">占比 {summary.minutes>0&&r.known?(r.minutes/summary.minutes*100).toFixed(1)+'%':'—'}</span>
     </div>
      {r.platform!=='nintendo'&&<div className="platform-overview-honors">
       <span className="platform-overview-earned" title={r.platform==='playstation'?'奖杯':'成就'} aria-label={(r.platform==='playstation'?'奖杯 ':'成就 ')+(available?count(r.earned):'—')}><Trophy size={15} aria-hidden="true"/><span data-metric="earned">{available?count(r.earned):'—'}</span></span>
       <span className="platform-overview-honor" title={r.platform==='xbox'?'Mythic':r.platform==='steam'?'Perfect Game':'Platinum'} aria-label={(r.platform==='xbox'?'Mythic ':r.platform==='steam'?'Perfect Game ':'Platinum ')+(available?count(r.honors):'—')}>{r.platform==='xbox'?<MythicBadgeArt compact/>:r.platform==='steam'?<SteamPerfectGameArt/>:<PlayStationTrophy type="platinum"/>}<span data-metric="honors">{available?count(r.honors):'—'}</span></span>
      </div>}
    </div>;
   })}
  </div>
 </section>;
}
