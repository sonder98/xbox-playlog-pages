const origins=new Set(['https://sonder98.github.io','https://gametime-sonder98.pages.dev','http://localhost:5173','http://127.0.0.1:4173']);
const kinds=new Set(['unknown','physical1','physical2','digital1','digital2']);
const regions=new Set(['JPN','CHT','USA','EUR','KOR','ASI','AUS']);
const codeOK=v=>typeof v==='string'&&/^(?:LA-H-[A-Z0-9]{5}-[A-Z]{3}[0-9]?|L[BNP]-[A-Z0-9]{5}-(?:[A-Z]{3}|[A-Z]{2}[0-9])-[0-9])$/.test(v)&&!/(?:XXXXX|XXX)/.test(v);
const idOK=id=>typeof id==='string'&&/^nintendo:(?:title|game):[A-Za-z0-9_-]{1,100}$/.test(id);
const enc=new TextEncoder(),dec=new TextDecoder();
const sha=async text=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text)));
const hex=b=>Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');
const b64=b=>btoa(Array.from(b,x=>String.fromCharCode(x)).join('')),un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const fail=(status,message)=>Object.assign(new Error(message),{status});
function reply(request,body,status=200){
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
 const origin=request.headers.get('Origin');if(origins.has(origin))Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'});
 return new Response(status===204?null:JSON.stringify(body),{status,headers});
}
async function owner(env,proof){
 if(!env.OWNER_VERIFIER||!env.CARTRIDGE_PREFS)throw fail(503,'Storage unavailable');
 if(typeof proof!=='string'||! /^[a-f0-9]{64}$/.test(proof))throw fail(401,'Owner authorization required');
 const expected=await env.OWNER_VERIFIER.get('nintendo:owner-proof-digest');if(!expected)throw fail(503,'Owner verifier unavailable');
 const actual=hex(await sha(proof));let d=actual.length^expected.length;
 for(let i=0;i<actual.length;i++)d|=actual.charCodeAt(i)^(expected.charCodeAt(i)||0);
 if(d)throw fail(403,'Owner authorization rejected');
 return crypto.subtle.importKey('raw',await sha('playlog:cartridge-preferences:key:v1:'+proof),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
const storageKey=async(proof,id)=>'edition:'+hex(await sha('playlog:cartridge-preferences:id:v1:'+proof+':'+id));
async function readOne(env,key,proof,id){
 const name=await storageKey(proof,id),raw=await env.CARTRIDGE_PREFS.get(name);if(!raw)return null;
 const v=JSON.parse(raw);if(v.version!==1)throw Error('Invalid stored preference');
 const value=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv),additionalData:enc.encode(name)},key,un64(v.ciphertext))));
 if(!kinds.has(value.kind)||!Number.isSafeInteger(value.updatedAt)||value.region!=null&&!regions.has(value.region)||value.code!=null&&(!codeOK(value.code)||!value.region)||(!value.kind.startsWith('physical')&&(value.region!=null||value.code!=null)))throw Error('Invalid stored preference');return value;
}
const displayId=id=>typeof id==='string'&&(/^[0-9]{1,20}$/.test(id)||idOK(id)||/^playstation:(?:concept|title):[A-Za-z0-9_-]{1,100}$/.test(id)||/^steam:[1-9]\d{0,11}$/.test(id));
const steamAppIdOK=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999999;
const steamGridIdOK=v=>v===null||Number.isSafeInteger(v)&&v>0&&v<=2147483647;
const steamCoverStorageKey=async(proof,appid)=>'steam-cover:'+hex(await sha('playlog:steam-cover-preferences:id:v1:'+proof+':'+appid));
async function readSteamCoverOne(env,key,proof,appid){
 const name=await steamCoverStorageKey(proof,appid),raw=await env.CARTRIDGE_PREFS.get(name);if(!raw)return null;
 const envelope=JSON.parse(raw);if(envelope.version!==1)throw Error('Invalid Steam cover preference');
 const value=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(envelope.iv),additionalData:enc.encode(name)},key,un64(envelope.ciphertext))));
 if(!steamGridIdOK(value.gridId)||!Number.isSafeInteger(value.updatedAt)||value.updatedAt<0)throw Error('Invalid Steam cover preference');
 return value;
}
async function readSteamCovers(env,key,proof,appids){
 if(!Array.isArray(appids)||appids.length>35||appids.some(id=>!steamAppIdOK(id)))throw fail(400,'Invalid Steam AppIDs');
 const values=await Promise.all([...new Set(appids)].map(async appid=>[String(appid),await readSteamCoverOne(env,key,proof,appid)]));
 return {preferences:Object.fromEntries(values.filter(([,value])=>value!==null))};
}
async function writeSteamCoverOne(env,key,proof,body){
 const {appid,gridId,updatedAt}=body;
 if(!steamAppIdOK(appid)||!steamGridIdOK(gridId)||!Number.isSafeInteger(updatedAt)||updatedAt<0||updatedAt>Date.now()+300000)throw fail(400,'Invalid Steam cover preference');
 const prior=await readSteamCoverOne(env,key,proof,appid);
 if(prior?.gridId===gridId)return prior;
 const preference={gridId,updatedAt:Math.max(Date.now(),(prior?.updatedAt||0)+1,updatedAt)};
 const name=await steamCoverStorageKey(proof,appid),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(name)},key,enc.encode(JSON.stringify(preference)));
 await env.CARTRIDGE_PREFS.put(name,JSON.stringify({version:1,iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext))}));
 return preference;
}
async function writeSteamCovers(env,key,proof,body){
 const items=Array.isArray(body.preferences)?body.preferences:[body];
 if(!items.length||items.length>35||items.some(item=>!item||typeof item!=='object'||Array.isArray(item)||!steamAppIdOK(item.appid)||!steamGridIdOK(item.gridId)||!Number.isSafeInteger(item.updatedAt)||item.updatedAt<0||item.updatedAt>Date.now()+300000)||new Set(items.map(item=>item.appid)).size!==items.length)throw fail(400,'Invalid Steam cover preferences');
 const values=await Promise.all(items.map(async item=>[String(item.appid),await writeSteamCoverOne(env,key,proof,item)]));
 return Array.isArray(body.preferences)?{preferences:Object.fromEntries(values)}:{preference:values[0][1]};
}
async function display(env,key,proof,body){
 const {scope,legacy=[],hide=[],show=[],revision=0}=body;
 if(typeof scope!=='string'||!/^\d{1,20}$/.test(scope)||![legacy,hide,show].every(ids=>Array.isArray(ids)&&ids.length<=5000&&ids.every(displayId)))throw fail(400,'Invalid display preferences');
 const name=await storageKey(proof,'display:'+scope),additionalData=enc.encode(name);
 const raw=await env.CARTRIDGE_PREFS.get(name);
 let state={hidden:[],shown:[],revision:0};
 if(raw){
  const {iv,ciphertext}=JSON.parse(raw);
  state=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv),additionalData},key,un64(ciphertext))));
 }
 if(revision>state.revision)throw fail(409,'Waiting for replication');
 const hidden=new Set(state.hidden),shown=new Set(state.shown);
 for(const id of legacy)if(!shown.has(id))hidden.add(id);
 for(const id of hide){hidden.add(id);shown.delete(id);}
 for(const id of show){shown.add(id);hidden.delete(id);}
 if(hidden.size>5000)throw fail(400,'Too many games');
 if(hidden.size!==state.hidden.length||hide.length||show.length){
  state={hidden:[...hidden],shown:[...shown],revision:Math.max(Date.now(),state.revision+1)};
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,enc.encode(JSON.stringify(state)));
  await env.CARTRIDGE_PREFS.put(name,JSON.stringify({iv:b64(iv),ciphertext:b64(new Uint8Array(data))}));
 }
 return {hiddenGameIds:state.hidden,revision:state.revision};
}
export default {async fetch(request,env){
 const origin=request.headers.get('Origin');if(origin&&!origins.has(origin))return reply(request,{error:'Forbidden'},403);
 const path=new URL(request.url).pathname;if(path==='/health'&&request.method==='GET')return reply(request,{ok:!!env.OWNER_VERIFIER&&!!env.CARTRIDGE_PREFS,schema:1,service:'cartridge-preferences'},env.OWNER_VERIFIER&&env.CARTRIDGE_PREFS?200:503);if(!['/api/cartridges/display','/api/cartridges/read','/api/cartridges/write','/api/cartridges/steam-covers/read','/api/cartridges/steam-covers/write'].includes(path))return reply(request,{error:'Not found'},404);
 if(request.method==='OPTIONS')return reply(request,null,204);
 if(request.method!=='POST')return reply(request,{error:'Method not allowed'},405);
 try{
  const bytes=await request.arrayBuffer();if(bytes.byteLength>(path.endsWith('/display')?1500000:16000))throw fail(413,'Request too large');
  let body;try{body=JSON.parse(dec.decode(bytes));}catch{throw fail(400,'Invalid request');}
  const proof=body?.ownerProof,key=await owner(env,proof);
  if(path.endsWith('/display'))return reply(request,await display(env,key,proof,body));
  if(path==='/api/cartridges/steam-covers/read')return reply(request,await readSteamCovers(env,key,proof,body.appids));
  if(path==='/api/cartridges/steam-covers/write')return reply(request,await writeSteamCovers(env,key,proof,body));
  if(path.endsWith('/read')){
   if(!Array.isArray(body.ids)||body.ids.length>35||body.ids.some(id=>!idOK(id)))throw fail(400,'Invalid game IDs');
   const values=await Promise.all([...new Set(body.ids)].map(async id=>[id,await readOne(env,key,proof,id)]));
   return reply(request,{preferences:Object.fromEntries(values.filter(([,v])=>v!==null))});
  }
  if(!idOK(body.id)||!kinds.has(body.kind))throw fail(400,'Invalid edition');
  const prior=await readOne(env,key,proof,body.id);
  if(body.region!=null&&!regions.has(body.region)||body.code!=null&&!codeOK(body.code)||(!body.kind.startsWith('physical')&&(body.region!=null||body.code!=null)))throw fail(400,'Invalid cartridge region or code');
  const sameKind=prior?.kind===body.kind;
  const region=body.kind.startsWith('physical')?(body.region!==undefined?body.region:sameKind?prior.region:null):null;
  const code=region?(body.code!==undefined?body.code:sameKind&&prior.region===region?prior.code:null):null;
  if(body.code!=null&&!region)throw fail(400,'Cartridge region required');
  const choice={kind:body.kind,updatedAt:Math.max(Date.now(),(prior?.updatedAt||0)+1),...(region?{region}:{}),...(code?{code}:{})};
  if(prior?.kind===choice.kind&&prior?.region===choice.region&&prior?.code===choice.code)return reply(request,{choice:prior});
  const name=await storageKey(proof,body.id),iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(name)},key,enc.encode(JSON.stringify(choice)));
  await env.CARTRIDGE_PREFS.put(name,JSON.stringify({version:1,iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext))}));
  return reply(request,{choice});
 }catch(e){return reply(request,{error:e.status?e.message:'Cartridge preference service unavailable'},e.status||503);}
}};
