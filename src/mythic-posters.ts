import type {Achievement,Game} from './data.ts';
import {isSteamGame} from './data.ts';
import {completion} from './completion.ts';
import {gameCompletionTimestamp} from './game-completion-date.ts';
import {isPlayStationGame} from './playstation.ts';
/** Fixed official Mythic artwork is bundled with Pages, not hotlinked to XCT. */
declare const __MYTHIC_BADGE_DATA__:string;
export const MYTHIC_BADGE_URL=typeof __MYTHIC_BADGE_DATA__==='string'?__MYTHIC_BADGE_DATA__:(import.meta.env?.BASE_URL??'/xbox-playlog-pages/')+'mythic-unlocked.png';

export type MythicPosterKind='mythic'|'platinum'|'perfect';
export type MythicPoster={
 game:Game;
 kind:MythicPosterKind;
 /** Platform-specific completion timestamp: Mythic, Platinum, or Steam Perfect Game. */
 mythicAt:number|null;
 firstAt:number|null;
 firstAchievement:Achievement|null;
 lastBaseAchievement:Achievement|null;
 apexAt:number|null;
 lastFullAchievement:Achievement|null;
 daysToMythic:number|null;
 daysToFull:number|null;
 baseTotal:number;
 /** Additional achievement count, shown only for verified, fully completed games with extra content. */
 dlcTotal:number|null;
};

/** Xbox uses Mythic, PlayStation uses Platinum, and Steam requires every listed achievement. */
export function mythicPosterWall(games:Game[]):MythicPoster[]{
 return games.filter(game=>{
  const state=completion(game);
  return isSteamGame(game)?state.full:state.mythic;
 }).map(game=>{
  const state=completion(game),steam=isSteamGame(game),playstation=isPlayStationGame(game);
  const finishAt=gameCompletionTimestamp(game,steam?'full':'mythic');
  const unlocked=(game.achievements||[]).filter(a=>a.unlocked&&a.unlockedAt&&Number.isFinite(Date.parse(a.unlockedAt)));
  unlocked.sort((a,b)=>Date.parse(a.unlockedAt!)-Date.parse(b.unlockedAt!)||a.id.localeCompare(b.id));
  const firstAchievement=unlocked[0]||null;
  const firstAt=firstAchievement?Date.parse(firstAchievement.unlockedAt!):null;
  const baseIds=state.base?new Set(state.base.achievementIds):null;
  const lastBaseAchievement=finishAt===null?null:unlocked.filter(a=>
   (steam||!baseIds||baseIds.has(a.id))&&Date.parse(a.unlockedAt!)===finishAt
  ).at(-1)||null;
  const fullAt=state.full?gameCompletionTimestamp(game,'full'):null;
  const apexAt=!steam&&state.apexVisual?fullAt:null;
  const dlcTotal=state.full&&state.base?(game.groups||[]).filter(g=>g.kind==='dlc'||g.kind==='update').reduce((sum,g)=>sum+g.total,0):0;
  const lastFullAchievement=apexAt===null?null:unlocked.filter(a=>Date.parse(a.unlockedAt!)===apexAt).at(-1)||null;
  const day=(timestamp:number)=>new Date(timestamp+8*3600_000).toISOString().slice(0,10);
  const daysSinceFirst=(finish:number|null)=>firstAt===null||finish===null?null:
   Math.round((Date.parse(day(finish)+'T00:00:00Z')-Date.parse(day(firstAt)+'T00:00:00Z'))/86400000);
  return {game,kind:(steam?'perfect':playstation?'platinum':'mythic') as MythicPosterKind,mythicAt:finishAt,firstAt,firstAchievement,lastBaseAchievement,apexAt,lastFullAchievement,
   daysToMythic:daysSinceFirst(finishAt),daysToFull:daysSinceFirst(fullAt),baseTotal:state.base?.total??game.total,dlcTotal:dlcTotal>0?dlcTotal:null};
 }).sort((a,b)=>{
  if(a.mythicAt===null)return b.mythicAt===null?a.game.name.localeCompare(b.game.name):1;
  if(b.mythicAt===null)return -1;
  return b.mythicAt-a.mythicAt||a.game.name.localeCompare(b.game.name);
 });
}

export function posterLocalDate(timestamp:number|null){
 if(timestamp===null)return {date:'日期暂缺',time:'—'};
 const date=new Date(timestamp);
 return {
  date:date.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).replaceAll('/','.'),
  time:date.toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false})
 };
}
