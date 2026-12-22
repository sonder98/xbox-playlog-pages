import {createHash} from 'node:crypto';
const MAX_ITEM=1024*1024,MAX_TOTAL=40*1024*1024;
const allowed=v=>{try{const u=new URL(v);return u.protocol==='https:'&&/(^|\.)(steamstatic\.com|akamaihd\.net|steampowered\.com|steamusercontent\.com)$/.test(u.hostname)?u.href:null;}catch{return null;}};
const keyFor=url=>createHash('sha256').update(url).digest('hex');
async function getImage(url,fetcher){
 try{
  const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
  const type=r.headers.get('content-type')?.split(';')[0];
  if(!r.ok||!['image/jpeg','image/png','image/webp','image/gif'].includes(type)||Number(r.headers.get('content-length'))>MAX_ITEM||!r.body)return null;
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_ITEM){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  if(!size)return null;
  return {type,size,data:Buffer.concat(chunks).toString('base64')};
 }catch{return null;}
}
export async function cacheSteamArtwork(report,previous={},fetcher=fetch,budget=MAX_TOTAL){
 const urls=new Set(),add=v=>{const u=allowed(v);if(u)urls.add(u);};
 const titles=[...report.games].sort((a,b)=>(b.minutes??0)-(a.minutes??0));
 for(const g of titles){add(g.header);add(g.capsule);add(g.libraryPortrait);}
 for(const g of titles)for(const a of g.achievements?.items??[])if(a.unlocked)add(a.icon);
 for(const g of titles)for(const a of g.achievements?.items??[]){add(a.icon);add(a.lockedIcon);}
 const cache={};let bytes=0,cursor=0;const queue=[...urls];const deadline=Date.now()+180000;let requests=0;
 await Promise.all(Array.from({length:4},async()=>{
  while(cursor<queue.length&&bytes<budget&&Date.now()<deadline){
   const url=queue[cursor++],key=keyFor(url);
   const old=previous[key];
   const reusable=old&&Number.isSafeInteger(old.size)&&old.size>0&&old.size<=MAX_ITEM&&typeof old.data==='string'&&old.data.length<=Math.ceil(MAX_ITEM/3)*4&&['image/jpeg','image/png','image/webp','image/gif'].includes(old.type);
   if(!reusable&&requests>=1000)continue;
   if(!reusable)requests++;
   const item=reusable?old:await getImage(url,fetcher);
   if(item&&bytes+item.size<=budget){cache[key]=item;bytes+=item.size;}
  }
 }));
 return {cache,coverage:{requested:urls.size,cached:Object.keys(cache).length,bytes,requests}};
}
