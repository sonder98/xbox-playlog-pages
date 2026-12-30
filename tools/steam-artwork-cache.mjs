import {createHash} from 'node:crypto';
const MAX_ITEM=1024*1024,MAX_TOTAL=48*1024*1024;
const allowed=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&/(^|\.)(steamstatic\.com|akamaihd\.net|steampowered\.com|steamusercontent\.com)$/.test(u.hostname)?u.href:null;}catch{return null;}};
const keyFor=url=>createHash('sha256').update(url).digest('hex');
async function getImage(url,fetcher){
 try{
  let current=url,r;
  for(let hop=0;hop<=3;hop++){
   r=await fetcher(current,{redirect:'manual',signal:AbortSignal.timeout(10000)});
   if(![301,302,303,307,308].includes(r.status))break;
   const location=r.headers.get('location');
   if(!location)return null;
   current=allowed(new URL(location,current).href);if(!current)return null;
   if(hop===3)return null;
  }
  const type=r.headers.get('content-type')?.split(';')[0];
  if(!r.ok||!['image/jpeg','image/png','image/webp','image/gif'].includes(type)||Number(r.headers.get('content-length'))>MAX_ITEM||!r.body)return null;
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_ITEM){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  if(!size)return null;
  return {type,size,data:Buffer.concat(chunks).toString('base64')};
 }catch{return null;}
}
export async function cacheSteamArtwork(report,previous={},fetcher=fetch,budget=MAX_TOTAL){
 const active=new Set(),urls=new Set(),awards=new Set(),add=(set,v)=>{const u=allowed(v);if(u)set.add(u);};
 const titles=[...report.games].sort((a,b)=>(b.minutes??0)-(a.minutes??0));
 for(const g of titles)for(const a of g.achievements?.items??[]){
  add(active,a.unlocked?a.icon:a.lockedIcon||a.icon);
 }
 for(const g of titles)for(const progress of [g.achievements,...(g.accountRecords??[]).map(record=>record.achievements)])for(const a of progress?.items??[]){add(awards,a.icon);add(awards,a.lockedIcon);}
 for(const url of active)urls.add(url);
 for(const url of awards)urls.add(url);
 for(const g of titles){add(urls,g.header);add(urls,g.capsule);add(urls,g.libraryPortrait);}
 const cache={};let bytes=0,requests=0,cursor=0;
 const deadline=Date.now()+240000;
 // Reserve space for currently displayed icons before reusing inactive variants.
 for(const group of [active,[...urls].filter(url=>!active.has(url))]){
 const missing=[];
 cursor=0;
 for(const url of group){
  const key=keyFor(url),old=previous[key];
  const reusable=old&&Number.isSafeInteger(old.size)&&old.size>0&&old.size<=MAX_ITEM&&typeof old.data==='string'&&old.data.length<=Math.ceil(MAX_ITEM/3)*4&&['image/jpeg','image/png','image/webp','image/gif'].includes(old.type);
  if(reusable&&bytes+old.size<=budget){cache[key]=old;bytes+=old.size;}else if(!reusable)missing.push(url);
 }
 await Promise.all(Array.from({length:10},async()=>{
  while(cursor<missing.length&&bytes<budget&&Date.now()<deadline&&requests<2000){
   const url=missing[cursor++],key=keyFor(url);requests++;
   let item=await getImage(url,fetcher);
   // Keep the schema URL as cache key even when Steam Community uses its new asset path.
   if(!item&&requests<2000){
    const match=new URL(url).pathname.match(/^\/steamcommunity\/public\/images\/apps\/(\d+\/[a-f0-9]{40}\.(?:jpg|png))$/i);
    if(match){
     requests++;
     item=await getImage('https://shared.akamai.steamstatic.com/community_assets/images/apps/'+match[1],fetcher);
    }
   }
   if(item&&bytes+item.size<=budget){cache[key]=item;bytes+=item.size;}
  }
 }));
 }
 return {cache,coverage:{requested:urls.size,cached:Object.keys(cache).length,bytes,requests,active:active.size,activeCached:[...active].filter(url=>cache[keyFor(url)]).length}};
}
