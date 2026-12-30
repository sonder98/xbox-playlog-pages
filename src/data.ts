import type {DailyPlaytimeLedger} from './playtime-ledger.ts';
import {validateGroups} from './completion.ts';
export type Achievement = { id:string; name:string; image:string; cachedImage?:string; unlockedAt:string|null; unlockedDates?:string[]; rarity:number|null; unlocked:boolean; description?:string; groupId?:string; points?:number; progressPercent?:number; trophyType?:'bronze'|'silver'|'gold'|'platinum' };
export type AchievementGroup={id:string;name:string;kind:'base'|'dlc'|'update';achievementIds:string[];earned:number;total:number};
export type Game = { id:string; steamRecentMinutes?:number; platform?:'nintendo'|'playstation'|'steam'; steamAchievementStatus?:'known'|'unknown'; name:string; image:string; imageWide?:string; image2x?:string; image3x?:string; detailImage?:string; detailImagePurpose?:'SuperHeroArt'|'TitledHeroArt'; cachedDetailImage?:string; posterImage?:string; posterImagePurpose?:'SuperHeroArt'|'Screenshot'|'TitledHeroArt'|'SteamLibraryPortrait'; posterSelectionVersion?:2|3; posterScreenshots?:string[]; cachedPosterScreenshots?:string[]; cachedPosterScreenshotsSmall?:string[]; posterRotationStartDay?:string; cachedPosterImage?:string; cachedImage?:string; cachedImageLarge?:string; devices:string[]; lastPlayed:string|null; minutes:number|null; earned:number; total:number; score:number; maxScore:number; achievements?:Achievement[]; groups?:AchievementGroup[]; catalogAt?:string; artworkCheckedAt?:string; progressScanVersion?:1; groupStatus?:'verified'|'unavailable'; officialHidden?:boolean };
/** An Xbox title is displayable only when the official title-history flag explicitly says visible. */
export function officialGameVisible(game:Game,source:string):boolean {
 if(game.platform==='steam')return game.officialHidden!==true;
 return source==='Xbox'?game.officialHidden===false:game.officialHidden!==true;
}
export function isSteamGame(game:Pick<Game,'id'|'platform'>):boolean{return game.platform==='steam'||game.id.startsWith('steam:');}
export type Profile = { xuid:string; gamertag:string; avatar:string; cachedAvatar?:string };
export type SyncMechanism='cloudflare'|'manual'|'day-boundary'|'code-update';
export const normalizeSyncMechanism=(value:unknown):SyncMechanism|undefined=>
 value==='cloudflare'||value==='manual'||value==='day-boundary'||value==='code-update'?value:undefined;
export function syncMechanismLabel(source:SyncMechanism|undefined):string{
 switch(source){
  case 'cloudflare':return 'Cloudflare 自动同步';
  case 'manual':return '手动同步';
  case 'day-boundary':return '跨天触发同步';
  case 'code-update':return '代码更新触发';
  default:return '来源未记录';
 }
}
export type ArtworkRefresh={at:string;requestId:string;catalogResolved:number;catalogTotal:number;pendingImages:number|null};
export function validArtworkRefresh(value:unknown):ArtworkRefresh|undefined{
 if(!value||typeof value!=='object')return;
 const v=value as Partial<ArtworkRefresh>;
 if(typeof v.at!=='string'||!Number.isFinite(Date.parse(v.at))||typeof v.requestId!=='string'||!(/^[a-f0-9-]{36}$/.test(v.requestId))||typeof v.catalogResolved!=='number'||!Number.isSafeInteger(v.catalogResolved)||v.catalogResolved<0||typeof v.catalogTotal!=='number'||!Number.isSafeInteger(v.catalogTotal)||v.catalogTotal<v.catalogResolved||!(v.pendingImages===null||typeof v.pendingImages==='number'&&Number.isSafeInteger(v.pendingImages)&&v.pendingImages>=0))return;
 return {at:new Date(v.at).toISOString(),requestId:v.requestId,catalogResolved:v.catalogResolved,catalogTotal:v.catalogTotal,pendingImages:v.pendingImages};
}
export type RecordData = { id:string; at:string; profile:Profile; games:Game[]; source:string; warnings:string[]; syncMechanism?:SyncMechanism;syncReusedFromAt?:string;artworkRefresh?:ArtworkRefresh };
export function number(v:unknown):number { const n=Number(v);return Number.isFinite(n)&&n>=0?n:0; }
export function safeImage(v:unknown):string {
 if(typeof v!=='string')return '';
 try {
  const u=new URL(v.startsWith('//')?'https:'+v:v);
  if(u.protocol!=='https:')return '';
  // Older encrypted snapshots reference GitHub Pages artwork URLs. Mirror them
  // to the active PWA origin when deployed to a second host without GitHub access.
  if(typeof window!=='undefined'&&u.origin==='https://sonder98.github.io'&&
     window.location.origin!==u.origin&&u.pathname.startsWith('/xbox-playlog-pages/media/')){
   const filename=u.pathname.slice('/xbox-playlog-pages/media/'.length);
   if(/^[a-f0-9]{32}-\d+\.webp$/.test(filename))
    return new URL(import.meta.env.BASE_URL+'media/'+filename,window.location.origin).href;
  }
  return u.href;
 }catch{return '';}
}
/** Xbox AU Store metadata may list the same Screenshot multiple times
 * with different query parameters/sizes. Count unique image resources per
 * *calendar day*, without shifting cached variants out of their source slots. */
export function distinctScreenshotIndices(shots:readonly string[]):number[]{
 const seen=new Set<string>(),indices:number[]=[];
 for(let i=0;i<shots.length;i++){
  const url=shots[i];let key=url;
  try{
   const parsed=new URL(url);
   if(parsed.hostname==='store-images.s-microsoft.com'&&parsed.pathname.startsWith('/image/'))
    key=parsed.origin+parsed.pathname; // Store resize/query variants of the same asset
  }catch{}
  if(!seen.has(key)){seen.add(key);indices.push(i);}
 }
 return indices;
}
export function normalizeTitles(data:any):Game[] {
 if(!Array.isArray(data?.titles))throw new Error('游戏列表返回格式不符合预期，未覆盖已有记录。');
 return data.titles.filter((g:any)=>g.type!=='App').map((g:any)=>({id:String(g.titleId),name:String(g.name||'未命名游戏'),image:safeImage(g.displayImage),...(typeof g.titleHistory?.visible==='boolean'?{officialHidden:!g.titleHistory.visible}:{}),devices:Array.isArray(g.devices)?g.devices.map(String):[],lastPlayed:g.titleHistory?.lastTimePlayed||null,minutes:null,earned:number(g.achievement?.currentAchievements),total:number(g.achievement?.totalAchievements),score:number(g.achievement?.currentGamerscore),maxScore:number(g.achievement?.totalGamerscore)}));
}
export function parseStats(data:any):Record<string,number> {
 const out:Record<string,number>={};
 for(const user of data?.users||[]){for(const title of user.titles||[]){ const s=(title.stats||[]).find((s:any)=>s.name==='MinutesPlayed');if(s&&s.value!==null&&s.value!==''&&Number.isFinite(Number(s.value))&&Number(s.value)>=0)out[String(title.titleId)]=Number(s.value); }}
 return out;
}
export function validateRecord(input:any):{profile:Profile;games:Game[];source:string;warnings:string[];syncMechanism?:SyncMechanism;syncReusedFromAt?:string;artworkRefresh?:ArtworkRefresh} {
 if(!input?.profile||typeof input.profile.xuid!=='string'||!/^\d{5,25}$/.test(input.profile.xuid))throw new Error('缺少有效 XUID。');
 if(!Array.isArray(input.games)||input.games.length>5000)throw new Error('games 必须为数组，最多 5000 个游戏。');
 const ids=new Set(); const games:Game[]=input.games.map((g:any)=>{
 if(!g||typeof g.id!=='string'||!/^\d{1,20}$/.test(g.id)||ids.has(g.id))throw new Error('游戏 ID 无效或重复。');ids.add(g.id);
 if(typeof g.name!=='string'||!g.name.trim())throw new Error('缺少游戏名称。');
 if(g.minutes!=null&&(typeof g.minutes!=='number'||!Number.isFinite(g.minutes)||g.minutes<0))throw new Error('游玩分钟数必须为非负数或 null。');
 const achievements=Array.isArray(g.achievements)?g.achievements.slice(0,1000).filter((a:any)=>a&&typeof a.id==='string').map((a:any)=>({id:a.id.slice(0,200),name:String(a.name||'Achievement').slice(0,300),image:safeImage(a.image),...(safeImage(a.cachedImage)?{cachedImage:safeImage(a.cachedImage)}:{}),unlockedAt:typeof a.unlockedAt==='string'&&Number.isFinite(Date.parse(a.unlockedAt))?new Date(a.unlockedAt).toISOString():null,rarity:typeof a.rarity==='number'&&Number.isFinite(a.rarity)&&a.rarity>=0&&a.rarity<=100?a.rarity:null,unlocked:a.unlocked===true,description:String(a.description||'').slice(0,2000),...(typeof a.groupId==='string'?{groupId:a.groupId.slice(0,200)}:{}),points:number(a.points),...(a.unlocked!==true&&typeof a.progressPercent==='number'&&Number.isFinite(a.progressPercent)&&a.progressPercent>=0&&a.progressPercent<=100?{progressPercent:a.progressPercent}:{})})):undefined;
 const groups=validateGroups(g.groups,achievements,number(g.total),number(g.earned));
 return {id:g.id,name:g.name.slice(0,300),image:safeImage(g.image),...(typeof g.officialHidden==='boolean'?{officialHidden:g.officialHidden}:{}),...(safeImage(g.detailImage)?{detailImage:safeImage(g.detailImage)}:{}),...(g.detailImagePurpose==='SuperHeroArt'||g.detailImagePurpose==='TitledHeroArt'?{detailImagePurpose:g.detailImagePurpose}:{}),...(safeImage(g.cachedDetailImage)?{cachedDetailImage:safeImage(g.cachedDetailImage)}:{}),...(safeImage(g.posterImage)?{posterImage:safeImage(g.posterImage)}:{}),...(['SuperHeroArt','Screenshot','TitledHeroArt','SteamLibraryPortrait'].includes(g.posterImagePurpose)?{posterImagePurpose:g.posterImagePurpose}:{}),...([2,3].includes(g.posterSelectionVersion)?{posterSelectionVersion:g.posterSelectionVersion as 2|3}:{}),
 ...(Array.isArray(g.posterScreenshots)&&g.posterScreenshots.length<=50?{posterScreenshots:g.posterScreenshots.map(safeImage).filter(Boolean)}:{}),
 ...(Array.isArray(g.cachedPosterScreenshots)&&g.cachedPosterScreenshots.length<=50?{cachedPosterScreenshots:g.cachedPosterScreenshots.map(safeImage)}:{}),
 ...(Array.isArray(g.cachedPosterScreenshotsSmall)&&g.cachedPosterScreenshotsSmall.length<=50?{cachedPosterScreenshotsSmall:g.cachedPosterScreenshotsSmall.map(safeImage)}:{}),
 ...(typeof g.posterRotationStartDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(g.posterRotationStartDay)&&Number.isFinite(Date.parse(g.posterRotationStartDay+'T00:00:00Z'))?{posterRotationStartDay:g.posterRotationStartDay}:{}),
 ...(safeImage(g.cachedPosterImage)?{cachedPosterImage:safeImage(g.cachedPosterImage)}:{}),...(safeImage(g.cachedImage)?{cachedImage:safeImage(g.cachedImage)}:{}),...(safeImage(g.cachedImageLarge)?{cachedImageLarge:safeImage(g.cachedImageLarge)}:{}),...(safeImage(g.imageWide)?{imageWide:safeImage(g.imageWide)}:{}),...(safeImage(g.image2x)?{image2x:safeImage(g.image2x)}:{}),...(safeImage(g.image3x)?{image3x:safeImage(g.image3x)}:{}),devices:Array.isArray(g.devices)?g.devices.slice(0,10).map(String):[],lastPlayed:typeof g.lastPlayed==='string'&&Number.isFinite(Date.parse(g.lastPlayed))?new Date(g.lastPlayed).toISOString():null,minutes:g.minutes??null,earned:number(g.earned),total:number(g.total),score:number(g.score),maxScore:number(g.maxScore),...(achievements?{achievements}:{}),...(typeof g.catalogAt==='string'&&Number.isFinite(Date.parse(g.catalogAt))?{catalogAt:new Date(g.catalogAt).toISOString()}:{}),...(typeof g.artworkCheckedAt==='string'&&Number.isFinite(Date.parse(g.artworkCheckedAt))?{artworkCheckedAt:new Date(g.artworkCheckedAt).toISOString()}:{}),...(g.progressScanVersion===1?{progressScanVersion:1 as const}:{}),...(groups&&g.groupStatus==='verified'?{groups,groupStatus:'verified' as const}:{groupStatus:'unavailable' as const})};
 });
 const artworkRefresh=validArtworkRefresh(input.artworkRefresh);
 return {profile:{xuid:input.profile.xuid,gamertag:String(input.profile.gamertag||'Xbox 玩家').slice(0,100),avatar:safeImage(input.profile.avatar),...(safeImage(input.profile.cachedAvatar)?{cachedAvatar:safeImage(input.profile.cachedAvatar)}:{})},games,...(artworkRefresh?{artworkRefresh}:{}),source:input.source==='Exophase'?'Exophase':input.source==='Xbox'?'Xbox':input.source==='OpenXBL'?'OpenXBL':'导入',warnings:Array.isArray(input.warnings)?input.warnings.slice(0,30).map((v:any)=>String(v).slice(0,300)):[],...(normalizeSyncMechanism(input.syncMechanism)?{syncMechanism:normalizeSyncMechanism(input.syncMechanism)}:{}),...(typeof input.syncReusedFromAt==='string'&&Number.isFinite(Date.parse(input.syncReusedFromAt))?{syncReusedFromAt:new Date(input.syncReusedFromAt).toISOString()}:{})};
}
export function compareRecords(current:RecordData, previous?:RecordData,ledger?:DailyPlaytimeLedger|null){
 if(!previous||previous.profile.xuid!==current.profile.xuid)return {minutes:null,achievements:null,corrections:0};
 const old=new Map(previous.games.map(g=>[g.id,g]));let minutes=0,achievements=0,corrections=0;
 for(const g of current.games){
  const o=old.get(g.id);
  if(o?.minutes!=null&&g.minutes!==null){const d=g.minutes-o.minutes;if(d<0)corrections++;else minutes+=d;}
  else if(current.source==='Xbox'&&previous.source==='Xbox'){
   const credit=ledger?.initialCredits?.[g.id];
   if(credit?.recordId===current.id&&credit.minutes===g.minutes&&Number.isSafeInteger(credit.minutes)&&credit.minutes>0)minutes+=credit.minutes;
  }
  if(o)achievements+=Math.max(0,g.earned-o.earned);
 }
 return {minutes,achievements,corrections};
}
