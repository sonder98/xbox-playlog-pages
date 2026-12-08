import {Clock3,CalendarPlus,CalendarCheck} from 'lucide-react';
import {GameCover,Modal,hours,date} from './game';
import {NintendoMonthlyHeatmap} from './nintendo-monthly-heatmap';
import {isCenturion,nintendoPercent,type NintendoGame} from '../nintendo';
import {CenturionBadge} from './centurion-badge';
export function NintendoGameCard({game,onOpen,priority,max}:{game:NintendoGame;onOpen:()=>void;priority:boolean;max:number}){
 const centurion=isCenturion(game);
 return <button type="button" className="game-card nintendo-game-card" data-centurion={centurion?'true':undefined} data-game-id={game.id} data-platform="nintendo" onClick={onOpen} aria-label={'查看 '+game.name+' 的游戏详情'}>
  <span className="game-art"><GameCover game={game} priority={priority} showCenturion/></span>
  <span className="game-copy"><span className="nintendo-card-title-row"><span className="game-title">{game.name}</span>{centurion&&<CenturionBadge compact/>}</span></span>
  <span className="game-progress"><span className="game-achievement nintendo-game-metrics"><span className="achievement-metric nintendo-game-last-played"><CalendarCheck size={13}/><span>最近游玩 {date(game.lastPlayed)}</span></span><span className="achievement-metric game-playtime" data-testid="nintendo-card-playtime"><Clock3 size={13}/>{hours(game.minutes)}</span></span><span className="progress nintendo-progress" role="progressbar" aria-label={game.name+' 相对游玩时长'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={nintendoPercent(game,max)}><span style={{width:nintendoPercent(game,max)+'%'}}/></span></span>
 </button>;
}
export function NintendoGameDetail({game,coverageDates,onClose}:{game:NintendoGame;coverageDates:string[];onClose:()=>void}){
 const centurion=isCenturion(game);
 return <Modal title={game.name+' · 游戏详情'} onClose={onClose} className={'game-detail nintendo-game-detail'+(centurion?' is-centurion':'')}>
  <section className="game-detail-content">
   <GameCover game={game} wide showCenturion/>
   <div className="detail-heading"><h2>{game.name}</h2>{centurion&&<CenturionBadge/>}</div>
   <div className="detail-summary nintendo-detail-stats" aria-label="游戏统计">
    <span className="nintendo-detail-hours" data-testid="nintendo-detail-playtime"><span className="nintendo-detail-stat-label"><Clock3 size={16} aria-hidden="true"/><small>游玩时长</small></span><b>{hours(game.minutes)}</b></span>
    <div className="nintendo-detail-played-range">
     <span className="nintendo-detail-date nintendo-detail-first" data-testid="nintendo-first-played"><span className="nintendo-detail-stat-label"><CalendarPlus size={14} aria-hidden="true"/><small>首次游玩</small></span><b>{date(game.firstPlayed)}</b></span>
     <span className="nintendo-detail-date nintendo-detail-last" data-testid="nintendo-last-played"><span className="nintendo-detail-stat-label"><CalendarCheck size={14} aria-hidden="true"/><small>最后游玩</small></span><b>{date(game.lastPlayed)}</b></span>
    </div>
   </div>
   <NintendoMonthlyHeatmap key={game.id} activity={game.dailyActivity} coverageDates={coverageDates}/>
  </section>
 </Modal>;
}
