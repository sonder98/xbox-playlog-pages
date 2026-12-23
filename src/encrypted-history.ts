import {isVaultEnvelope,type Envelope} from './crypto';

// The original Xbox key and database version are intentionally unchanged.
// Auxiliary entries contain only authenticated encrypted envelopes, scoped by Xbox account.
const databaseName='playlog-encrypted-history-v1',storeName='snapshots',latestKey='latest';
function openDatabase():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(databaseName,1);
  let expired=false;
  const fail=()=>{expired=true;clearTimeout(timer);reject(Error('本机档案缓存暂不可用。'));};
  const timer=setTimeout(fail,2000);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName);};
  request.onsuccess=()=>{clearTimeout(timer);if(expired)request.result.close();else resolve(request.result);};
  request.onerror=fail;request.onblocked=fail;
 });
}
async function readEntry(key:string):Promise<unknown>{
 if(typeof indexedDB==='undefined')return null;
 let db:IDBDatabase;
 try{db=await openDatabase();}catch{return null;}
 try{return await new Promise<unknown>((resolve,reject)=>{
  const tx=db.transaction(storeName,'readonly'),request=tx.objectStore(storeName).get(key);
  const timer=setTimeout(()=>{try{tx.abort();}catch{}reject(Error('缓存读取超时'));},2000);
  tx.oncomplete=()=>{clearTimeout(timer);resolve(request.result);};
  tx.onerror=tx.onabort=()=>{clearTimeout(timer);reject(tx.error);};
 });}catch{return null;}finally{db.close();}
}
async function writeEntry(key:string,value:unknown,current=()=>true):Promise<boolean>{
 if(typeof indexedDB==='undefined'||!current())return false;
 let db:IDBDatabase;
 try{db=await openDatabase();}catch{return false;}
 try{
  if(!current())return false;
  return await new Promise<boolean>((resolve)=>{
   const tx=db.transaction(storeName,'readwrite');
   const timer=setTimeout(()=>{try{tx.abort();}catch{}resolve(false);},2000);
   tx.oncomplete=()=>{clearTimeout(timer);resolve(true);};
   tx.onerror=tx.onabort=()=>{clearTimeout(timer);resolve(false);};
   tx.objectStore(storeName).put(value,key);
  });
 }catch{return false;}finally{db.close();}
}
export async function readEncryptedHistory():Promise<Envelope|null>{
 const cached=await readEntry(latestKey);return isVaultEnvelope(cached)?cached:null;
}
/** Called only after successfully decrypting and validating a cloud envelope. */
export async function saveEncryptedHistory(envelope:unknown,current?:()=>boolean):Promise<void>{
 if(isVaultEnvelope(envelope))await writeEntry(latestKey,envelope,current);
}
export type AuxiliaryPlatform='nintendo'|'playstation'|'steam';
const platformKey=(platform:AuxiliaryPlatform,scope:string)=>'aux:'+platform+':'+scope;
export async function readEncryptedPlatform(platform:AuxiliaryPlatform,scope:string):Promise<string|null>{
 const raw=await readEntry(platformKey(platform,scope));return typeof raw==='string'?raw:null;
}
export async function saveEncryptedPlatform(platform:AuxiliaryPlatform,scope:string,raw:string,current:()=>boolean):Promise<boolean>{
 // The caller has already authenticated the envelope and normalized the payload.
 return writeEntry(platformKey(platform,scope),raw,current);
}
