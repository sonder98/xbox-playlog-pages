import type {Game} from './data.ts';
import {completion} from './completion.ts';
import {isNintendoGame,matchesPlatform,type PlatformFilter} from './nintendo.ts';
import {achievementTimeSpan,compareAchievementTimeSpans,type AchievementTimeSpan} from './achievement-time-span.ts';
import {gameCompletionTimestamp,type CompletionDateKind} from './game-completion-date.ts';
import {firstRecordedPlayDates,type DailyPlaytimeLedger} from './playtime-ledger.ts';
import type {GameLibraryFilter,GameLibrarySort} from './game-library-sort.ts';

/** The unlocked snapshot is immutable. One view-scoped lookup serves card labels
 * and every sort; no global cache, no persistent derived data, no startup scan. */
export function createLibraryMetrics(ledger:DailyPlaytimeLedger|null|undefined){
 let firstDays:Map<string,string>|undefined;
 const spans=new WeakMap<Game,AchievementTimeSpan|null>();
 const dates={mythic:new WeakMap<Game,number|null>(),full:new WeakMap<Game,number|null>()};
 return {
  span(game:Game){
   if(!spans.has(game))spans.set(game,achievementTimeSpan(game,ledger,id=>{
    firstDays??=firstRecordedPlayDates(ledger);return firstDays.get(id)??null;
   }));
   return spans.get(game)??null;
  },
  completionDate(game:Game,kind:CompletionDateKind){
   const cache=dates[kind];
   if(!cache.has(game))cache.set(game,gameCompletionTimestamp(game,kind));
   return cache.get(game)??null;
  }
 };
}
export function selectLibraryGames(games:Game[],options:{platform:PlatformFilter;query:string;filter:GameLibraryFilter;sort:GameLibrarySort},metrics:ReturnType<typeof createLibraryMetrics>){
 const {platform,query,filter,sort}=options,needle=query.toLowerCase();
 const visible=games.filter(g=>{
  if(!matchesPlatform(g,platform)||!g.name.toLowerCase().includes(needle))return false;
  if(filter==='all')return true;
  if(isNintendoGame(g))return false;
  const state=completion(g);
  return filter==='mythic'?state.mythic:filter==='full'?state.full:!state.mythic;
 });
 const spanSort=sort==='span-desc'||sort==='span-asc';
 const dateKind:CompletionDateKind|null=sort.startsWith('full-date-')?'full':sort.startsWith('mythic-date-')?'mythic':null;
 if(spanSort)for(const g of visible)if(!isNintendoGame(g))metrics.span(g);
 if(dateKind)for(const g of visible)metrics.completionDate(g,dateKind);
 return visible.sort((a,b)=>{
  if(spanSort){
   const difference=compareAchievementTimeSpans(isNintendoGame(a)?null:metrics.span(a),isNintendoGame(b)?null:metrics.span(b),sort==='span-desc'?'longest':'shortest');
   if(difference!==0)return difference;
  }else if(dateKind){
   const left=metrics.completionDate(a,dateKind),right=metrics.completionDate(b,dateKind);
   const difference=left===null?(right===null?0:1):right===null?-1:sort.endsWith('-asc')?left-right:right-left;
   if(difference!==0)return difference;
  }else if(sort==='time')return (b.minutes??-1)-(a.minutes??-1);
  return Date.parse(b.lastPlayed||'1970')-Date.parse(a.lastPlayed||'1970');
 });
}
