import type {Game,Achievement,AchievementGroup} from './data.ts';
import {validateGroups} from './completion.ts';
export type TrophyType='bronze'|'silver'|'gold'|'platinum';
export type PlayStationGame=Game&{platform:'playstation';firstPlayed:string|null;trophyPlatform?:string};
export type PlayStationSyncMechanism='manual'|'schedule'|'unknown';
export type PlayStationSyncEntry={at:string;games:number;mechanism:PlayStationSyncMechanism};
export type PlayStationLibrary={fetchedAt:string;games:PlayStationGame[];history:PlayStationSyncEntry[]};
export const isPlayStationId=(id:string)=>/^playstation:(?:concept|title):[A-Za-z0-9_-]{1,100}$/.test(id);
export const isPlayStationGame=(g:Game):g is PlayStationGame=>isPlayStationId(g.id);
const date=(v:unknown):string|null=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
// The two pre-mechanism successful Actions runs are independently verified.
// Only match actual collection timestamps inside these non-overlapping windows.
// Never invent a history row or guess the source of an unmatched legacy entry.
const legacyRuns=[
 {run:48518500154,start:'2026-12-10T09:49:14Z',end:'2026-12-10T09:49:54.999Z',mechanism:'manual'},
 {run:48712401011,start:'2026-12-11T04:19:50Z',end:'2026-12-11T04:20:20.999Z',mechanism:'schedule'}
] as const;
function syncMechanism(value:unknown,at:string):PlayStationSyncMechanism{
 if(value==='manual'||value==='schedule')return value;
 const t=Date.parse(at);
 return legacyRuns.find(run=>t>=Date.parse(run.start)&&t<=Date.parse(run.end))?.mechanism??'unknown';
}
export function normalizePlayStationHistory(value:unknown):PlayStationSyncEntry[]{
 if(!Array.isArray(value))return [];
 const entries:PlayStationSyncEntry[]=value.flatMap((h:any)=>{
  const at=date(h?.at);
  return at&&count(h?.games)?[{at,games:h.games,mechanism:syncMechanism(h.mechanism,at)}]:[];
 });
 const seen=new Set<string>();
 return entries.sort((a,b)=>b.at.localeCompare(a.at)).filter(entry=>{if(seen.has(entry.at))return false;seen.add(entry.at);return true;}).slice(0,30);
}
const types=new Set(['bronze','silver','gold','platinum']);
function image(v:unknown):string{try{const u=new URL(String(v));return u.protocol==='https:'&&(/(^|\.)playstation\.com$|(^|\.)playstation\.net$|(^|\.)sonyentertainmentnetwork\.com$/.test(u.hostname))?u.href:'';}catch{return '';}}
const art=(v:unknown,base:string)=>typeof v==='string'&&/^playstation-media\/[a-f0-9]{32}\.webp$/.test(v)?base+v:undefined;
function catalogue(raw:any){
 if(!raw||typeof raw.communicationId!=='string'||!count(raw.total)||!count(raw.earned)||raw.earned>raw.total)return null;
 const details=raw.detailStatus==='complete'&&Array.isArray(raw.trophies)&&raw.trophies.length===raw.total&&raw.trophies.length<=5000;
 let achievements:Achievement[]|undefined,groups:AchievementGroup[]|undefined;
 if(details){
  const list:Achievement[]=raw.trophies.map((t:any)=>({id:raw.communicationId+':'+String(t.groupId)+':'+String(t.id),name:typeof t.name==='string'&&t.name?t.name.slice(0,300):'隐藏奖杯',description:typeof t.description==='string'?t.description.slice(0,3000):'',image:image(t.iconUrl),unlocked:t.earned===true,unlockedAt:t.earned===true?date(t.earnedAt):null,rarity:typeof t.rarity==='number'&&Number.isFinite(t.rarity)&&t.rarity>=0&&t.rarity<=100?t.rarity:null,trophyType:types.has(t.type)?t.type as TrophyType:undefined,groupId:String(t.groupId)}));
  if(new Set(list.map(t=>t.id)).size===list.length&&list.filter(t=>t.unlocked).length===raw.earned){
   achievements=list;
   if(Array.isArray(raw.groups))groups=validateGroups(raw.groups.map((g:any)=>({id:String(g.id),name:String(g.name||'追加内容'),kind:g.id==='default'?'base':'dlc',achievementIds:list.filter(t=>t.groupId===String(g.id)).map(t=>t.id)})),list,raw.total,raw.earned);
  }
 }
 const base=groups?.find(g=>g.kind==='base');
 return {raw,achievements,groups,baseComplete:!!base&&base.total>0&&base.earned===base.total,full:!!groups&&raw.total>0&&raw.earned===raw.total};
}
export function normalizePlayStationLibrary(value:unknown,base:string):PlayStationLibrary{
 const v=value as any;
 if(v?.schemaVersion!==1||v.platform!=='PlayStation'||!date(v.fetchedAt)||!Array.isArray(v.games)||!v.games.length||v.games.length>5000||!Array.isArray(v.trophyTitles))throw Error('PlayStation 档案格式无效。');
 const ids=new Set<string>(),catalogues=new Map<string,any>();
 for(const raw of v.trophyTitles){const c=catalogue(raw);if(c)catalogues.set(raw.communicationId,c);}
 const games:PlayStationGame[]=v.games.map((g:any)=>{
  if(!g||typeof g.gameId!=='string'||!isPlayStationId(g.gameId)||ids.has(g.gameId)||typeof g.title!=='string'||!g.title.trim()||!count(g.totalPlaytimeSeconds)||!Array.isArray(g.trophyTitleIds))throw Error('PlayStation 游戏记录无效。');
  ids.add(g.gameId);
  // Never sum independent PS4/PS5 trophy catalogues. Retain them in the
  // original encrypted checkpoint; display the strongest verified completion.
  const choices=g.trophyTitleIds.map((id:string)=>catalogues.get(id)).filter((c:any)=>c&&Array.isArray(c.raw.gameIds)&&c.raw.gameIds.includes(g.gameId)).sort((a:any,b:any)=>Number(b.baseComplete)-Number(a.baseComplete)||Number(b.full)-Number(a.full)||Number(!!b.groups)-Number(!!a.groups)||(b.raw.total?b.raw.earned/b.raw.total:0)-(a.raw.total?a.raw.earned/a.raw.total:0)||String(b.raw.lastUpdatedAt||'').localeCompare(String(a.raw.lastUpdatedAt||''))||String(a.raw.communicationId).localeCompare(String(b.raw.communicationId)));
  const c=choices[0],cachedImage=art(g.artwork?.square,base),wide=art(g.artwork?.wide,base),portrait=art(g.artwork?.portrait,base);
  return {id:g.gameId,name:g.title.slice(0,300),platform:'playstation',devices:Array.isArray(g.platforms)?g.platforms.filter((p:unknown)=>p==='PS4'||p==='PS5'):[],firstPlayed:date(g.firstPlayedAt),lastPlayed:date(g.lastPlayedAt),minutes:g.totalPlaytimeSeconds/60,
   image:image(g.variants?.[0]?.localizedImageUrl||g.variants?.[0]?.imageUrl),cachedImage,cachedImageLarge:cachedImage,cachedDetailImage:wide,cachedPosterImage:portrait||wide,
   earned:c?.raw.earned??0,total:c?.raw.total??0,score:0,maxScore:0,achievements:c?.achievements,groups:c?.groups,groupStatus:c?.groups?'verified':'unavailable',officialHidden:false,trophyPlatform:c?.raw.platform};
 });
 return {fetchedAt:date(v.fetchedAt)!,games,history:normalizePlayStationHistory(v.syncHistory)};
}
