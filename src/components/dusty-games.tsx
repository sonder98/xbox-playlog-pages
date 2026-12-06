import {Clock3,Trophy} from 'lucide-react';
import {achievementProgressPercent,type DustyGame} from '../dusty-games';
import {GameCover} from './game';
import {OverviewLink} from './overview-link';
import {totalGameHours} from './recent-games';

const month=(value:string)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit'}).format(new Date(value)).replace('-','.');
function Score({item}:{item:DustyGame}){
 if(!item.pcScore)return null;
 const score=item.pcScore.score;
 return <span className="dust-score" data-score-tier={score>=75?'positive':score>=50?'mixed':'negative'} title={'Metacritic PC 专业媒体评分 '+score+(item.pcScore.note?' · '+item.pcScore.note:'')} aria-label={'Metacritic PC '+score}>
  <svg className="dust-score-mark" viewBox="0 0 24 24" aria-hidden="true">
   <circle cx="12" cy="12" r="12" fill="#FFD230"/>
   <circle cx="12" cy="12" r="9.4" fill="#111"/>
   <path fill="#fff" d="M10.325 19.762l2.046-2.046-3.94-3.94c-.165-.166-.345-.373-.442-.608-.221-.47-.318-1.203.221-1.742.664-.664 1.548-.387 2.406.47l3.788 3.788 2.046-2.046-3.954-3.954a2.48 2.48 0 0 1-.456-.622c-.263-.539-.25-1.216.235-1.7.677-.678 1.562-.429 2.544.553l3.677 3.677 2.046-2.046-3.982-3.982c-2.018-2.018-3.912-1.949-5.212-.65-.498.499-.802 1.024-.954 1.618a4.026 4.026 0 0 0-.055 1.686l-.027.028c-.996-.414-2.13-.166-3 .705-1.162 1.161-1.12 2.392-.982 3.11l-.042.043-1.009-.816-1.77 1.77a64.1 64.1 0 0 1 2.213 2.1z"/>
  </svg><strong>{score}</strong>
 </span>;
}
function DustTimeline({item}:{item:DustyGame}){
 return <span className="dust-timeline">
  <span className="dust-timeline-track"><span className="dust-timeline-segment"/><Score item={item}/><span className="dust-timeline-segment"/></span>
  <span className="dust-timeline-labels"><time dateTime={item.lastActiveAt} title={'最后活跃 '+item.lastActiveAt}>{month(item.lastActiveAt)}</time><strong>{item.days.toLocaleString('zh-CN')} 天</strong></span>
 </span>;
}
function DustPreviewMeta({item}:{item:DustyGame}){
 return <span className="dust-preview-meta">
  <time className="dust-preview-month" dateTime={item.lastActiveAt} title={'最后活跃 '+item.lastActiveAt}>{month(item.lastActiveAt)}</time>
  <span className="dust-preview-start" aria-hidden="true"/>
  <span className="dust-preview-line" aria-hidden="true"/>
  <span className="dust-preview-end" aria-hidden="true"/>
  <span className="dust-preview-days">{item.days.toLocaleString('zh-CN')}天</span>
 </span>;
}
export function DustyPreview({items,onOpen,onGame}:{items:DustyGame[];onOpen:()=>void;onGame:(id:string)=>void}){
 return <section className="ah-showcase dusty-preview" data-overview-section="dusty" aria-label="吃灰游戏">
  <div className="ah-showcase-heading">
   <div className="ah-showcase-title-group">
    <span className="ah-showcase-trophy dusty-section-icon"><Clock3 size={21} aria-hidden="true"/></span>
    <div><h2>吃灰游戏 <span className="ah-showcase-top-label">TOP 5</span></h2></div>
   </div>
   <OverviewLink className="ah-showcase-open" label="查看全部吃灰游戏" disabled={!items.length} onOpen={onOpen}/>
  </div>
  {items.length?<div className="dusty-rail" role="region" aria-label="吃灰游戏 TOP 5 横向滑动" tabIndex={0}>
   {items.slice(0,5).map(item=><button key={item.game.id} type="button" className="dust-card" onClick={()=>onGame(item.game.id)} data-game-id={item.game.id} aria-label={`查看 ${item.game.name} 的游戏详情，已吃灰 ${item.days} 天`}>
     <span className="dust-cover"><GameCover game={item.game}/>{item.pcScore&&<span className="dust-cover-score"><Score item={item}/></span>}</span>
     <span className="dust-title" title={item.game.name}>{item.game.name}</span>
     <DustPreviewMeta item={item}/>
    </button>)}
  </div>:<p className="ah-showcase-empty">暂无可确定最后活跃时间的官方未标记可见游戏。</p>}
 </section>;
}
function AchievementRing({game}:{game:DustyGame['game']}) {
 const percent=achievementProgressPercent(game.earned,game.total);
 return <svg className="dust-achievement-ring" viewBox="0 0 48 48" role="progressbar"
  aria-label={game.name+' 成就完成度'} aria-valuemin={0} aria-valuemax={100}
  aria-valuenow={percent??undefined} aria-valuetext={percent===null?'暂无成就数据':percent+'%'}
  data-progress={percent??'unknown'} focusable="false">
  <circle className="dust-achievement-ring-track" cx="24" cy="24" r="20" fill="none" strokeWidth="3.5"/>
  {percent!==null&&<circle className="dust-achievement-ring-progress" cx="24" cy="24" r="20"
   fill="none" strokeWidth="3.5" pathLength="100" strokeDasharray={percent+' 100'}
   transform="rotate(-90 24 24)"/>}
  <text className="dust-achievement-ring-value" x="24" y="24" textAnchor="middle" dominantBaseline="central">
   {percent===null?'—':percent+'%'}
  </text>
 </svg>;
}
export function DustyDetails({items,onGame}:{items:DustyGame[];onGame:(id:string)=>void}){
 return <section className="ah-page dusty-detail" data-dusty="detail">
  <div className="dust-detail-heading"><h1>吃灰游戏</h1><span>{items.length} 款</span></div>
  {items.length?<div className="dust-detail-list">
   {items.map((item,i)=><button type="button" className="dust-detail-row" key={item.game.id} data-game-id={item.game.id} onClick={()=>onGame(item.game.id)} aria-label={`查看 ${item.game.name} 的游戏详情`}>
    <span className="dust-detail-rank">{String(i+1).padStart(2,'0')}</span>
    <span className="dust-detail-cover"><GameCover game={item.game}/><span className="dust-cover-hours" aria-label={'累计游玩 '+totalGameHours(item.game.minutes)}><Clock3 size={10} aria-hidden="true"/>{totalGameHours(item.game.minutes)}</span></span>
    <span className="dust-detail-body">
     <strong title={item.game.name}>{item.game.name}</strong>
     <DustTimeline item={item}/>
    </span>
    <span className="dust-detail-progress"><AchievementRing game={item.game}/><span className="dust-achievement-count" aria-label={'已解锁 '+item.game.earned+' / '+item.game.total+' 个成就'}><Trophy size={11} aria-hidden="true"/>{item.game.total>0?item.game.earned+'/'+item.game.total:'—'}</span></span>
   </button>)}
  </div>:<p className="ah-empty-day">暂无符合条件的游戏。</p>}
 </section>;
}
