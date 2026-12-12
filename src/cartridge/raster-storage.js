// Disposable encrypted cache, never a source of game or edition records.
const DB='playlog-cartridge-raster-v1',STORE='faces',MAX_ENTRIES=96,MAX_BYTES=1024*1024,MAX_AGE=7*86400000;
export const RASTER_VERSION='v6.6-1'; // bump when the face painter/material changes
const text=new TextEncoder();
let session=null,epoch=0;
export function rasterSessionEpoch(){return epoch;}
export async function deriveRasterKeys(secret,scope){
 const password=await crypto.subtle.importKey('raw',text.encode(secret),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:text.encode('playlog-cartridge-raster-v1:'+scope)},password,256);
 const root=await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);
 const params=info=>({name:'HKDF',hash:'SHA-256',salt:text.encode(DB),info:text.encode(info)});
 const [lookup,cipher]=await Promise.all([
  crypto.subtle.deriveKey(params('lookup'),root,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']),
  crypto.subtle.deriveKey(params('cipher'),root,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 ]);
 return {lookup,cipher};
}
export function configureRasterStorage(scope,secret){
 epoch++;session=null;
 if(!scope||!secret||typeof indexedDB==='undefined')return;
 session={keys:deriveRasterKeys(secret,scope).catch(()=>null)};
}
export async function rasterStorageId(keys,spec){
 const signature=await crypto.subtle.sign('HMAC',keys.lookup,text.encode(RASTER_VERSION+':'+spec));
 return Array.from(new Uint8Array(signature),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function sealRaster(keys,id,bytes){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:text.encode(id)},keys.cipher,bytes);
 return {iv,ciphertext};
}
export function openRaster(keys,id,record){
 return crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:text.encode(id)},keys.cipher,record.ciphertext);
}
function database(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(DB,1);let blocked=false;
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE).createIndex('used','used');
  request.onblocked=()=>{blocked=true;reject(Error('Raster cache blocked'));};
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{if(blocked)request.result.close();else resolve(request.result);};
 });
}
async function transact(mode,operation){
 const db=await database();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
  let value;tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(tx.error||Error('Raster cache transaction aborted'));
  try{operation(store,v=>{value=v;});}catch(error){tx.abort();reject(error);}
 });}finally{db.close();}
}
async function context(spec){
 const active=session;if(!active)return null;
 const keys=await active.keys;if(!keys||active!==session)return null;
 const id=await rasterStorageId(keys,spec);
 return active===session?{active,keys,id}:null;
}
export async function readStoredRaster(spec){
 try{
  const ctx=await context(spec);if(!ctx)return null;
  const {active,keys,id}=ctx;
  const entry=await transact('readonly',(store,done)=>{const req=store.get(id);req.onsuccess=()=>done(req.result);});
  if(active!==session||!entry||!Number.isFinite(entry.created)||Date.now()-entry.created>MAX_AGE||Date.now()<entry.created||entry.ciphertext?.byteLength>MAX_BYTES+16)return null;
  const bytes=await openRaster(keys,id,entry);if(active!==session)return null;
  void transact('readwrite',(store,done)=>{const req=store.get(id);req.onsuccess=()=>{const next=req.result;if(next&&next.created===entry.created){next.used=Date.now();store.put(next,id);}done();};}).catch(()=>{});
  return new Blob([bytes],{type:'image/png'});
 }catch{return null;}
}
export async function writeStoredRaster(spec,canvas){
 try{
  const ctx=await context(spec);if(!ctx)return false;
  const {active,keys,id}=ctx;
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob||blob.size>MAX_BYTES||active!==session)return false;
  const encrypted=await sealRaster(keys,id,await blob.arrayBuffer());if(active!==session)return false;
  await transact('readwrite',(store,done)=>{
   const now=Date.now();store.put({...encrypted,created:now,used:now},id);
   const count=store.count();count.onsuccess=()=>{
    let excess=count.result-MAX_ENTRIES;if(excess<=0){done();return;}
    const cursor=store.index('used').openKeyCursor();
    cursor.onsuccess=()=>{const item=cursor.result;if(!item||excess<=0){done();return;}store.delete(item.primaryKey);excess--;item.continue();};
   };
  });
  return active===session;
 }catch{return false;}
}
