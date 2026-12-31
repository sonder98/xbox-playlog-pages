import type {SteamSyncEntry} from './steam-history.ts';
import type {Achievement,Game} from './data.ts';
import {validateGroups} from './completion.ts';

export type SteamNativeArt={type:string;data?:string;width:number;height:number;source?:string;gridId?:number;tier?:string;sourceWidth?:number;sourceHeight?:number;cropTop?:number;path?:string};
export type SteamArchiveAchievement={id:string;name:string|null;description:string|null;icon:string|null;lockedIcon:string|null;unlocked:boolean|null;unlockedAt:string|null;rarity:number|null};
export type SteamArchiveGroup={id:string;kind:'base'|'dlc'|'other';name:string;achievementIds:string[];archived?:boolean;total:number;earned:number|null};
export type SteamArchiveProgress={total:number|null;unlocked:number|null;items:SteamArchiveAchievement[];groups?:SteamArchiveGroup[];groupStatus?:string;stale?:boolean};
export type SteamAccountRecord={account:number;recentMinutes?:number|null;minutes:number|null;lastPlayed:string|null;achievements:SteamArchiveProgress|null};
export type SteamArchiveGame={composed?:SteamNativeArt[];nativeArtwork?:{center?:SteamNativeArt;square?:SteamNativeArt|null;officialSquare?:SteamNativeArt|null;hero?:SteamNativeArt|null;portraitCrop?:SteamNativeArt|null;sgdb?:{selectedId:number|null;candidates:SteamNativeArt[]}};appid:number;name:string;minutes:number|null;lastPlayed:string|null;score:number|null;header:string|null;capsule:string|null;libraryPortrait:string|null;accounts:number[];completionAccount:number;achievements:SteamArchiveProgress|null;accountRecords:SteamAccountRecord[]};
export type SteamArchive={dailyState?:{days:Record<string,Record<string,number>>};compositions?:CompositionIndex;schemaVersion:1;platform:'Steam';checkedAt:string;complete:boolean;accounts:{account:number;status:string}[];games:SteamArchiveGame[];history?:SteamSyncEntry[];artwork?:{cache:Record<string,{type:string;data?:string;path?:string;size?:number}>}};
export type SteamLibrary={fetchedAt:string;archive:SteamArchive;images:Map<string,string>};
export type SteamGame=Game&{platform:'steam';appid:number;steamScore:number|null;accountRecords:SteamAccountRecord[];accountIds:number[]};
export type SteamAccount='all'|number;
export type SteamCoverChoices=Record<string,number>;
const imageTypes=new Set(['image/jpeg','image/png','image/webp','image/gif']);
const validDate=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const safeCount=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const safeTime=(value:unknown):string|null=>validDate(value)?new Date(value).toISOString():null;
const safeMinutes=(value:unknown):number|null=>safeCount(value)?value:null;
const validPath=(value:unknown):value is string=>typeof value==='string'&&/^assets\/steam-media\/[a-f0-9]{64}\.(?:webp|png|jpe?g|gif)$/.test(value);
const artAvailable=(value:SteamNativeArt)=>!!value&&imageTypes.has(value.type)&&(validPath(value.path)||typeof value.data==='string'&&value.data.length<=1_400_000);
export function steamArtSource(value:SteamNativeArt|undefined,base:string):string{
 if(!value||!imageTypes.has(value.type))return '';
 if(value.source==='composed'&&value.path&&/^(?:composed|frame-lab)\/[a-f0-9]{64}\.webp$/.test(value.path))return base+value.path;
 if(validPath(value.path))return base+value.path;
 return typeof value.data==='string'?'data:'+value.type+';base64,'+value.data:'';
}
export function validateSteamArchive(value:unknown):SteamArchive{
 const archive=value as SteamArchive;
 if(!archive||archive.schemaVersion!==1||archive.platform!=='Steam'||archive.complete!==true||!validDate(archive.checkedAt)||!Array.isArray(archive.accounts)||!archive.accounts.length||archive.accounts.length>5||!Array.isArray(archive.games)||archive.games.length>5000)throw Error('Steam 档案格式无效。');
 const accountIds=archive.accounts.map(a=>a?.account);
 if(accountIds.some(id=>!safeCount(id)||id===0)||new Set(accountIds).size!==accountIds.length||archive.accounts.some(a=>a.status!=='ok'))throw Error('Steam 账号档案不完整。');
 for(const game of archive.games){
  if(!game||!safeCount(game.appid)||game.appid===0||typeof game.name!=='string'||!game.name.trim()||!Array.isArray(game.accountRecords)||!Array.isArray(game.accounts)||game.accountRecords.length>5)throw Error('Steam 游戏记录无效。');
  if(game.minutes!==null&&!safeCount(game.minutes)||game.lastPlayed!==null&&!validDate(game.lastPlayed))throw Error('Steam 游戏时长或日期无效。');
  if(game.accountRecords.some(a=>!safeCount(a.account)||a.account===0||a.minutes!==null&&!safeCount(a.minutes)||a.lastPlayed!==null&&!validDate(a.lastPlayed)))throw Error('Steam 账号游戏记录无效。');
 }
 return archive;
}
async function imagesFor(archive:SteamArchive,base:string){
 const cache=archive.artwork?.cache??{},urls=new Set<string>();
 const add=(url:unknown)=>{if(typeof url==='string'&&url.startsWith('https://'))urls.add(url);};
 for(const game of archive.games){
  add(game.header);add(game.capsule);add(game.libraryPortrait);
  for(const progress of [game.achievements,...game.accountRecords.map(record=>record.achievements)])for(const item of progress?.items??[]){add(item.icon);add(item.lockedIcon);}
 }
 const results=new Map<string,string>(),encoder=new TextEncoder();
 await Promise.all([...urls].map(async url=>{
  const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(url))),byte=>byte.toString(16).padStart(2,'0')).join('');
  let normalizedKey=key;
  try{const normalized=new URL(url).href;if(normalized!==url)normalizedKey=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(normalized))),byte=>byte.toString(16).padStart(2,'0')).join('');}catch{}
  const item=cache[key]??cache[normalizedKey];
  if(item&&imageTypes.has(item.type)){
   if(validPath(item.path))results.set(url,base+item.path);
   else if(typeof item.data==='string'&&item.data.length<=1_400_000)results.set(url,'data:'+item.type+';base64,'+item.data);
  }
 }));
 return results;
}
export async function normalizeSteamLibrary(value:unknown,base:string):Promise<SteamLibrary>{
 const archive=validateSteamArchive(value);
 return {fetchedAt:archive.checkedAt,archive,images:await imagesFor(archive,base)};
}
export function steamCoverCandidates(row:SteamArchiveGame){
 return (row.nativeArtwork?.sgdb?.candidates??[]).filter(candidate=>Number.isSafeInteger(candidate.gridId)&&candidate.width===candidate.height&&candidate.width>=384&&artAvailable(candidate)).slice(0,5);
}
export function steamOfficialCover(row:SteamArchiveGame){
 const native=row.nativeArtwork,square=native?.officialSquare??native?.square;
 if(square&&square.width===square.height&&square.width>=128&&artAvailable(square))return square;
 const portrait=native?.portraitCrop;
 if(portrait&&portrait.width===portrait.height&&portrait.width>=128&&artAvailable(portrait))return portrait;
 return undefined;
}
export type CompositionIndex=Record<string,{lang:string;pos:string;hash:string;before?:string}[]>;
export function composedCovers(items:CompositionIndex[string]=[]):SteamNativeArt[]{
 const positions=['bottom','left','right','top'],labels=['居下','左上','右上','居上'];
 return items.flatMap(({lang,pos,hash,before})=>{
  const i=positions.indexOf(pos);
  if(i<0||!['schinese','english'].includes(lang)||!/^[a-f0-9]{64}$/.test(hash))return [];
  const english=lang==='english';
  return [{type:'image/webp',width:640,height:640,source:'composed',path:(before?'frame-lab/':'composed/')+hash+'.webp',
   gridId:2100000000+(english?4:0)+i,tier:(english?'英':'中')+'·'+labels[i]}];
 });
}
export function steamSelectedCover(row:SteamArchiveGame,choices:SteamCoverChoices){
 const candidates=steamCoverCandidates(row);
 return row.composed?.find(x=>x.gridId===choices[String(row.appid)])??candidates.find(candidate=>candidate.gridId===choices[String(row.appid)])??candidates[0]??steamOfficialCover(row);
}
export function steamCoverSourceLabel(row:SteamArchiveGame,choices:SteamCoverChoices){
 const candidates=steamCoverCandidates(row),selected=steamSelectedCover(row,choices);
 if(selected?.source==="composed")return "自动合成 · "+selected.tier;
 if(candidates.length){const index=candidates.findIndex(candidate=>candidate.gridId===selected?.gridId);return index>0?'SteamGridDB · 手动选择 TOP'+(index+1):'SteamGridDB · 推荐封面';}
 const fallback=steamOfficialCover(row);
 return fallback?.tier==='official-portrait-crop'?'Steam 官方竖向封面裁剪':fallback?'Steam 官方正方形封面':'暂无可用封面';
}
export function readSteamCoverChoices():SteamCoverChoices{
 try{const value=JSON.parse(localStorage.getItem('steam-cover-overrides-v1')||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}
}
export function toSteamGame(row:SteamArchiveGame,images:Map<string,string>,account:SteamAccount='all',choices:SteamCoverChoices={},base='/'){
 const selectedAccount=account==='all'?null:row.accountRecords.find(record=>record.account===account);
 const progress=selectedAccount?selectedAccount.achievements:row.achievements;
 const known=!!progress&&!progress.stale&&safeCount(progress.total)&&safeCount(progress.unlocked)&&progress.unlocked<=progress.total&&Array.isArray(progress.items)&&progress.items.length===progress.total&&progress.items.every(item=>typeof item.unlocked==='boolean')&&progress.items.filter(item=>item.unlocked).length===progress.unlocked;
 const img=(url:string|null|undefined)=>url?images.get(url)??'':'';
 const officialImage=(url:string|null)=>{try{const u=new URL(url||'');return u.protocol==='https:'&&/(^|\.)(steamstatic\.com|akamaihd\.net|steampowered\.com|steamusercontent\.com)$/.test(u.hostname)?u.href:'';}catch{return '';}};
 const native=(kind:'hero'|'portraitCrop')=>{
  const value=row.nativeArtwork?.[kind];
  return value&&imageTypes.has(value.type)&&artAvailable(value)&&(kind==='portraitCrop'?value.width===value.height&&value.width>=128:value.width>=460&&value.height>=200&&value.width/value.height>=1.65&&value.width/value.height<=2.2)?steamArtSource(value,base):'';
 };
 const items:Achievement[]=known?progress!.items.map(item=>{
  const dates=item.unlocked?[item.unlockedAt,...row.accountRecords.flatMap(record=>(record.achievements?.items??[]).filter(other=>other.id===item.id&&other.unlocked===true).map(other=>other.unlockedAt))].map(safeTime).filter((value):value is string=>!!value).filter((value,index,all)=>all.indexOf(value)===index).sort((a,b)=>Date.parse(a)-Date.parse(b)):[];
  return {id:item.id,name:item.name||item.id,description:item.description??undefined,cachedImage:img(item.unlocked?item.icon:item.lockedIcon)||img(item.icon)||undefined,image:img(item.unlocked?item.icon:item.lockedIcon)||img(item.icon)||officialImage(item.unlocked?item.icon:item.lockedIcon)||officialImage(item.icon),unlocked:item.unlocked===true,unlockedAt:item.unlocked?safeTime(item.unlockedAt):null,...(dates.length>1?{unlockedDates:dates}:{}),rarity:typeof item.rarity==='number'&&Number.isFinite(item.rarity)&&item.rarity>=0&&item.rarity<=100?item.rarity:null};
 }):[];
 const rawGroups=known&&progress!.groupStatus==='explicit-membership'&&progress!.groups?.some(group=>group.kind==='base')&&progress!.groups?.some(group=>group.kind!=='base')?progress!.groups.filter(group=>!group.archived).map(group=>({id:group.id,name:group.name,kind:group.kind==='other'?'update' as const:group.kind,achievementIds:group.achievementIds})):undefined;
 const total=known?progress!.total!:0,earned=known?progress!.unlocked!:0;
 const groups=validateGroups(rawGroups,items,total,earned);
 const cover=steamSelectedCover(row,choices);
 const steamRecentMinutes=(selectedAccount?[selectedAccount]:row.accountRecords).reduce((sum,a)=>sum+(safeMinutes(a.recentMinutes)??0),0);
 return {steamRecentMinutes,id:'steam:'+row.appid,platform:'steam' as const,appid:row.appid,name:row.name,image:cover?steamArtSource(cover,base):native('portraitCrop'),imageWide:native('hero'),posterImage:row.libraryPortrait||undefined,posterImagePurpose:'SteamLibraryPortrait' as const,cachedPosterImage:img(row.libraryPortrait)||undefined,devices:['Steam'],lastPlayed:safeTime(selectedAccount?selectedAccount.lastPlayed:row.lastPlayed),minutes:safeMinutes(selectedAccount?selectedAccount.minutes:row.minutes),earned,total,score:0,maxScore:0,achievements:items,groups,groupStatus:groups?'verified' as const:'unavailable' as const,steamAchievementStatus:known?'known' as const:'unknown' as const,steamScore:typeof row.score==='number'&&Number.isFinite(row.score)&&row.score>=0&&row.score<=100?row.score:null,accountRecords:row.accountRecords,accountIds:row.accounts,officialHidden:false};
}
