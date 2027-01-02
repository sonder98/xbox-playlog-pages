// Cache only public app-shell assets. Xbox records are encrypted but must always be fetched fresh.
// Refresh old cache-first manifests/icons without evicting the potentially
// large public screenshot cache; encrypted Xbox snapshots remain uncached.
const VERSION = 'playlog-pwa-v20';
const BOOT = VERSION + '-boot';
const SHELL = VERSION + '-shell';
// Preserve the old 120-entry cache as a read-only migration source.
const IMAGES = 'playlog-pwa-v1-art';
const ART_PREFIX='playlog-pwa-art-v2-';
const ART_LIMITS={preview:1024,hd:640,award:512,nintendo:512,playstation:384,steam:768,steamCovers:1024};
const artCaches=new Set([IMAGES,...Object.keys(ART_LIMITS).map(k=>ART_PREFIX+k)]);
// Only immutable, same-origin published artwork. Keep achievements isolated
// from covers, and retain original response bytes without recompression.
function artworkBucket(url){
 const relative=url.pathname.slice(APP.pathname.length);
 if(/^(?:composed|frame-lab)\/[a-f0-9]{64}\.webp$/.test(relative))return 'steamCovers';
 if(/^assets\/steam-media\/[a-f0-9]{64}\.(?:webp|png|jpe?g|gif)$/.test(relative))return 'steam';
 if(/^nintendo-media\/[a-f0-9]{32}\.webp$/.test(relative))return 'nintendo';
 if(/^playstation-media\/[a-f0-9]{32}\.webp$/.test(relative))return 'playstation';
 const match=/^media\/[a-f0-9]{32}-(\d+)\.webp$/.exec(relative);
 if(!match)return null;
 const width=Number(match[1]);
 return width<=168?'award':width<=480?'preview':'hd';
}
// Approximate recency within the active worker; insertion order is the
// fallback after its restart. Cache hits do not rewrite large image bodies.
const recent=new Map(),writes=new Map();
function touch(key,request){
 let entries=recent.get(key);if(!entries)recent.set(key,entries=new Map());
 entries.delete(request.url);entries.set(request.url,Date.now());
 while(entries.size>ART_LIMITS[key]*2)entries.delete(entries.keys().next().value);
}
async function cachedArtwork(bucket,request){
 try{
  const cache=await caches.open(ART_PREFIX+bucket),hit=await cache.match(request);
  if(hit){touch(bucket,request);return {response:hit,legacy:false};}
  const old=await (await caches.open(IMAGES)).match(request);
  return old?{response:old,legacy:true}:null;
 }catch{return null;}
}
function storeArtwork(bucket,request,response){
 if(!response.ok||response.type==='opaque'||!response.headers.get('content-type')?.toLowerCase().startsWith('image/'))return Promise.resolve();
 let copy;try{copy=response.clone();}catch{return Promise.resolve();}
 const previous=writes.get(bucket)||Promise.resolve();
 const task=previous.catch(()=>{}).then(async()=>{
  const cache=await caches.open(ART_PREFIX+bucket);
  // Evict only this class, and only when inserting an additional entry.
  // On a quota error, do not clear other visual assets or block the response.
  const keys=await cache.keys(),exists=keys.some(k=>k.url===request.url);
  if(!exists&&keys.length>=ART_LIMITS[bucket]){
   const entries=recent.get(bucket);
   const victims=keys.map((k,i)=>({key:k,index:i,at:entries?.get(k.url)||0})).sort((a,b)=>a.at-b.at||a.index-b.index);
   for(const victim of victims.slice(0,keys.length-ART_LIMITS[bucket]+1)){
    await cache.delete(victim.key);entries?.delete(victim.key.url);
   }
  }
  await cache.put(request,copy);touch(bucket,request);
 }).catch(()=>{});
 writes.set(bucket,task);
 return task.finally(()=>{if(writes.get(bucket)===task)writes.delete(bucket);});
}
const APP = new URL(self.registration.scope);
const withinApp = url => url.origin === APP.origin && url.pathname.startsWith(APP.pathname);
const isRecord = url => /\/(?:vault|status|nintendo-vault|playstation-vault|steam-vault|metascore-vault|nintendo-status|playstation-status|steam-status)\.json$/.test(url.pathname);
// Publish the entry only after every hashed startup dependency is available.
let preparing;
function prepareBoot(){
 if(preparing)return preparing;
 preparing=(async()=>{
  const cache=await caches.open(BOOT);
  const signal=AbortSignal.timeout(20000);
  const response=await fetch(APP.href,{cache:'no-store',signal});
  if(!response.ok||response.redirected||!response.headers.get('content-type')?.includes('text/html'))throw Error('Invalid entry');
  const html=await response.clone().text();
  const assets=[...new Set(Array.from(html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g),m=>new URL(m[1],APP)).filter(u=>withinApp(u)&&u.pathname.startsWith(APP.pathname+'assets/')).map(u=>u.href))];
  if(!assets.some(a=>a.endsWith('.js'))||!assets.some(a=>a.endsWith('.css')))throw Error('Missing entry assets');
  await Promise.all(assets.map(async url=>{
   if(await cache.match(url))return;
   const asset=await fetch(url,{signal});
   if(!asset.ok||asset.redirected||!(url.endsWith('.js')?/javascript/:/text\/css/).test(asset.headers.get('content-type')||''))throw Error('Invalid asset');
   await cache.put(url,asset);
  }));
  await cache.put(APP.href,response);
  for(const key of await cache.keys())if(key.url!==APP.href&&!assets.includes(key.url))await cache.delete(key);
 })().finally(()=>{preparing=undefined;});
 return preparing;
}
self.addEventListener('message',event=>{
 if(event.data==='prepare-boot')event.waitUntil(prepareBoot().then(()=>event.ports[0]?.postMessage(true),()=>event.ports[0]?.postMessage(false)));
});
self.addEventListener('install', event => {
 event.waitUntil(prepareBoot().catch(()=>{}).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
 event.waitUntil((async () => {
  for (const key of await caches.keys()) {
   if (key.startsWith('playlog-pwa-') && key !== SHELL && key !== BOOT && !artCaches.has(key)) await caches.delete(key);
  }
  await self.clients.claim();
 })());
});
async function store(cacheName, request, response, limit) {
 if (!response.ok || response.type === 'opaque') return;
 const copy=response.clone();
 const cache = await caches.open(cacheName);
 await cache.put(request, copy);
 const keys = await cache.keys();
 if (keys.length > limit) await Promise.all(keys.slice(0, keys.length - limit).map(key => cache.delete(key)));
}
self.addEventListener('fetch', event => {
 const request = event.request;
 if (request.method !== 'GET') return;
 const url = new URL(request.url);
 if (!withinApp(url) || isRecord(url) || url.pathname.includes('/api/')) return;
 const bucket=artworkBucket(url);
 if(bucket){
  event.respondWith((async()=>{
   const cached=await cachedArtwork(bucket,request);
   if(cached){
    if(cached.legacy)event.waitUntil(storeArtwork(bucket,request,cached.response));
    return cached.response;
   }
   const response=await fetch(request);
   event.waitUntil(storeArtwork(bucket,request,response));
   return response;
  })());
  return;
 }
 if (url.pathname.endsWith('/cartridge-catalog.json')) {
  event.respondWith((async () => {
   try {
    const response=await fetch(new Request(request,{cache:'no-cache'}));
    if(!response.ok)throw Error('catalog unavailable');
    event.waitUntil(store(SHELL,request,response,48).catch(()=>{}));return response;
   } catch {
    return (await caches.match(request))||Response.error();
   }
  })());
  return;
 }
 if (request.mode === 'navigate') {
  if(url.pathname!==APP.pathname&&url.pathname!==APP.pathname+'index.html')return;
  const cached=caches.match(APP.href,{cacheName:BOOT}).catch(()=>null);
  event.waitUntil(cached.then(hit=>hit?undefined:prepareBoot()).catch(()=>{}));
  event.respondWith(cached.then(hit=>hit||fetch(new Request(request,{cache:'no-store'}))));
  return;
 }
 if (/\.(?:js|css|png|svg|ico|webmanifest)$/.test(url.pathname) && !url.pathname.includes('/media/')) {
  event.respondWith((async () => {
   const cached = await caches.match(request);
   if (cached) return cached;
   const response = await fetch(request);
   if (response.ok) event.waitUntil(store(SHELL, request, response, 48).catch(()=>{}));
   return response;
  })());
  return;
 }
});
