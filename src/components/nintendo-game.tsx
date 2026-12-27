import {PlatformBadge} from './platform-mark';
import {ScorePreview} from './score-preview';
import {useEffect,useRef} from 'react';
import {Clock3,CalendarDays} from 'lucide-react';
import {GameCover,Modal,Progress,date,observeLibraryProgress} from './game';
import {PlatformTitleMark} from './platform-mark';
import {NintendoMonthlyHeatmap} from './nintendo-monthly-heatmap';
import {type NintendoGame} from '../nintendo';
import {NintendoCartridgeShelf} from './nintendo-cartridge';
import type {CartridgePreferences} from '../cartridge-preferences';
import {
 formatNintendoPlaySpan,
 getNintendoDetailInitialMonth,
 getNintendoPlaytimeStats
} from '../nintendo-game-detail';

function formatNintendoHours(minutes:number|null):string {
 return minutes===null?'暂无时长':(minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1});
}

export function NintendoGameCard({game,onOpen,priority,max,previewScore}:{previewScore?:number|null;game:NintendoGame;onOpen:(id:string)=>void;priority:boolean;max:number}){
 const flowing=(game.minutes??0)>100*60;
 const cardRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(flowing&&cardRef.current)return observeLibraryProgress(cardRef.current);},[flowing]);
 return <button ref={cardRef} type="button" className="game-card nintendo-game-card" data-playtime-flow={flowing?'true':undefined} data-game-id={game.id} data-platform="nintendo" onClick={()=>onOpen(game.id)} aria-label={'查看 '+game.name+' 的游戏详情'}>
  <span className="game-art"><GameCover game={game} priority={priority}/></span>
  <span className="game-copy"><span className="game-title">{game.name}</span>{previewScore!==undefined&&<span className="game-last"><span className="game-last-played" title={'最近游玩 '+date(game.lastPlayed)}><PlatformBadge game={game}/>{date(game.lastPlayed)}</span><ScorePreview score={previewScore}/></span>}</span>
  <span className="game-progress"><span className="game-achievement nintendo-game-metrics">{previewScore===undefined&&<span className="achievement-metric nintendo-game-last-played" title={'最近游玩 '+date(game.lastPlayed)} aria-label={'最近游玩 '+date(game.lastPlayed)}><PlatformBadge game={game}/><span className="nintendo-last-played-date">{date(game.lastPlayed)}</span></span>}<span className="achievement-metric game-playtime" data-testid="nintendo-card-playtime" aria-label={'游玩时长 '+(game.minutes===null?'暂无时长':formatNintendoHours(game.minutes)+' 小时')}><Clock3 size={13}/>{game.minutes===null?'暂无时长':formatNintendoHours(game.minutes)+' 小时'}</span></span><Progress earned={game.minutes??0} total={max} label={game.name+' 相对游玩时长'} className="nintendo-progress" minimumFill/></span>
 </button>;
}

export function NintendoGameDetail({game,games,shelfGames,preferences,coverageDates,max,onClose,onSelect,detailPageLab=false,previewScore}:{previewScore?:number|null;game:NintendoGame;games:readonly NintendoGame[];shelfGames:readonly NintendoGame[];preferences:CartridgePreferences;coverageDates:readonly string[];max:number;onClose:()=>void;onSelect:(id:string)=>void;detailPageLab?:boolean}){
 const totalMinutes=game.minutes??0;
 const ranking=getNintendoPlaytimeStats(game,games);
 const hasDailyActivity=game.dailyActivity.length>0;
 const initialMonth=getNintendoDetailInitialMonth(game.lastPlayed,game.dailyActivity);
 const playSpan=formatNintendoPlaySpan(game.firstPlayed,game.lastPlayed);
 return <Modal title={game.name+' · 游戏详情'} onClose={onClose} className="game-detail nintendo-game-detail" detailPageLab={detailPageLab}>
  <section className="game-detail-content" data-detail-state={hasDailyActivity?'tracked':'archive'}>
   <NintendoCartridgeShelf game={game} games={shelfGames} preferences={preferences} onSelect={onSelect}/>
   <div className="detail-heading">
    <h2>{game.name+'\u00a0'}<PlatformTitleMark game={game}/></h2>
   </div>
   <div className="nintendo-detail-meta" aria-label="游戏统计">
    <span className="nintendo-detail-played-range" data-testid="nintendo-detail-played-range"><CalendarDays size={16} strokeWidth={1.75} aria-hidden="true"/><span>{date(game.firstPlayed)} – {date(game.lastPlayed)}</span></span>
    <span className="nintendo-detail-playtime" data-testid="nintendo-detail-playtime"><Clock3 size={16} strokeWidth={1.75} aria-hidden="true"/><span>{formatNintendoHours(game.minutes)} 小时</span></span>
    <ScorePreview detail score={previewScore}/>
   </div>
   <Progress earned={totalMinutes} total={max} label={game.name+' 相对游玩时长'} className="nintendo-progress nintendo-detail-progress" minimumFill/>
   {hasDailyActivity?(
    <NintendoMonthlyHeatmap
     key={game.id+':'+(game.lastPlayed??'')+':'+game.dailyActivity.length}
     activity={game.dailyActivity}
     coverageDates={coverageDates}
     initialMonth={initialMonth}
    />
   ):(
    <div className="nintendo-archive-layout" data-testid="nintendo-archive-layout">
     <div className="nintendo-archive-timeline">
      <div className="nintendo-archive-date" data-testid="nintendo-first-played">
       <small>首次游玩</small>
       <strong>{date(game.firstPlayed)}</strong>
      </div>
      <div className="nintendo-archive-span">
       <span aria-hidden="true"/>
       <strong data-testid="nintendo-play-span">{playSpan}</strong>
       <span aria-hidden="true"/>
      </div>
      <div className="nintendo-archive-date is-last" data-testid="nintendo-last-played">
       <small>最后游玩</small>
       <strong>{date(game.lastPlayed)}</strong>
      </div>
     </div>
     <div className="nintendo-archive-stats">
      <div className="nintendo-archive-stat" data-testid="nintendo-playtime-rank">
       <span>时长排名</span>
       <strong>#{ranking.rank}</strong>
       <small>Switch 游戏榜</small>
      </div>
      <div className="nintendo-archive-stat" data-testid="nintendo-playtime-share">
       <span>时长占比</span>
       <strong>{ranking.sharePercent.toFixed(1)}%</strong>
       <small>占 Switch 总时长</small>
      </div>
     </div>
    </div>
   )}
  </section>
 </Modal>;
}
