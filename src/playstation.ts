import type {Game,Achievement,AchievementGroup} from './data.ts';
import {validateGroups} from './completion.ts';
import type {NintendoDailyActivity} from './nintendo-monthly-heatmap.ts';

export type PlayStationGame=Game&{
 platform:'playstation';
 titleId:string;
 category:'ps4_game'|'ps5_native_game';
 firstPlayed:string|null;
 dailyActivity:NintendoDailyActivity[];
 conceptId:string|null;
 trophy?:{npCommunicationId:string;trophySetVersion:string;trophyTitleName:string;platform:string};
 trophyMatch?:'ambiguous';
};
export type PlayStationSyncEntry={at:string;games:number;minutes:number;mechanism:'manual'|'schedule'|'code-update'};
export type PlayStationLibrary={fetchedAt:string;games:PlayStationGame[];coverageDates:string[];history:PlayStationSyncEntry[]};
export type PlayStationPlatformFilter='all'|'xbox'|'nintendo'|'playstation';
export const isPlayStationId=(id:string)=>/^playstation:title:[A-Za-z0-9_-]{1,100}$/.test(id);
export function isPlayStationGame(game:Game):game is PlayStationGame{return isPlayStationId(game.id);}
export function playStationPercent(game:Game,max:number){return max>0?Math.min(100,Math.max(0,Math.round((game.minutes??0)/max*100))):0;}
const validDate=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const validDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&validDate(value)&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const minutes=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
function image(value:unknown){try{const url=new URL(String(value));return url.protocol==='https:'&&['image.api.playstation.com','image.api.np.playstation.com','psnobj.prod.dl.playstation.net'].includes(url.hostname.toLowerCase())?url.href:'';}catch{return '';}}
function cached(value:unknown,base:string,suffix:string){return typeof value==='string'&&new RegExp('^psn-media/[a-f0-9]{28}-'+suffix+'\\.webp$').test(value)?base+value:undefined;}
function normalizeAchievement(value:any):Achievement|null{
 if(!value||typeof value.id!=='string'||!value.id||typeof value.name!=='string'||typeof value.unlocked!=='boolean')return null;
 return {id:value.id.slice(0,240),name:value.name.slice(0,300),description:typeof value.description==='string'?value.description.slice(0,1200):'',image:image(value.image),unlocked:value.unlocked,unlockedAt:value.unlocked&&validDate(value.unlockedAt)?new Date(value.unlockedAt).toISOString():null,rarity:null,points:0};
}
export function normalizePlayStationLibrary(value:unknown,base:string):PlayStationLibrary{
 const source=value as any;
 if(source?.schemaVersion!==1||source.platform!=='PlayStation'||!validDate(source.fetchedAt)||!Array.isArray(source.games)||!source.games.length||source.games.length>10000||!Array.isArray(source.coverageDates))throw Error('PlayStation 档案格式无效。');
 const ids=new Set<string>();
 const games:PlayStationGame[]=source.games.map((row:any)=>{
  if(!row||typeof row.titleId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(row.titleId)||ids.has(row.titleId)||typeof row.name!=='string'||!row.name.trim()||!['ps4_game','ps5_native_game'].includes(row.category)||!minutes(row.minutes))throw Error('PlayStation 游戏记录无效。');
  ids.add(row.titleId);
  const achievements=Array.isArray(row.achievements)?row.achievements.map(normalizeAchievement).filter((item:Achievement|null):item is Achievement=>!!item):undefined;
  if(achievements&&new Set(achievements.map(item=>item.id)).size!==achievements.length)throw Error('PlayStation 奖杯 ID 重复。');
  const total=achievements?.length??0,earned=achievements?.filter(item=>item.unlocked).length??0;
  const groups:AchievementGroup[]|undefined=achievements&&Array.isArray(row.groups)?validateGroups(row.groups,achievements,total,earned):undefined;
  const art=row.artwork||{};
  const square=cached(art.square,base,'480'),large=cached(art.large,base,'1400'),wide=cached(art.wide,base,'wide');
  const daily=new Map<string,NintendoDailyActivity>();
  if(Array.isArray(row.dailyActivity))for(const entry of row.dailyActivity){
   if(!validDay(entry?.date)||!minutes(entry.minutes))continue;
   const old=daily.get(entry.date);daily.set(entry.date,{date:entry.date,minutes:(old?.minutes||0)+entry.minutes,approximate:true});
  }
  return {
   id:'playstation:title:'+row.titleId,titleId:row.titleId,name:row.name.slice(0,300),platform:'playstation',
   image:image(row.imageUrl)||image(row.trophyTitleIconUrl),imageWide:image(row.artwork?.wideSource),
   ...(square?{cachedImage:square}:{}),...(large?{cachedImageLarge:large}:{}),...(wide?{cachedDetailImage:wide}:{}),
   devices:[row.category==='ps5_native_game'?'PS5':'PS4'],lastPlayed:validDate(row.lastPlayed)?new Date(row.lastPlayed).toISOString():null,
   firstPlayed:validDate(row.firstPlayed)?new Date(row.firstPlayed).toISOString():null,minutes:row.minutes,
   earned,total,score:0,maxScore:0,achievements,groups,groupStatus:groups?'verified':'unavailable',
   category:row.category,conceptId:typeof row.conceptId==='string'?row.conceptId:null,
   dailyActivity:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)),
   ...(row.trophy&&typeof row.trophy.npCommunicationId==='string'?{trophy:{npCommunicationId:row.trophy.npCommunicationId,trophySetVersion:String(row.trophy.trophySetVersion||''),trophyTitleName:String(row.trophy.trophyTitleName||''),platform:String(row.trophy.platform||'')}}:{}),
   ...(row.trophyMatch==='ambiguous'?{trophyMatch:'ambiguous' as const}:{})
  };
 });
 const history:PlayStationSyncEntry[]=Array.isArray(source.syncHistory)?source.syncHistory.filter((item:any)=>validDate(item?.at)&&Number.isSafeInteger(item?.games)&&item.games>=0&&Number.isSafeInteger(item?.minutes)&&item.minutes>=0&&['manual','schedule','code-update'].includes(item?.mechanism)).slice(0,40):[];
 return {fetchedAt:new Date(source.fetchedAt).toISOString(),games,coverageDates:[...new Set<string>(source.coverageDates.filter(validDay))].sort(),history};
}
