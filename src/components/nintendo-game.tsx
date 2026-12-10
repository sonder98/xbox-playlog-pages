import {useEffect,useRef} from 'react';
import {Clock3,CalendarPlus,CalendarCheck} from 'lucide-react';
import {GameCover,Modal,Progress,hours,date,observeLibraryProgress} from './game';
import {NintendoMonthlyHeatmap} from './nintendo-monthly-heatmap';
import {type NintendoGame} from '../nintendo';
export function NintendoGameCard({game,onOpen,priority,max}:{game:NintendoGame;onOpen:()=>void;priority:boolean;max:number}){
 const flowing=(game.minutes??0)>100*60;
 const cardRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(flowing&&cardRef.current)return observeLibraryProgress(cardRef.current);},[flowing]);
 return <button ref={cardRef} type="button" className="game-card nintendo-game-card" data-playtime-flow={flowing?'true':undefined} data-game-id={game.id} data-platform="nintendo" onClick={onOpen} aria-label={'查看 '+game.name+' 的游戏详情'}>
  <span className="game-art"><GameCover game={game} priority={priority}/></span>
  <span className="game-copy"><span className="game-title">{game.name}</span></span>
  <span className="game-progress"><span className="game-achievement nintendo-game-metrics"><span className="achievement-metric nintendo-game-last-played" title={'最近游玩 '+date(game.lastPlayed)} aria-label={'最近游玩 '+date(game.lastPlayed)}><CalendarCheck size={13}/><span className="nintendo-last-played-label">最近游玩</span><span className="nintendo-last-played-date">{date(game.lastPlayed)}</span></span><span className="achievement-metric game-playtime" data-testid="nintendo-card-playtime" aria-label={'游玩时长 '+hours(game.minutes)}><Clock3 size={13}/>{hours(game.minutes)}</span></span><Progress earned={game.minutes??0} total={max} label={game.name+' 相对游玩时长'} className="nintendo-progress" minimumFill/></span>
 </button>;
}
export function NintendoGameDetail({game,coverageDates,max,onClose}:{game:NintendoGame;coverageDates:string[];max:number;onClose:()=>void}){
 return <Modal title={game.name+' · 游戏详情'} onClose={onClose} className="game-detail nintendo-game-detail">
  <section className="game-detail-content">
   <GameCover game={game} wide/>
   <div className="detail-heading"><h2>{game.name}</h2></div>
   <div className="detail-summary nintendo-detail-stats" aria-label="游戏统计">
    <div className="nintendo-detail-played-range">
     <span className="nintendo-detail-date nintendo-detail-first" data-testid="nintendo-first-played"><span className="nintendo-detail-stat-label"><CalendarPlus size={14} aria-hidden="true"/><small>首次游玩</small></span><b>{date(game.firstPlayed)}</b></span>
     <span className="nintendo-detail-date nintendo-detail-last" data-testid="nintendo-last-played"><span className="nintendo-detail-stat-label"><CalendarCheck size={14} aria-hidden="true"/><small>最后游玩</small></span><b>{date(game.lastPlayed)}</b></span>
    </div>
    <span className="nintendo-detail-hours" data-testid="nintendo-detail-playtime"><span className="nintendo-detail-stat-label"><Clock3 size={16} aria-hidden="true"/><small>游玩时长</small></span><b>{hours(game.minutes)}</b></span>
   </div>
   <Progress earned={game.minutes??0} total={max} label={game.name+' 相对游玩时长'} className="nintendo-progress nintendo-detail-progress" minimumFill/>
   <NintendoMonthlyHeatmap key={game.id} activity={game.dailyActivity} coverageDates={coverageDates}/>
  </section>
 </Modal>;
}
