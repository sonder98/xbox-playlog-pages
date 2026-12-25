// A public marker is only a bandwidth hint, never proof of valid game data.
// A full read always authenticates the encrypted payload before replacing state.
import type {AuxiliaryPlatform} from './encrypted-history.ts';
export type ArchiveCheck=boolean|'pull';
type Context={scope:string;secret:string};
type Library={fetchedAt:string};
type Dependencies<T extends Library>={
 platform:AuxiliaryPlatform;base:string;request:typeof fetch;
 readLocal:(scope:string)=>Promise<string|null>;
 readLegacy:(scope:string)=>string|null;
 saveLocal:(scope:string,raw:string,current:()=>boolean)=>Promise<unknown>;
 decode:(raw:string,secret:string)=>Promise<T>;
 now?:()=>number;
};
const MAX_RAW=20_000_000,FULL_INTERVAL=15*60_000,STALE_START=70*60_000;
export async function archiveDigest(raw:string){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
export function matchingArchiveMarker(value:unknown,platform:AuxiliaryPlatform,digest:string){
 const marker=value as {version?:unknown;platform?:unknown;sha256?:unknown}|null;
 return !!marker&&marker.version===1&&marker.platform===platform&&/^[a-f0-9]{64}$/.test(digest)&&marker.sha256===digest;
}
export function createAuxiliaryArchive<T extends Library>(deps:Dependencies<T>){
 let generation=0,scope='',secret='',library:T|null=null,digest='',nextFullAt=0;
 let pending:{force:boolean;promise:Promise<T|null>;cached:Promise<T|null>}|null=null;
 let priming:Promise<T|null>|null=null;
 const now=deps.now||Date.now;
 function reset(){generation++;scope='';secret='';library=null;digest='';nextFullAt=0;pending=null;priming=null;}
 function prepare(context:Context){
  if(scope!==context.scope||secret!==context.secret){reset();scope=context.scope;secret=context.secret;}
  return !!scope&&!!secret;
 }
 async function accept(raw:string,password:string,current:()=>boolean){
  if(!raw||raw.length>MAX_RAW)throw Error('平台加密档案容量无效。');
  const hash=await archiveDigest(raw);
  if(!current())return false;
  if(library&&digest===hash)return true;
  const next=await deps.decode(raw,password);
  if(!current())return false;
  if(library&&Date.parse(next.fetchedAt)<Date.parse(library.fetchedAt))return false;
  library=next;digest=hash;
  return true;
 }
 function prime(context:Context):Promise<T|null>{
  if(!prepare(context))return Promise.resolve(null);
  if(library)return Promise.resolve(library);
  if(priming)return priming;
  const started=generation,owner=scope,password=secret;
  const current=()=>started===generation&&scope===owner&&secret===password;
  priming=(async()=>{
   try{const raw=await deps.readLocal(owner);if(raw&&current())await accept(raw,password,current);}catch{}
   if(!current())return null;
   if(!library){
    try{const legacy=deps.readLegacy(owner);if(legacy&&await accept(legacy,password,current)&&current())void deps.saveLocal(owner,legacy,current).catch(()=>{});}catch{}
   }
   if(!current())return null;
   const cached=library as T|null;
   if(cached)nextFullAt=now()-Date.parse(cached.fetchedAt)>=STALE_START?0:now()+FULL_INTERVAL;
   return cached;
  })();
  return priming;
 }
 function refresh(context:Context,onCached?:(value:T)=>void,check:ArchiveCheck=false):Promise<T|null>{
  const force=check===true;
  const strict=force||check==='pull';
  if(!prepare(context))return Promise.resolve(null);
  if(pending){
   if(force&&!pending.force){
    const requestedGeneration=generation;
    return pending.promise.catch(()=>null).then(()=>requestedGeneration===generation&&scope===context.scope&&secret===context.secret?refresh(context,onCached,true):null);
   }
   return strict?pending.promise:pending.cached;
  }
  const started=generation,owner=scope,password=secret;
  const current=()=>started===generation&&scope===owner&&secret===password;
  async function run(){
   const cached=await prime(context);
   if(!current())return null;
   if(cached)onCached?.(cached);
   try{
    // An unchanged marker suppresses the full transfer and PBKDF2 work. A
    // periodic direct read and forced sync checks bypass stale CDN markers.
    if(library&&!force&&now()<nextFullAt){
     try{
      const response=await deps.request(deps.base+deps.platform+'-status.json?check='+now(),{cache:'no-store',signal:AbortSignal.timeout(3000)});
      if(response.ok&&matchingArchiveMarker(await response.json(),deps.platform,digest))return current()?library:null;
     }catch{/* Old deployment, unavailable marker, or offline: direct fallback. */}
    }
    if(!current())return null;
    const response=await deps.request(deps.base+deps.platform+'-vault.json?check='+now(),{cache:'no-store',signal:AbortSignal.timeout(deps.platform==='steam'?30000:10000)});
    if(response.status===404&&!library)return null;
    if(!response.ok)throw Error('平台云端档案暂不可用。');
    const raw=await response.text(),before=digest;
    if(!await accept(raw,password,current)||!current())return current()?library:null;
    nextFullAt=now()+FULL_INTERVAL;
    if(before!==digest)void deps.saveLocal(owner,raw,current).catch(()=>{});
    return library;
   }catch(error){if(!current())return null;throw error;}
  }
  const task=run();
  const entry={force,promise:task,cached:task.catch(()=>current()?library:null)};pending=entry;
  const clear=()=>{if(pending===entry)pending=null;};
  void task.then(clear,clear);
  return strict?task:entry.cached;
 }
 return {prime,peek:()=>library,refresh,reset};
}
