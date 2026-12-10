import {decryptVault,encryptVault} from './crypto';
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
let records:RecordData[]=[],password='',cloudLatestAt='';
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
async function applyDecryptedVault(secret:string,envelope:unknown,payload:any,fromCache=false){if(!Array.isArray(payload.records))throw Error('记录内容无效。');const cloud=payload.records.map((r:any)=>{const valid=validateRecord(r);if(typeof r.id!=='string'||!Number.isFinite(Date.parse(r.at)))throw Error('记录时间无效。');return {...valid,id:r.id,at:r.at};});const local=localStorage.getItem(localKey);let extra:RecordData[]=[];if(local){try{extra=(await decryptVault(JSON.parse(local),secret)).records||[]}catch{throw Error('本机加密导入记录与当前密码不匹配，请先导出或清除本机记录。');}}if(password!==secret){nintendoOwnerProofPromise=null;nintendoGeneration++;nintendoCache=null;nintendoEnvelopeRaw='';nintendoRequest=null;playstationGeneration++;playstationCache=null;playstationEnvelopeRaw='';playstationRequest=null;}password=secret;void prepareNintendoOwnerProof(secret).catch(()=>{});cloudLatestAt=cloud[0]?.at||'';dailyPlaytime=payload.playtimeLedger||null;pcMetascores=validatedPcMetascores(payload.metacriticScores);records=[...new Map([...extra,...cloud].map(r=>[r.id,r])).values()].sort((a,b)=>b.at.localeCompare(a.at));if(!fromCache)await saveEncryptedHistory(envelope);}
export async function unlock(secret:string,envelope:unknown,{fromCache=false}:{fromCache?:boolean}={}){
 await applyDecryptedVault(secret,envelope,await decryptVault(envelope,secret),fromCache);
}
/** A cached archive can open immediately, but an hour-old copy must verify
 * the real encrypted vault rather than trusting a potentially stale marker. */
export function needsFullCloudCheckOnOpen(){return cachedSnapshotNeedsFullCheck(cloudLatestAt);}
let nintendoCache:NintendoLibrary|null=null,nintendoEnvelopeRaw='',nintendoRequest:Promise<NintendoLibrary|null>|null=null;
let nintendoGeneration=0;
let playstationCache:PlayStationLibrary|null=null,playstationEnvelopeRaw='',playstationRequest:Promise<PlayStationLibrary|null>|null=null;
let playstationGeneration=0;
export function lock(){nintendoGeneration++;nintendoCache=null;nintendoEnvelopeRaw='';nintendoRequest=null;playstationGeneration++;playstationCache=null;playstationEnvelopeRaw='';playstationRequest=null;records=[];password='';nintendoOwnerProofPromise=null;cloudLatestAt='';dailyPlaytime=null;pcMetascores={};}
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
 // A small public marker avoids re-downloading the entire encrypted history
 // when an already-open PWA is resumed or the Manage tab is visited.
 // Third-party vault endpoints are checked directly because their release
 // timeline may differ from the Pages status marker.
 if(cloudVaultUrl()===import.meta.env.BASE_URL+'vault.json'){
  try{
   const status=await fetch(import.meta.env.BASE_URL+'status.json?check='+Date.now(),{cache:'no-store'});
   if(status.ok&&publishedSnapshotNewer(await status.json(),cloudLatestAt)===false&&!force)return null;
  }catch{/* Old/missing status: use the encrypted cloud snapshot as before. */}
 }
 const response=await fetch(cloudVaultUrl()+'?refresh='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw Error('还无法从网站获取最新快照。');
 const envelope=await response.json();
 const payload=await decryptVault(envelope,password);
 if(!Array.isArray(payload.records)||typeof payload.records[0]?.at!=='string')throw Error('新快照格式无效。');
 const nextTime=Date.parse(payload.records[0].at),oldTime=Date.parse(cloudLatestAt||'');
 if(!Number.isFinite(nextTime)||nextTime<=oldTime)return null;
 await applyDecryptedVault(password,envelope,payload);
 return records;
}

export function loadDesignPreview(preview:RecordData[]){if(!import.meta.env.DEV)throw Error('Preview unavailable');records=preview;password='local-preview-only';dailyPlaytime=null;pcMetascores={};designPreferences={hiddenGameIds:[]};}

/** Independent Nintendo archive: Xbox unlock and refresh never depend on it. */
export function refreshNintendoLibrary():Promise<NintendoLibrary|null>{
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
  if(!nintendoCache&&scope){try{const raw=localStorage.getItem(key);if(raw)await read(raw);}catch{}}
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


/** Independent encrypted PlayStation archive; never merges PSN IDs into the Xbox snapshot. */
export function refreshPlayStationLibrary():Promise<PlayStationLibrary|null>{
 if(!password)return Promise.resolve(null);
 if(playstationRequest)return playstationRequest;
 const secret=password,generation=playstationGeneration;
 const stillCurrent=()=>password===secret&&playstationGeneration===generation;
 const read=async(raw:string)=>{
  if(raw===playstationEnvelopeRaw&&playstationCache)return playstationCache;
  const next=normalizePlayStationLibrary(await decryptVault(JSON.parse(raw),secret),import.meta.env.BASE_URL);
  if(stillCurrent()&&(!playstationCache||next.fetchedAt>=playstationCache.fetchedAt)){playstationCache=next;playstationEnvelopeRaw=raw;}
  return stillCurrent()?playstationCache:null;
 };
 const task=(async()=>{
  if(playstationCache)return playstationCache;
  try{
   const response=await fetch(import.meta.env.BASE_URL+'playstation-vault.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(45000)});
   if(!response.ok)return stillCurrent()?playstationCache:null;
   const raw=await response.text();
   if(raw.length>120_000_000)return stillCurrent()?playstationCache:null;
   return await read(raw);
  }catch{return stillCurrent()?playstationCache:null;}
 })();
 playstationRequest=task;
 void task.finally(()=>{if(playstationRequest===task)playstationRequest=null;});
 return task;
}
