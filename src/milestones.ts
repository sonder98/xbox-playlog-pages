import type {Game} from './data.ts';
import {completion} from './completion.ts';
import {isNintendoGame} from './nintendo.ts';
import type {OverviewPlatform} from './platform-overview.ts';

type Moment={at:number;game:Game;detail:string};
export type Milestone=Moment&{title:string};
export const platformOf=(g:Game):OverviewPlatform=>g.platform??(g.id.startsWith('steam:')?'steam':g.id.startsWith('playstation:')?'playstation':'xbox');
export const day=(ms:number)=>new Date(ms+28800000).toISOString().slice(0,10).replaceAll('-','.');
export function milestones(games:Game[],scope:OverviewPlatform|null){
 const events:Milestone[]=[],unlocks:Moment[]=[],platinum:Moment[]=[],perfect:Moment[]=[],mythic:Moment[]=[],starts:Moment[]=[];
 const byTime=(a:Moment,b:Moment)=>a.at-b.at||a.game.id.localeCompare(b.game.id);
 const add=(m:Moment,title:string)=>events.push({...m,title});
 for(const game of games){
  if(scope&&platformOf(game)!==scope)continue;
  if(isNintendoGame(game)){
   const at=Date.parse(game.firstPlayed||'');
   if(Number.isFinite(at))starts.push({at,game,detail:'Nintendo Switch'});
   const days=game.dailyActivity.filter(d=>d.minutes>0).map(d=>Date.parse(d.date)).filter(Number.isFinite).sort((a,b)=>a-b);
   for(let i=1;i<days.length;i++)if(days[i]-days[i-1]>365*86400000){
    add({at:days[i],game,detail:'两次记录相隔 '+(days[i]-days[i-1])/86400000+' 天'},'久别重逢');break;
   }
   continue;
  }
  const state=completion(game),baseIds=new Set(state.base?.achievementIds);
  const steam=platformOf(game)==='steam',dates:number[]=[];
  for(const a of game.achievements||[]){
   const at=Date.parse(a.unlockedAt||'');
   if(!a.unlocked||!Number.isFinite(at))continue;
   const moment={at,game,detail:a.name};
   unlocks.push(moment);
   if(a.trophyType==='platinum')platinum.push(moment);
   if(steam||!state.base||baseIds.has(a.id))dates.push(at);
  }
  if((steam?state.full:state.mythic)&&dates.length&&dates.length===(steam?game.total:state.total)){
   const at=Math.max(...dates),span=Math.floor((at-Math.min(...dates))/86400000);
   const m={game,at,detail:steam?'Steam':platformOf(game)==='xbox'?'Xbox':'PlayStation'};
   (steam?perfect:mythic).push(m);
   if(span>=1000)add({...m,detail:'成就跨度 '+span+' 天'},'终成所愿');
  }
 }
 function mark(list:Moment[],thresholds:number[],label:(n:number)=>string){
  list.sort(byTime);
  for(const n of thresholds)if(list[n-1])add(list[n-1],label(n));
 }
 const collects=[1,5,10,20,30,50,100,200];
 mark(unlocks,[1,100,500,1000,2000,3000,5000,7500,10000,15000,20000],n=>n===1?'首个有记录的成就':'第 '+n.toLocaleString('zh-CN')+' 个成就');
 mark(platinum,collects,n=>n===1?'第一座白金奖杯':'第 '+n+' 座白金奖杯');
 mark(perfect,collects,n=>n===1?'首款 Perfect Game':'第 '+n+' 款 Perfect Game');
 mark(mythic,collects,n=>n===1?'首款 Mythic':'第 '+n+' 款 Mythic');
 mark(starts,[1,10,25,50,100],n=>n===1?'Switch 的第一段旅程':'第 '+n+' 款 Switch 游戏');
 return events.sort((a,b)=>byTime(b,a));
}
