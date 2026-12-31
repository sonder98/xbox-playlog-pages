import type {Game} from './data.ts';
import {isCartridgeRegion,type CartridgeChoice,type CartridgeRegion} from './cartridge-preferences.ts';
type NintendoArtwork={square?:string;large?:string};
import {isPlayStationGame} from './playstation.ts';
import {emptyPlaytimeLedger,type DailyPlaytimeLedger} from './playtime-ledger.ts';
import type {NintendoDailyActivity} from './nintendo-monthly-heatmap.ts';

export type NintendoGame=Game&{platform:'nintendo';firstPlayed:string|null;dailyActivity:NintendoDailyActivity[];sourceSystemCodes?:('HAC'|'BEE')[];titleIds?:string[];originalTitleName?:string;regionalArtwork?:Partial<Record<CartridgeRegion,NintendoArtwork>>;selectedArtwork?:NintendoArtwork};
export type NintendoSyncEntry={at:string;games:number;minutes:number;mechanism:'manual'|'schedule'|'code-update'};
export type NintendoLibrary={fetchedAt:string;games:NintendoGame[];coverageDates:string[];history:NintendoSyncEntry[]};
export type PlatformFilter='all'|'xbox'|'nintendo'|'playstation'|'steam';
export const isNintendoId=(id:string)=>/^nintendo:(?:title|game):[A-Za-z0-9_-]{1,100}$/.test(id);
export function isNintendoGame(g:Game):g is NintendoGame{return isNintendoId(g.id);}
export function togglePlatform(current:PlatformFilter,next:Exclude<PlatformFilter,'all'>):PlatformFilter{return current===next?'all':next;}
export function matchesPlatform(game:Game,platform:PlatformFilter){return platform==='all'||platform===(isNintendoGame(game)?'nintendo':isPlayStationGame(game)?'playstation':game.platform==='steam'?'steam':'xbox');}
export function nintendoBarWidth(minutes:number|null|undefined,max:number){
 return max>0?Math.pow(Math.min(1,Math.max(0,(minutes??0)/max)),0.6)*100:0;
}
export function nintendoPercent(game:Game,max:number){return max>0?Math.min(100,Math.max(0,Math.round((game.minutes??0)/max*100))):0;}
const validDate=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const day=(x:unknown):x is string=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&validDate(x)&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x&&x>='2026-01-01';
const minutes=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
function image(value:unknown){try{const u=new URL(String(value));return u.protocol==='https:'?u.href:'';}catch{return '';}}
function cached(value:unknown,base:string){return typeof value==='string'&&/^nintendo-media\/[a-f0-9]{32}\.webp$/.test(value)?base+value:undefined;}
export function nintendoRegionalArtwork(game:NintendoGame,choice?:CartridgeChoice){
 return choice?.kind.startsWith('physical')&&choice.region?game.regionalArtwork?.[choice.region]:undefined;
}
export function withNintendoArtworkChoice(game:NintendoGame,choice?:CartridgeChoice):NintendoGame{
 const art=nintendoRegionalArtwork(game,choice);return art?{...game,selectedArtwork:art}:game;
}
export function normalizeNintendoLibrary(value:unknown,base:string):NintendoLibrary{
 const v=value as any;
 if(v?.schemaVersion!==1||v.platform!=='Nintendo Switch'||!validDate(v.fetchedAt)||!Array.isArray(v.games)||!v.games.length||v.games.length>5000||!Array.isArray(v.dailyCoverageDates))throw Error('Nintendo 档案格式无效。');
 const ids=new Set<string>();
 const games:NintendoGame[]=v.games.map((g:any)=>{
  if(!g||typeof g.gameId!=='string'||!isNintendoId(g.gameId)||ids.has(g.gameId)||typeof g.titleName!=='string'||!g.titleName.trim()||!minutes(g.totalPlayedMinutes)||!Array.isArray(g.dailyActivity))throw Error('Nintendo 游戏记录无效。');
  ids.add(g.gameId);
  const days=new Map<string,NintendoDailyActivity>();
  for(const entry of g.dailyActivity){if(!day(entry?.date)||!minutes(entry?.minutes)||days.has(entry.date))throw Error('Nintendo 每日记录无效。');days.set(entry.date,{date:entry.date,minutes:entry.minutes,...(entry.source==='video-history'?{source:'video-history' as const}:{}),...(entry.approximate===true?{approximate:true}:{})});}
  const original=image(g.imageUrl),art=g.artwork;
  const regionalArtwork:Partial<Record<CartridgeRegion,NintendoArtwork>>={};
  for(const [region,entry] of Object.entries(art?.regional||{})){
   if(!isCartridgeRegion(region))continue;
   const a=entry as {square?:unknown;large?:unknown}|null,square=cached(a?.square,base),large=cached(a?.large,base);
   if(square||large)regionalArtwork[region]={square,large};
  }
  const sourceSystemCodes:('HAC'|'BEE')[]=Array.isArray(g.sourceSystemCodes)?(['HAC','BEE'] as const).filter(code=>g.sourceSystemCodes.includes(code)):[];
  return {id:g.gameId,name:g.titleName.slice(0,300),platform:'nintendo',devices:['Nintendo Switch'],image:original,sourceSystemCodes,titleIds:Array.isArray(g.titleIds)?g.titleIds.filter((id:unknown)=>typeof id==='string'&&/^[0-9a-f]{16}$/i.test(id)).map((id:string)=>id.toLowerCase()):[],originalTitleName:typeof g.originalTitleName==='string'?g.originalTitleName.slice(0,300):undefined,
   cachedImage:cached(art?.square,base),cachedImageLarge:cached(art?.large,base),
   regionalArtwork,
   firstPlayed:validDate(g.firstPlayedAt)?g.firstPlayedAt:null,lastPlayed:validDate(g.lastPlayedAt)?g.lastPlayedAt:null,
   minutes:g.totalPlayedMinutes,earned:0,total:0,score:0,maxScore:0,officialHidden:false,
   dailyActivity:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date))};
 });
 const history:NintendoSyncEntry[]=Array.isArray(v.syncHistory)?v.syncHistory.filter((h:any)=>validDate(h?.at)&&minutes(h?.games)&&minutes(h?.minutes)&&['manual','schedule','code-update'].includes(h?.mechanism)).slice(0,30):[];
 return {fetchedAt:v.fetchedAt,games,coverageDates:[...new Set<string>(v.dailyCoverageDates.filter(day))].sort(),history};
}
/** Display-only overlay. Never write Nintendo IDs into the Xbox ledger or its history. */
export function combinedPlaytimeLedger(xbox:DailyPlaytimeLedger|null|undefined,games:NintendoGame[],steam?:Record<string,Record<string,number>>):DailyPlaytimeLedger|null{
 if(!games.length&&!steam)return xbox??null;
 const result:DailyPlaytimeLedger={...(xbox??emptyPlaytimeLedger()),days:{...xbox?.days}};
 const copied=new Set<string>();
 for(const [date,entries] of Object.entries(steam??{})){
  result.days[date]={...result.days[date]};
  copied.add(date);
  for(const [id,minutes] of Object.entries(entries))if(Number.isSafeInteger(minutes)&&minutes>0)result.days[date]['steam:'+id]=minutes;
 }
 for(const game of games)for(const entry of game.dailyActivity){
  if(!copied.has(entry.date)){result.days[entry.date]={...result.days[entry.date]};copied.add(entry.date);}
  result.days[entry.date][game.id]=entry.minutes;
 }
 return result;
}
