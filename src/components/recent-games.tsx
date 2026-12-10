import type {Game} from '../data';
import {GameCover} from './game';
import {isNintendoGame,nintendoPercent} from '../nintendo';
import {overallAchievementPercent} from '../overall-achievement-progress';
import {isPlayStationGame} from '../playstation';

export const totalGameHours=(minutes:number|null):string=>minutes===null?'— h':(minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})+' h';

export function RecentGamesRail({games,onGame,nintendoMax=0}:{games:Game[];onGame:(id:string)=>void;nintendoMax?:number}){
 return games.length?<div className="recent-games-rail" role="region" aria-label="最近游玩的游戏，横向滑动" tabIndex={0}>
  {games.map((game,index)=>{
   const nintendo=isNintendoGame(game),playstation=isPlayStationGame(game),pct=nintendo?nintendoPercent(game,nintendoMax):overallAchievementPercent(game);
   return <button type="button" className="recent-game-card" data-platform={nintendo?'nintendo':playstation?'playstation':'xbox'} data-game-id={game.id} key={game.id}
    onClick={()=>onGame(game.id)}
    aria-label={nintendo?'查看 '+game.name+'，累计游玩 '+totalGameHours(game.minutes):`查看 ${game.name}，全部${playstation?'奖杯':'成就'}完成度 ${pct===null?'暂无数据':pct+'%'}，累计游玩 ${totalGameHours(game.minutes)}`}>
    <span className="recent-game-cover"><GameCover game={game} priority={index<3}/></span>
    <span className="recent-game-title" title={game.name}>{game.name}</span>
    <span className="recent-game-hours" title="累计游玩时长">累计游玩 {totalGameHours(game.minutes)}</span>
    <span className="recent-game-progress">
     <span className="recent-game-progress-track" role="progressbar"
      aria-label={game.name+(nintendo?' 相对游玩时长':' 全部成就进度（包含本体及 DLC）')}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct??0}>
      <span style={{width:(pct??0)+'%'}}/>
     </span>
     {!nintendo&&<strong>{pct===null?'—':pct+'%'}</strong>}
    </span>
   </button>;
  })}
 </div>:<div className="small-empty">暂无最近游玩记录</div>;
}
