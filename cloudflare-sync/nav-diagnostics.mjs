const names=new Set(['boot','route','scroll','touch-start','touch-move','touch-end','touch-cancel','pointer-start','pointer-move','pointer-end','wheel','show','hide-timer','keep-timer','route-hide','commit','pull-start','pull-take','pull-reset','pull-end','pull-cancel','refresh-start','refresh-result','refresh-end','reload','native-start','native-end','native-cancel','native-move','visibility','page-show','page-hide','render','heartbeat','upload']);
const origins=new Set(['https://sonder98.github.io','https://gametime-sonder98.pages.dev']);
const validEvent=(e,now)=>Array.isArray(e)&&e.length>=2&&e.length<=18&&Number.isSafeInteger(e[0])&&e[0]>=now-7*86400000&&e[0]<=now+300000&&names.has(e[1])&&e.slice(2).every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=10000000);
export default {async fetch(request,env){
 const origin=request.headers.get('Origin');
 const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origins.has(origin)?origin:'https://sonder98.github.io','X-Content-Type-Options':'nosniff'}});
 const path=new URL(request.url).pathname;
 if(path==='/health'&&request.method==='GET')return reply({ok:!!env.NAV_LOGS&&!!env.OWNER_VERIFIER,schema:1,schemas:[1,2],service:'nav-diagnostics'},env.NAV_LOGS&&env.OWNER_VERIFIER?200:503);
 if(path!=='/api/nav-diagnostics'||request.method!=='POST')return reply({error:'Not found'},404);
 if(!origins.has(origin))return reply({error:'Forbidden'},403);
 if(!env.NAV_LOGS||!env.OWNER_VERIFIER)return reply({error:'Unavailable'},503);
 try{
  if(Number(request.headers.get('Content-Length')||0)>24000)return reply({error:'Too large'},413);
  const reader=request.body?.getReader();if(!reader)return reply({error:'Invalid'},400);
  const chunks=[];let length=0;
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>24000){await reader.cancel();return reply({error:'Too large'},413);}chunks.push(value);}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply({error:'Invalid'},400);}
  const proof=body?.ownerProof;
  if(typeof proof!=='string'||! /^[a-f0-9]{64}$/.test(proof))return reply({error:'Unauthorized'},401);
  const expected=await env.OWNER_VERIFIER.get('nintendo:owner-proof-digest');
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))),x=>x.toString(16).padStart(2,'0')).join('');
  if(!expected)return reply({error:'Unavailable'},503);
  let difference=expected.length^actual.length;for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^(expected.charCodeAt(i)||0);
  if(difference)return reply({error:'Forbidden'},403);
  const {session,version,events}=body,now=Date.now(),schema=body.schema??1;
  if(typeof session!=='string'||! /^[a-f0-9-]{36}$/.test(session)||typeof version!=='string'||! /^[a-zA-Z0-9._-]{1,80}$/.test(version)||!Array.isArray(events)||!events.length||events.length>200||!events.every(e=>validEvent(e,now)))return reply({error:'Invalid events'},400);
  if(schema!==1&&schema!==2)return reply({error:'Invalid schema'},400);
  if(schema===2&&!events.every((e,i)=>e.length>=3&&Number.isSafeInteger(e.at(-1))&&e.at(-1)>0&&(!i||e.at(-1)>events[i-1].at(-1))))return reply({error:'Invalid sequence'},400);
  if(schema===1&&events.some(e=>e[1]==='heartbeat'||e[1]==='upload'))return reply({error:'Invalid schema'},400);
  const first=Math.min(...events.map(e=>e[0])),last=Math.max(...events.map(e=>e[0]));
  const range=schema===2?events[0].at(-1)+'-'+events.at(-1).at(-1)+':':'';
  const key='nav:'+new Date(first).toISOString().slice(0,10)+':'+session+':'+range+first;
  await env.NAV_LOGS.put(key,JSON.stringify({schema,session,version,received:now,first,last,events}),{expirationTtl:7*86400});
  return reply({ok:true});
 }catch{return reply({error:'Unavailable'},503);}
}};
