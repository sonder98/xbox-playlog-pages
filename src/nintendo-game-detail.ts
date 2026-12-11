import type {NintendoGame} from './nintendo.ts';
import type {NintendoDailyActivity} from './nintendo-monthly-heatmap.ts';
import {currentMonthInShanghai,dateKeyInShanghai} from './nintendo-monthly-heatmap.ts';

function shanghaiDateKey(value:string|null|undefined):string|null {
 if(!value)return null;
 const date=new Date(value);
 return Number.isFinite(date.getTime())?dateKeyInShanghai(date):null;
}

export function getNintendoLatestActivityDate(
 activity:readonly NintendoDailyActivity[],
 month?:string
):string|null {
 let latest:string|null=null;
 for(const item of activity){
  if(!item||typeof item.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||!Number.isFinite(item.minutes)||item.minutes<=0)continue;
  if(month&&!item.date.startsWith(month))continue;
  if(!latest||item.date>latest)latest=item.date;
 }
 return latest;
}

/** The official last-played timestamp anchors the calendar; daily logs are a fallback only. */
export function getNintendoDetailInitialMonth(
 lastPlayed:string|null,
 activity:readonly NintendoDailyActivity[],
 now=new Date()
):string {
 const lastPlayedKey=shanghaiDateKey(lastPlayed);
 if(lastPlayedKey)return lastPlayedKey.slice(0,7);
 const latestActivity=getNintendoLatestActivityDate(activity);
 return latestActivity?.slice(0,7)??currentMonthInShanghai(now);
}

export function formatNintendoPlaySpan(firstPlayed:string|null,lastPlayed:string|null):string {
 const first=shanghaiDateKey(firstPlayed),last=shanghaiDateKey(lastPlayed);
 if(!first||!last)return '跨度暂不可用';
 const [fy,fm,fd]=first.split('-').map(Number);
 const [ly,lm,ld]=last.split('-').map(Number);
 const start=Date.UTC(fy,fm-1,fd),end=Date.UTC(ly,lm-1,ld);
 const days=Math.max(1,Math.round((end-start)/86_400_000)+1);
 if(days<365)return '跨越 '+days+' 天';
 const years=Math.floor(days/365);
 const months=Math.floor((days%365)/30);
 return months?'跨越 '+years+' 年 '+months+' 月':'跨越 '+years+' 年';
}

/** Stable, shared descending playtime order; never mutate the source library. */
export function sortNintendoByPlaytime(games:readonly NintendoGame[]):NintendoGame[]{
 return [...games].sort((a,b)=>Math.max(0,b.minutes??0)-Math.max(0,a.minutes??0)||a.name.localeCompare(b.name,'zh-CN')||a.id.localeCompare(b.id));
}
export function groupNintendoCartridges(games:readonly NintendoGame[],hiddenIds:readonly string[]){
 const hidden=new Set(hiddenIds);
 return [{id:'visible',label:'未隐藏游戏',games:games.filter(g=>!hidden.has(g.id))},{id:'hidden',label:'已隐藏游戏',games:games.filter(g=>hidden.has(g.id))}];
}
export function getNintendoPlaytimeStats(
 game:NintendoGame,
 games:readonly NintendoGame[]
):{rank:number;sharePercent:number;totalMinutes:number}{
 const minutes=(item:NintendoGame)=>Math.max(0,item.minutes??0);
 const sorted=sortNintendoByPlaytime(games);
 const index=sorted.findIndex(item=>item.id===game.id);
 const totalMinutes=games.reduce((sum,item)=>sum+minutes(item),0);
 return {
  rank:index>=0?index+1:sorted.length+1,
  sharePercent:totalMinutes>0?minutes(game)/totalMinutes*100:0,
  totalMinutes
 };
}
