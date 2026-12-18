import type {NavEvent} from './nav-diagnostics';
export type Entry=[number,NavEvent,...number[]];
export type Batch={schema?:1|2;session:string;version:string;events:Entry[]};
export const LEGACY_KEY='playlog-nav-diagnostics-outbox-v1',PREFIX='playlog-nav-diagnostics-v2:',BATCH_PREFIX=PREFIX+'batch:',PENDING_PREFIX=PREFIX+'pending:';
export const MAX_AGE=7*86400000,MAX_BATCH=120,MAX_QUEUE_BYTES=480*1024;
export type StoredBatch={key:string;raw:string;batch:Batch;stored:boolean};
const first=(b:Batch)=>b.events[0][0];
const last=(b:Batch)=>b.events.at(-1)![0];
export const sequence=(e:Entry)=>e.at(-1)!;
export function batchKey(b:Batch){
 const range=b.schema===2?sequence(b.events[0])+'-'+sequence(b.events.at(-1)!):first(b)+'-'+last(b);
 return BATCH_PREFIX+b.session+':'+range;
}
export function priority(b:Batch){return b.events.some(e=>e[1]==='render'&&(e[2]===-1||(e[2]===1&&e[12]===0&&e[13]===0)));}
function valid(b:unknown):b is Batch{
 if(!b||typeof b!=='object')return false;
 const x=b as Batch;
 return typeof x.session==='string'&&typeof x.version==='string'&&Array.isArray(x.events)&&x.events.length>0&&x.events.length<=200&&x.events.every(e=>Array.isArray(e)&&Number.isFinite(e[0])&&typeof e[1]==='string');
}
export class DiagnosticQueue{
 items=new Map<string,StoredBatch>();
 storageErrors=0;
 dropped=0;
 private storage:Storage;
 private limit:number;
 constructor(storage:Storage,limit=MAX_QUEUE_BYTES){this.storage=storage;this.limit=limit;}
 private read(key:string){try{return this.storage.getItem(key);}catch{this.storageErrors++;return null;}}
 private write(key:string,raw:string){try{this.storage.setItem(key,raw);return true;}catch{this.storageErrors++;return false;}}
 private erase(key:string,raw:string){try{if(this.storage.getItem(key)===raw)this.storage.removeItem(key);}catch{this.storageErrors++;}}
 add(batch:Batch){
  const key=batchKey(batch),raw=JSON.stringify(batch),existing=this.items.get(key);
  if(existing?.stored&&existing.raw===raw)return true;
  const stored=this.write(key,raw);
  this.items.set(key,{key,raw,batch,stored});
  return stored;
 }
 checkpoint(session:string,batch:Batch|null){
  const key=PENDING_PREFIX+session;
  if(batch)this.write(key,JSON.stringify(batch));
  else{const raw=this.read(key);if(raw!==null)this.erase(key,raw);}
 }
 load(now:number,session:string){
  let keys:string[];
  try{keys=Array.from({length:this.storage.length},(_,i)=>this.storage.key(i)).filter((k):k is string=>!!k);}
  catch{this.storageErrors++;return;}
  const present=new Set(keys);
  for(const [key,item] of this.items)if(item.stored&&!present.has(key))this.items.delete(key);
  for(const key of keys){
   if(!key.startsWith(BATCH_PREFIX)&&!key.startsWith(PENDING_PREFIX))continue;
   const raw=this.read(key);if(raw===null)continue;
   try{
    const batch:unknown=JSON.parse(raw);
    if(!valid(batch)){this.erase(key,raw);continue;}
    if(key.startsWith(BATCH_PREFIX))this.items.set(key,{key,raw,batch,stored:true});
    else if(key!==PENDING_PREFIX+session&&now-last(batch)>90000){
     if(last(batch)<now-MAX_AGE){this.dropped+=batch.events.length;this.erase(key,raw);}
     else if(this.add(batch))this.erase(key,raw);
    }
   }catch{this.erase(key,raw);}
  }
  const legacy=this.read(LEGACY_KEY);
  if(legacy!==null)try{
   const batches:unknown=JSON.parse(legacy);
   if(Array.isArray(batches)){
    let saved=true;
    for(const b of batches)if(valid(b)){if(!this.add(b))saved=false;}
    if(saved)this.erase(LEGACY_KEY,legacy);
   }
  }catch{this.storageErrors++;}
 }
 remove(item:StoredBatch){
  if(this.items.get(item.key)?.raw!==item.raw)return;
  this.erase(item.key,item.raw);this.items.delete(item.key);
 }
 trim(now:number,protectedKey?:string){
  const ordered=[...this.items.values()].sort((a,b)=>Number(priority(a.batch))-Number(priority(b.batch))||first(a.batch)-first(b.batch));
  let bytes=ordered.reduce((n,x)=>n+2*(x.key.length+x.raw.length),0);
  for(const item of ordered){
   if(item.key===protectedKey)continue;
   if(first(item.batch)>=now-MAX_AGE&&bytes<=this.limit)continue;
   this.dropped+=item.batch.events.length;bytes-=2*(item.key.length+item.raw.length);this.remove(item);
  }
 }
 next(){return [...this.items.values()].sort((a,b)=>first(a.batch)-first(b.batch)||a.key.localeCompare(b.key))[0];}
}
export function clearDiagnosticStorage(storage:Storage){
 try{const keys=Array.from({length:storage.length},(_,i)=>storage.key(i));for(const key of keys)if(key&&(key===LEGACY_KEY||key.startsWith(PREFIX)))storage.removeItem(key);}catch{}
}
