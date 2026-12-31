import type {ArchiveCheck} from './auxiliary-archive';
import {readCartridgePreferences,saveCartridgePreferences,normalizeCartridgePreferences,mergeCartridgePreferences,isCartridgeId,isCartridgeKind,type CartridgeKind,type CartridgePreferences,type CartridgeChoice,type CartridgeSelection} from './cartridge-preferences';
import {decryptVault,encryptVault} from './crypto';
import {configureRasterStorage} from './cartridge/raster-storage.js';
import {deriveNintendoOwnerProof} from './nintendo-auth-session';
import {normalizeNintendoLibrary,type NintendoLibrary} from './nintendo';
import {normalizePlayStationLibrary,type PlayStationLibrary} from './playstation';
import {normalizeSteamLibrary,type SteamLibrary} from './steam.ts';
import {readSteamCoverPreferences,saveSteamCoverPreferences,normalizeSteamCoverPreferences,mergeSteamCoverPreferences,clearLegacySteamCoverChoices,type SteamCoverPreferences,type SteamCoverPreference} from './steam-cover-preferences.ts';
import {saveEncryptedHistory,readEncryptedPlatform,saveEncryptedPlatform,type AuxiliaryPlatform} from './encrypted-history';
import {createAuxiliaryArchive} from './auxiliary-archive';
import {readDisplayPreferences,saveDisplayPreferences,normalizeDisplayPreferences,type DisplayPreferences} from './display-preferences';
import {validateRecord,type RecordData} from './data';
import type {DailyPlaytimeLedger} from './playtime-ledger';
import {validatedPcMetascores,type PcMetascores} from './metascores';
import {publishedSnapshotNewer,cachedSnapshotNeedsFullCheck} from './snapshot-freshness';
export const repo='https://github.com/sonder98/xbox-playlog-pages';
export const workflow=repo+'/actions/workflows/sync.yml';
/** EdgeOne serves the same encrypted envelope through a Blob-backed Function; Pages keeps its static snapshot URL. */
export const cloudVaultUrl=()=>import.meta.env.VITE_VAULT_ENDPOINT||import.meta.env.BASE_URL+'vault.json';
let records:RecordData[]=[],password='',cloudLatestAt='',xboxGeneration=0;
let nintendoOwnerProofPromise:Promise<string>|null=null;
function prepareNintendoOwnerProof(secret:string){
 if(!nintendoOwnerProofPromise){
  const pending=deriveNintendoOwnerProof(secret);nintendoOwnerProofPromise=pending;
  void pending.catch(()=>{if(nintendoOwnerProofPromise===pending)nintendoOwnerProofPromise=null;});
 }
 return nintendoOwnerProofPromise;
}
let dailyPlaytime:DailyPlaytimeLedger|null=null;
let pcMetascores:PcMetascores={};
let designPreferences:DisplayPreferences|null=null;
let startupSteamPreferences:SteamCoverPreferences={};
let startupHiddenIds:string[]=[],startupPreferenceError='';
const localKey='playlog-pages-encrypted-imports-v1';
/** Install an already-decrypted archive. Refresh must never run expensive
 * PBKDF2 + AES-GCM + JSON expansion twice for the same cloud envelope. */
async function applyDecryptedVault(secret:string,envelope:unknown,payload:any,fromCache=false,generation=xboxGeneration){if(!Array.isArray(payload.records))throw Error('记录内容无效。');const cloud=payload.records.map((r:any)=>{const valid=validateRecord(r);if(typeof r.id!=='string'||!Number.isFinite(Date.parse(r.at)))throw Error('记录时间无效。');return {...valid,id:r.id,at:r.at};});const local=localStorage.getItem(localKey);let extra:RecordData[]=[];if(local){try{extra=(await decryptVault(JSON.parse(local),secret)).records||[]}catch{throw Error('本机加密导入记录与当前密码不匹配，请先导出或清除本机记录。');}}if(generation!==xboxGeneration)return false;if(password!==secret)nintendoOwnerProofPromise=null;password=secret;void prepareNintendoOwnerProof(secret).catch(()=>{});cloudLatestAt=cloud[0]?.at||'';dailyPlaytime=payload.playtimeLedger||null;pcMetascores=validatedPcMetascores(payload.metacriticScores);records=[...new Map([...extra,...cloud].map(r=>[r.id,r])).values()].sort((a,b)=>b.at.localeCompare(a.at));if(!fromCache)await saveEncryptedHistory(envelope,()=>generation===xboxGeneration);return generation===xboxGeneration;}
export async function unlock(secret:string,envelope:unknown,{fromCache=false}:{fromCache?:boolean}={}){
 const generation=++xboxGeneration;
 nintendoArchive.reset();playstationArchive.reset();steamArchive.reset();
 if(await applyDecryptedVault(secret,envelope,await decryptVault(envelope,secret),fromCache,generation)&&generation===xboxGeneration){
  configureRasterStorage(records[0]?.profile.xuid,secret);
  const scope=records[0]?.profile.xuid||'',context={scope,secret};
  startupHiddenIds=[];startupPreferenceError='';startupSteamPreferences={};
  const preferences=scope?readDisplayPreferences(scope,secret,localStorage).then(value=>({ids:value.hiddenGameIds,error:''}),error=>({ids:[] as string[],error:(error as Error).message})):Promise.resolve({ids:[] as string[],error:''});
  const cachedCovers=scope?readSteamCoverPreferences(scope,secret,localStorage).catch(()=>({})):Promise.resolve({});
  const [display,covers]=await Promise.all([preferences,cachedCovers,nintendoArchive.prime(context),playstationArchive.prime(context),steamArchive.prime(context)]);
  if(generation===xboxGeneration){startupSteamPreferences=covers;startupHiddenIds=display.ids;startupPreferenceError=display.error;}
 }
}
/** A cached archive can open immediately, but an hour-old copy must verify
 * the real encrypted vault rather than trusting a potentially stale marker. */
export function needsFullCloudCheckOnOpen(){return cachedSnapshotNeedsFullCheck(cloudLatestAt);}
export function lock(){configureRasterStorage();xboxGeneration++;nintendoArchive.reset();playstationArchive.reset();steamArchive.reset();records=[];password='';nintendoOwnerProofPromise=null;cloudLatestAt='';dailyPlaytime=null;pcMetascores={};startupHiddenIds=[];startupPreferenceError='';startupSteamPreferences={};}
export function pcMetascoresForDisplay(){return pcMetascores;}
export function playtimeLedgerForBackup(){return dailyPlaytime;}
export async function api(path:string,body?:any):Promise<any>{if(!password)throw Error('请先解锁游戏档案。');if(path==='/api/records'&&!body)return {records};if(path==='/api/display-preferences'){if(import.meta.env.DEV&&designPreferences){if(body)designPreferences=normalizeDisplayPreferences(body);return designPreferences;}const xuid=records[0]?.profile.xuid;if(!xuid)throw Error('请先读取游戏档案。');if(body&&cartridgeCloudUrl)return syncDisplay(body);
return body?saveDisplayPreferences(xuid,password,body,localStorage):readDisplayPreferences(xuid,password,localStorage);}if(path==='/api/records'&&body){const data=validateRecord(body);if(records[0]&&records[0].profile.xuid!==data.profile.xuid)throw Error('导入记录属于另一个 Xbox 账号。');const record={...data,id:crypto.randomUUID(),at:new Date().toISOString()};const existing=localStorage.getItem(localKey);const imported=existing?(await decryptVault(JSON.parse(existing),password)).records:[];localStorage.setItem(localKey,JSON.stringify(await encryptVault({records:[record,...imported]},password)));records=[record,...records];return {record};}throw Error('此功能已迁移到 GitHub 同步任务。');}


// Fine-grained GitHub Actions token; encrypted with the same app password in this browser only.
const syncTokenKey='xbox-playlog-manual-sync-token-v1';
export async function manualSyncToken():Promise<string|null>{
 if(!password)throw Error('请先解锁档案。');
 const saved=localStorage.getItem(syncTokenKey);
 if(!saved)return null;
 try{
  const data=await decryptVault(JSON.parse(saved),password);
  return typeof data.token==='string'&&data.token.startsWith('github_pat_')?data.token:null;
 }catch{throw Error('GitHub 授权与当前档案密码不匹配，请移除旧授权后重新绑定。');}
}
export async function saveManualSyncToken(token:string):Promise<void>{
 if(!password)throw Error('请先解锁档案。');
 if(!/^github_pat_[a-zA-Z0-9_]+$/.test(token.trim()))throw Error('请输入有效的 GitHub fine-grained token（github_pat_ 开头）。');
 localStorage.setItem(syncTokenKey,JSON.stringify(await encryptVault({token:token.trim()},password)));
}
export function clearManualSyncToken(){localStorage.removeItem(syncTokenKey);}
export function archiveOwnerProof():Promise<string>{if(!password)return Promise.reject(Error('请先解锁游戏档案。'));return prepareNintendoOwnerProof(password);}
export const nintendoOwnerProof=archiveOwnerProof;
/** Fetch the newly deployed encrypted archive; leave the old view untouched until validated. */
export async function refreshCloudRecords({force=false}:{force?:boolean}={}):Promise<RecordData[]|null>{
 if(!password)throw Error('请先解锁档案。');
 const secret=password,generation=xboxGeneration;
 const current=()=>generation===xboxGeneration&&password===secret;
 // A small public marker avoids re-downloading the entire encrypted history
 // when an already-open PWA is resumed or the Manage tab is visited.
 // Third-party vault endpoints are checked directly because their release
 // timeline may differ from the Pages status marker.
 if(!force&&cloudVaultUrl()===import.meta.env.BASE_URL+'vault.json'){
  try{
   const status=await fetch(import.meta.env.BASE_URL+'status.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(status.ok&&publishedSnapshotNewer(await status.json(),cloudLatestAt)===false)return null;
  }catch{/* Old/missing status: use the encrypted cloud snapshot as before. */}
 }
 if(!current())return null;
 const response=await fetch(cloudVaultUrl()+'?refresh='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('还无法从网站获取最新快照。');
 const envelope=await response.json();
 if(!current())return null;
 const payload=await decryptVault(envelope,secret);
 if(!current())return null;
 if(!Array.isArray(payload.records)||typeof payload.records[0]?.at!=='string')throw Error('新快照格式无效。');
 const nextTime=Date.parse(payload.records[0].at),oldTime=Date.parse(cloudLatestAt||'');
 if(!Number.isFinite(nextTime)||nextTime<=oldTime)return null;
 if(!await applyDecryptedVault(secret,envelope,payload,false,generation))return null;
 return current()?records:null;
}

export function loadDesignPreview(preview:RecordData[]){if(!import.meta.env.DEV)throw Error('Preview unavailable');records=preview;password='local-preview-only';dailyPlaytime=null;pcMetascores={};designPreferences={hiddenGameIds:[]};}

/** Auxiliary archives share storage and refresh policy, never payload schemas. */
function platformArchive<T extends {fetchedAt:string}>(platform:AuxiliaryPlatform,normalize:(value:unknown,base:string)=>T|Promise<T>){
 return createAuxiliaryArchive<T>({
  platform,base:import.meta.env.BASE_URL,request:(...args)=>fetch(...args),
  readLocal:scope=>readEncryptedPlatform(platform,scope),
  readLegacy:scope=>localStorage.getItem('playlog-'+platform+'-encrypted-v1:'+scope),
  saveLocal:(scope,raw,current)=>saveEncryptedPlatform(platform,scope,raw,current),
  decode:async(raw,secret)=>normalize(await decryptVault(JSON.parse(raw),secret),import.meta.env.BASE_URL)
 });
}
// nintendo-vault.json and playstation-vault.json are independently authenticated.
const nintendoArchive=platformArchive('nintendo',normalizeNintendoLibrary);
const playstationArchive=platformArchive('playstation',normalizePlayStationLibrary);
const steamArchive=platformArchive('steam',normalizeSteamLibrary);
/** The initial dashboard receives one authenticated, local-only snapshot. */
export function startupSnapshot(){return {records,steamPreferences:startupSteamPreferences,nintendo:nintendoArchive.peek(),playstation:playstationArchive.peek(),steam:steamArchive.peek(),hiddenIds:designPreferences?.hiddenGameIds??startupHiddenIds,preferenceError:startupPreferenceError};}
export function refreshNintendoLibrary(onCached?:(value:NintendoLibrary)=>void,force:ArchiveCheck=false):Promise<NintendoLibrary|null>{
 return nintendoArchive.refresh({scope:records[0]?.profile.xuid||'',secret:password},onCached,force);
}
export function refreshPlayStationLibrary(onCached?:(value:PlayStationLibrary)=>void,force:ArchiveCheck=false):Promise<PlayStationLibrary|null>{
 return playstationArchive.refresh({scope:records[0]?.profile.xuid||'',secret:password},onCached,force);
}
export function refreshSteamLibrary(onCached?:(value:SteamLibrary)=>void,force:ArchiveCheck=false):Promise<SteamLibrary|null>{
 return steamArchive.refresh({scope:records[0]?.profile.xuid||'',secret:password},onCached,force);
}

const cartridgeCloudUrl=(import.meta.env.VITE_CARTRIDGE_PREFS_URL||'').replace(/\/+$/,'');
let cartridgeCacheTail:Promise<unknown>=Promise.resolve();
function cartridgeCacheOperation<T>(task:()=>Promise<T>):Promise<T>{const p=cartridgeCacheTail.then(task,task);cartridgeCacheTail=p.catch(()=>{});return p;}
function cartridgeContext(){const scope=records[0]?.profile.xuid,secret=password;if(!scope||!secret)throw Error('请先解锁游戏档案。');return {scope,secret};}
async function cartridgeRequest(path:string,body:Record<string,unknown>){const proof=await archiveOwnerProof();const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{const response=await fetch((location.origin==='https://gametime-sonder98.pages.dev'?'':cartridgeCloudUrl)+'/api/cartridges/'+path,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,ownerProof:proof}),cache:'no-store',signal:controller.signal});if(!response.ok){const label=path==='display'?'隐藏游戏同步失败':path.startsWith('steam-covers/')?'Steam 封面偏好同步失败':'卡带版本云同步失败';throw Error(label+'（HTTP '+response.status+'）');}return await response.json();}finally{clearTimeout(timeout);}}
export async function loadCartridgePreferences(ids:readonly string[],onCached?:(value:CartridgePreferences)=>void):Promise<{preferences:CartridgePreferences;error:string}>{
 const {scope,secret}=cartridgeContext();
 const local=await cartridgeCacheOperation(()=>readCartridgePreferences(scope,secret,localStorage)).catch(()=>({} as CartridgePreferences));
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 onCached?.(local);
 if(!cartridgeCloudUrl)return {preferences:local,error:''};
 const unique=[...new Set(ids)].filter(isCartridgeId);
 const batches:Promise<CartridgePreferences>[]=[];
 for(let i=0;i<unique.length;i+=35){
  batches.push(cartridgeRequest('read',{ids:unique.slice(i,i+35)}).then(r=>normalizeCartridgePreferences(r.preferences)));
 }
 const results=await Promise.allSettled(batches);
 let remote:CartridgePreferences={},failed=0;
 for(const result of results){
  if(result.status==='fulfilled')remote=mergeCartridgePreferences(remote,result.value);
  else failed++;
 }
  if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 const merged=await cartridgeCacheOperation(async()=>{
  const latest=await readCartridgePreferences(scope,secret,localStorage).catch(()=>local);
  const result=mergeCartridgePreferences(latest,remote);
  if(result!==latest)await saveCartridgePreferences(scope,secret,result,localStorage).catch(()=>{});
  return result;
 });
 const error=!failed?'':failed===results.length?'云端版本暂不可用，当前显示本机已保存设置。':'部分卡带版本读取失败，稍后将自动重试。';
 return {preferences:merged,error};
}
export async function writeCartridgePreference(id:string,kind:CartridgeKind,selection:CartridgeSelection={}):Promise<CartridgeChoice>{
 if(!isCartridgeId(id)||!isCartridgeKind(kind))throw Error('卡带版本格式无效。');const {scope,secret}=cartridgeContext();let choice:CartridgeChoice=normalizeCartridgePreferences({[id]:{kind,updatedAt:Date.now(),...(selection.region?{region:selection.region}:{}),...(selection.code?{code:selection.code}:{})}})[id];
 if(cartridgeCloudUrl){const result=await cartridgeRequest('write',{id,kind,...selection});choice=normalizeCartridgePreferences({[id]:result.choice})[id];if(choice.kind!==kind||(selection.region!==undefined&&(choice.region??null)!==selection.region)||(selection.code!==undefined&&(choice.code??null)!==selection.code))throw Error('云端版本写入结果不一致。');}
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 await cartridgeCacheOperation(async()=>{const current=await readCartridgePreferences(scope,secret,localStorage).catch(()=>({} as CartridgePreferences));await saveCartridgePreferences(scope,secret,mergeCartridgePreferences(current,{[id]:choice}),localStorage);}).catch(e=>{if(!cartridgeCloudUrl)throw e;});return choice;
}

export async function loadSteamCoverPreferences(appids:readonly number[],onCached?:(value:SteamCoverPreferences)=>void):Promise<{preferences:SteamCoverPreferences;error:string;cloud:boolean}>{
 const {scope,secret}=cartridgeContext();
 const local=await cartridgeCacheOperation(()=>readSteamCoverPreferences(scope,secret,localStorage)).catch(()=>({} as SteamCoverPreferences));
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 onCached?.(local);
 if(!cartridgeCloudUrl)return {preferences:local,error:'',cloud:false};
 const unique=[...new Set(appids)].filter(id=>Number.isSafeInteger(id)&&id>0&&id<=999999999999);
 if(!unique.length)return {preferences:local,error:'',cloud:true};
 const batches:Promise<SteamCoverPreferences>[]=[];
 for(let i=0;i<unique.length;i+=35)batches.push(cartridgeRequest('steam-covers/read',{appids:unique.slice(i,i+35)}).then(result=>normalizeSteamCoverPreferences(result.preferences)));
 const results=await Promise.allSettled(batches);
 let remote:SteamCoverPreferences={},failed=0;
 for(const result of results){if(result.status==='fulfilled')remote=mergeSteamCoverPreferences(remote,result.value);else failed++;}
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 let migrationFailed=0;
 if(!failed){
  const requested=new Set(unique.map(String));
  const pending=Object.entries(local).filter(([appid,value])=>requested.has(appid)&&(!remote[appid]||value.updatedAt>remote[appid].updatedAt));
  for(let i=0;i<pending.length;i+=35){
   const batch=pending.slice(i,i+35);
   try{
    const result=await cartridgeRequest('steam-covers/write',{preferences:batch.map(([appid,value])=>({appid:Number(appid),gridId:value.gridId,updatedAt:value.updatedAt}))});
    remote=mergeSteamCoverPreferences(remote,normalizeSteamCoverPreferences(result.preferences));
   }catch{migrationFailed+=batch.length;}
  }
 }
 const merged=mergeSteamCoverPreferences(local,remote);
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 await cartridgeCacheOperation(()=>saveSteamCoverPreferences(scope,secret,merged,localStorage)).catch(()=>{});
 if(!failed&&!migrationFailed)clearLegacySteamCoverChoices(localStorage);
 const error=failed||migrationFailed?'云端封面选择暂不可用，当前保留本机设置，联网后会自动重试。':'';
 return {preferences:merged,error,cloud:true};
}
export async function writeSteamCoverPreference(appid:number,gridId:number|null):Promise<SteamCoverPreference>{
 if(!Number.isSafeInteger(appid)||appid<=0||appid>999999999999||gridId!==null&&(!Number.isSafeInteger(gridId)||gridId<=0||gridId>2147483647))throw Error('Steam 封面选择无效。');
 const {scope,secret}=cartridgeContext(),id=String(appid);
 const local=await cartridgeCacheOperation(()=>readSteamCoverPreferences(scope,secret,localStorage)).catch(()=>({} as SteamCoverPreferences));
 const pending:SteamCoverPreference={gridId,updatedAt:Date.now()};
 let merged=mergeSteamCoverPreferences(local,{[id]:pending});
 await cartridgeCacheOperation(()=>saveSteamCoverPreferences(scope,secret,merged,localStorage)).catch(()=>{});
 if(cartridgeCloudUrl){
  const result=await cartridgeRequest('steam-covers/write',{appid,gridId,updatedAt:pending.updatedAt});
  merged=mergeSteamCoverPreferences(merged,normalizeSteamCoverPreferences({[id]:result.preference}));
 }
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 await cartridgeCacheOperation(()=>saveSteamCoverPreferences(scope,secret,merged,localStorage)).catch(()=>{});
 if(cartridgeCloudUrl)clearLegacySteamCoverChoices(localStorage);
 return merged[id];
}

export async function loadScorePreview(){
 const secret=password,scope=records[0]?.profile.xuid;
 const [{scoreEntries},snapshot]=await Promise.all([import('./score-live'),import('./score-preview-data')]);
 let scores=new Map<string,number>();
 try{const data=await decryptVault(snapshot.default,secret);scores=new Map(data.scores);}catch{}
 try{const response=await fetch(import.meta.env.BASE_URL+'metascore-vault.json',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(response.ok){const data=await decryptVault(await response.json(),secret);for(const [id,score] of scoreEntries(data))scores.set(id,score);}}catch{}
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 return scores;
}

let displayQueue:Promise<unknown>=Promise.resolve();
export function syncDisplay(edit?:DisplayPreferences&{previous:string[]}):Promise<DisplayPreferences|null>{
 if(!cartridgeCloudUrl||import.meta.env.DEV&&designPreferences)return Promise.resolve(null);
 const {scope,secret}=cartridgeContext();
 const active=()=>password===secret&&records[0]?.profile.xuid===scope;
 const run=async()=>{
  if(!active())return null;
  const marker='playlog-display-revision:'+scope;
  const revision=Number(localStorage.getItem(marker)||0);
  const local=await readDisplayPreferences(scope,secret,localStorage);
  const before=new Set(edit?.previous),after=new Set(edit?.hiddenGameIds);
  if(!active())return null;
  const result=await cartridgeRequest('display',{scope,revision,
   legacy:revision?[]:local.hiddenGameIds,
   hide:[...after].filter(id=>!before.has(id)),show:[...before].filter(id=>!after.has(id))});
  if(!active()||result.revision<Number(localStorage.getItem(marker)||0))return null;
  const value=normalizeDisplayPreferences(result);
  if(JSON.stringify(value)!==JSON.stringify(local))await saveDisplayPreferences(scope,secret,value,localStorage);
  localStorage.setItem(marker,String(result.revision));
  return value;
 };
 const pending=displayQueue.then(run,run);
 displayQueue=pending.catch(()=>null);
 return pending;
}

export async function loadSteamPreview(){
 const response=await fetch(import.meta.env.BASE_URL+'steam-compositions.json?v=2',{cache:'no-cache'});
 if(!response.ok||!password)throw Error('预览不可用');
 return decryptVault(await response.json(),password);
}

export async function loadFrameLab(){
 const response=await fetch(import.meta.env.BASE_URL+'frame-lab.json',{cache:'no-cache'});
 if(!response.ok||!password)throw Error('预览不可用');
 return decryptVault(await response.json(),password);
}
