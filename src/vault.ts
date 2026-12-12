import {readCartridgePreferences,saveCartridgePreferences,normalizeCartridgePreferences,mergeCartridgePreferences,isCartridgeId,isCartridgeKind,type CartridgeKind,type CartridgePreferences,type CartridgeChoice,type CartridgeSelection} from './cartridge-preferences';
import {decryptVault,encryptVault} from './crypto';
import {configureRasterStorage} from './cartridge/raster-storage.js';
import {deriveNintendoOwnerProof} from './nintendo-auth-session';
import {normalizeNintendoLibrary,type NintendoLibrary} from './nintendo';
import {normalizePlayStationLibrary,type PlayStationLibrary} from './playstation';
import {saveEncryptedHistory} from './encrypted-history';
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
const localKey='playlog-pages-encrypted-imports-v1';
/** Install an already-decrypted archive. Refresh must never run expensive
 * PBKDF2 + AES-GCM + JSON expansion twice for the same cloud envelope. */
async function applyDecryptedVault(secret:string,envelope:unknown,payload:any,fromCache=false,generation=xboxGeneration){if(!Array.isArray(payload.records))throw Error('记录内容无效。');const cloud=payload.records.map((r:any)=>{const valid=validateRecord(r);if(typeof r.id!=='string'||!Number.isFinite(Date.parse(r.at)))throw Error('记录时间无效。');return {...valid,id:r.id,at:r.at};});const local=localStorage.getItem(localKey);let extra:RecordData[]=[];if(local){try{extra=(await decryptVault(JSON.parse(local),secret)).records||[]}catch{throw Error('本机加密导入记录与当前密码不匹配，请先导出或清除本机记录。');}}if(generation!==xboxGeneration)return false;if(password!==secret)nintendoOwnerProofPromise=null;password=secret;void prepareNintendoOwnerProof(secret).catch(()=>{});cloudLatestAt=cloud[0]?.at||'';dailyPlaytime=payload.playtimeLedger||null;pcMetascores=validatedPcMetascores(payload.metacriticScores);records=[...new Map([...extra,...cloud].map(r=>[r.id,r])).values()].sort((a,b)=>b.at.localeCompare(a.at));if(!fromCache)await saveEncryptedHistory(envelope);return generation===xboxGeneration;}
export async function unlock(secret:string,envelope:unknown,{fromCache=false}:{fromCache?:boolean}={}){
 const generation=++xboxGeneration;
 if(await applyDecryptedVault(secret,envelope,await decryptVault(envelope,secret),fromCache,generation)&&generation===xboxGeneration)configureRasterStorage(records[0]?.profile.xuid,secret);
}
/** A cached archive can open immediately, but an hour-old copy must verify
 * the real encrypted vault rather than trusting a potentially stale marker. */
export function needsFullCloudCheckOnOpen(){return cachedSnapshotNeedsFullCheck(cloudLatestAt);}
let nintendoCache:NintendoLibrary|null=null,nintendoEnvelopeRaw='',nintendoRequest:Promise<NintendoLibrary|null>|null=null;
let nintendoGeneration=0;
export function lock(){configureRasterStorage();xboxGeneration++;psGeneration++;psCache=null;psRaw='';psRequest=null;nintendoGeneration++;nintendoCache=null;nintendoEnvelopeRaw='';nintendoRequest=null;records=[];password='';nintendoOwnerProofPromise=null;cloudLatestAt='';dailyPlaytime=null;pcMetascores={};}
export function pcMetascoresForDisplay(){return pcMetascores;}
export function playtimeLedgerForBackup(){return dailyPlaytime;}
export async function api(path:string,body?:any):Promise<any>{if(!password)throw Error('请先解锁游戏档案。');if(path==='/api/records'&&!body)return {records};if(path==='/api/display-preferences'){if(import.meta.env.DEV&&designPreferences){if(body)designPreferences=normalizeDisplayPreferences(body);return designPreferences;}const xuid=records[0]?.profile.xuid;if(!xuid)throw Error('请先读取游戏档案。');return body?saveDisplayPreferences(xuid,password,body,localStorage):readDisplayPreferences(xuid,password,localStorage);}if(path==='/api/records'&&body){const data=validateRecord(body);if(records[0]&&records[0].profile.xuid!==data.profile.xuid)throw Error('导入记录属于另一个 Xbox 账号。');const record={...data,id:crypto.randomUUID(),at:new Date().toISOString()};const existing=localStorage.getItem(localKey);const imported=existing?(await decryptVault(JSON.parse(existing),password)).records:[];localStorage.setItem(localKey,JSON.stringify(await encryptVault({records:[record,...imported]},password)));records=[record,...records];return {record};}throw Error('此功能已迁移到 GitHub 同步任务。');}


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
 if(cloudVaultUrl()===import.meta.env.BASE_URL+'vault.json'){
  try{
   const status=await fetch(import.meta.env.BASE_URL+'status.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(status.ok&&publishedSnapshotNewer(await status.json(),cloudLatestAt)===false&&!force)return null;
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

/** Independent Nintendo archive: Xbox unlock and refresh never depend on it. */
export function refreshNintendoLibrary(onCached?:(value:NintendoLibrary)=>void):Promise<NintendoLibrary|null>{
 if(!password)return Promise.resolve(null);
 if(nintendoRequest)return nintendoRequest;
 const secret=password,generation=nintendoGeneration,scope=records[0]?.profile.xuid;
 const key='playlog-nintendo-encrypted-v1:'+scope;
 const stillCurrent=()=>password===secret&&nintendoGeneration===generation;
 const read=async(raw:string)=>{
  if(raw===nintendoEnvelopeRaw&&nintendoCache)return nintendoCache;
  const next=normalizeNintendoLibrary(await decryptVault(JSON.parse(raw),secret),import.meta.env.BASE_URL);
  if(stillCurrent()&&(!nintendoCache||next.fetchedAt>=nintendoCache.fetchedAt)){nintendoCache=next;nintendoEnvelopeRaw=raw;}
  return stillCurrent()?nintendoCache:null;
 };
 const task=(async()=>{
  if(!nintendoCache&&scope){try{const raw=localStorage.getItem(key);if(raw){const cached=await read(raw);if(cached&&stillCurrent())onCached?.(cached);}}catch{}}
  try{
   const response=await fetch(import.meta.env.BASE_URL+'nintendo-vault.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!response.ok)return stillCurrent()?nintendoCache:null;
   const raw=await response.text();
   if(raw.length>20_000_000)return stillCurrent()?nintendoCache:null;
   const result=await read(raw);
   if(result&&stillCurrent()&&raw===nintendoEnvelopeRaw&&scope){try{localStorage.setItem(key,raw);}catch{}}
   return result;
  }catch{return stillCurrent()?nintendoCache:null;}
 })();
 nintendoRequest=task;
 void task.finally(()=>{if(nintendoRequest===task)nintendoRequest=null;});
 return task;
}

let psCache:PlayStationLibrary|null=null,psRaw='',psRequest:Promise<PlayStationLibrary|null>|null=null,psGeneration=0;
export function refreshPlayStationLibrary(onCached?:(value:PlayStationLibrary)=>void):Promise<PlayStationLibrary|null>{
 if(!password)return Promise.resolve(null);
 if(psRequest)return psRequest;
 const secret=password,generation=psGeneration,scope=records[0]?.profile.xuid,key='playlog-playstation-encrypted-v1:'+scope;
 const current=()=>password===secret&&generation===psGeneration;
 const read=async(raw:string)=>{
  if(raw===psRaw&&psCache)return current()?psCache:null;
  const next=normalizePlayStationLibrary(await decryptVault(JSON.parse(raw),secret),import.meta.env.BASE_URL);
  if(current()&&(!psCache||next.fetchedAt>=psCache.fetchedAt)){psCache=next;psRaw=raw;}
  return current()?psCache:null;
 };
 const task=(async()=>{
  if(!psCache&&scope)try{const raw=localStorage.getItem(key);if(raw){const cached=await read(raw);if(cached&&current())onCached?.(cached);}}catch{}
  try{
   const response=await fetch(import.meta.env.BASE_URL+'playstation-vault.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!response.ok)return current()?psCache:null;
   const raw=await response.text();if(raw.length>20_000_000)return current()?psCache:null;
   const next=await read(raw);if(next&&current()&&raw===psRaw&&scope)try{localStorage.setItem(key,raw);}catch{}
   return next;
  }catch{return current()?psCache:null;}
 })();
 psRequest=task;void task.finally(()=>{if(psRequest===task)psRequest=null;});return task;
}

const cartridgeCloudUrl=(import.meta.env.VITE_CARTRIDGE_PREFS_URL||'').replace(/\/+$/,'');
let cartridgeCacheTail:Promise<unknown>=Promise.resolve();
function cartridgeCacheOperation<T>(task:()=>Promise<T>):Promise<T>{const p=cartridgeCacheTail.then(task,task);cartridgeCacheTail=p.catch(()=>{});return p;}
function cartridgeContext(){const scope=records[0]?.profile.xuid,secret=password;if(!scope||!secret)throw Error('请先解锁游戏档案。');return {scope,secret};}
async function cartridgeRequest(path:string,body:Record<string,unknown>){const proof=await archiveOwnerProof();const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{const response=await fetch(cartridgeCloudUrl+'/api/cartridges/'+path,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,ownerProof:proof}),cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('卡带版本云同步失败（HTTP '+response.status+'）');return await response.json();}finally{clearTimeout(timeout);}}
export async function loadCartridgePreferences(ids:readonly string[],onCached?:(value:CartridgePreferences)=>void):Promise<{preferences:CartridgePreferences;error:string}>{
 const {scope,secret}=cartridgeContext();
 const local=await cartridgeCacheOperation(()=>readCartridgePreferences(scope,secret,localStorage)).catch(()=>({} as CartridgePreferences));
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 onCached?.(local);
 if(!cartridgeCloudUrl)return {preferences:local,error:''};
 try{let remote:CartridgePreferences={};const unique=[...new Set(ids)].filter(isCartridgeId);for(let i=0;i<unique.length;i+=35){const result=await cartridgeRequest('read',{ids:unique.slice(i,i+35)});remote=mergeCartridgePreferences(remote,normalizeCartridgePreferences(result.preferences));}
  if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
  const merged=await cartridgeCacheOperation(async()=>{const latest=await readCartridgePreferences(scope,secret,localStorage).catch(()=>local);const result=mergeCartridgePreferences(latest,remote);if(result!==latest)await saveCartridgePreferences(scope,secret,result,localStorage).catch(()=>{});return result;});return {preferences:merged,error:''};
 }catch{return {preferences:local,error:'云端版本暂不可用，当前显示本机已保存设置。'};}
}
export async function writeCartridgePreference(id:string,kind:CartridgeKind,selection:CartridgeSelection={}):Promise<CartridgeChoice>{
 if(!isCartridgeId(id)||!isCartridgeKind(kind))throw Error('卡带版本格式无效。');const {scope,secret}=cartridgeContext();let choice:CartridgeChoice=normalizeCartridgePreferences({[id]:{kind,updatedAt:Date.now(),...(selection.region?{region:selection.region}:{}),...(selection.code?{code:selection.code}:{})}})[id];
 if(cartridgeCloudUrl){const result=await cartridgeRequest('write',{id,kind,...selection});choice=normalizeCartridgePreferences({[id]:result.choice})[id];if(choice.kind!==kind||(selection.region!==undefined&&(choice.region??null)!==selection.region)||(selection.code!==undefined&&(choice.code??null)!==selection.code))throw Error('云端版本写入结果不一致。');}
 if(password!==secret||records[0]?.profile.xuid!==scope)throw Error('档案已切换。');
 await cartridgeCacheOperation(async()=>{const current=await readCartridgePreferences(scope,secret,localStorage).catch(()=>({} as CartridgePreferences));await saveCartridgePreferences(scope,secret,mergeCartridgePreferences(current,{[id]:choice}),localStorage);}).catch(e=>{if(!cartridgeCloudUrl)throw e;});return choice;
}
