// Persist only the short-lived login session, never the callback or a credential.
export type NintendoAuthSession={sessionId:string;authorizationUrl:string;expiresAt:number};
export const NINTENDO_AUTH_SESSION_KEY='playlog-nintendo-auth-session-v2';
type StoragePort=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
function stores():StoragePort[]{const result:StoragePort[]=[];try{result.push(localStorage);}catch{}try{result.push(sessionStorage);}catch{}return result;}
export function readNintendoAuthSession(storage:StoragePort[]=stores(),now=Date.now()):NintendoAuthSession|null{
 for(const item of storage){
  try{
   const value=JSON.parse(item.getItem(NINTENDO_AUTH_SESSION_KEY)||'null');
   if(value&&typeof value.sessionId==='string'&&typeof value.authorizationUrl==='string'&&Number.isFinite(value.expiresAt)&&value.expiresAt>now&&new URL(value.authorizationUrl).origin==='https://accounts.nintendo.com')return value;
   item.removeItem(NINTENDO_AUTH_SESSION_KEY);
  }catch{}
 }
 return null;
}
export function writeNintendoAuthSession(session:NintendoAuthSession|null,storage:StoragePort[]=stores()){
 for(const item of storage){try{if(session)item.setItem(NINTENDO_AUTH_SESSION_KEY,JSON.stringify(session));else item.removeItem(NINTENDO_AUTH_SESSION_KEY);}catch{}}
}
export function hasPendingNintendoAuthorization(){return !!readNintendoAuthSession();}
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
// Domain-separated proof from the existing archive password. This proof cannot
// decrypt the archive. Only its SHA-256 verifier is provisioned to the Worker.
export async function deriveNintendoOwnerProof(password:string){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:new TextEncoder().encode('sonder98/xbox-playlog-pages:nintendo-owner:v1')},material,256));
}
export async function nintendoOwnerProofDigest(proof:string){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof)));}

const JOB_KEY='playlog-nintendo-auth-job-v1';
export type NintendoAuthJob={jobId:string;expiresAt:number};
export function readNintendoAuthJob():NintendoAuthJob|null{
 for(const store of stores()){try{const v=JSON.parse(store.getItem(JOB_KEY)||'null');if(v&&typeof v.jobId==='string'&&/^[0-9a-f-]{36}$/i.test(v.jobId)&&Number.isFinite(v.expiresAt)&&v.expiresAt>Date.now())return v;store.removeItem(JOB_KEY);}catch{}}
 return null;
}
export function writeNintendoAuthJob(job:NintendoAuthJob|null){
 for(const store of stores()){try{if(job)store.setItem(JOB_KEY,JSON.stringify(job));else store.removeItem(JOB_KEY);}catch{}}
}
