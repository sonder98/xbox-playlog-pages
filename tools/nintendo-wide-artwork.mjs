const headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36','Accept-Language':'en-US,en;q=0.9'};
export function safeNintendoImage(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&/(^|\.)nintendo\.(com|net|co\.jp|co\.uk|com\.au)$/.test(u.hostname)?u.href:null;}catch{return null;}}
export function storeImageUrl(v){
 if(typeof v!=='string'||!v)return null;
 if(!v.startsWith('https://'))return v.startsWith('store/')?safeNintendoImage('https://assets.nintendo.com/image/upload/f_jpg/q_auto/'+v):null;
 if(!safeNintendoImage(v))return null;
 if(v.includes('/image/upload/')){
  const parts=new URL(v).pathname.split('/image/upload/')[1].split('/');
  while(parts.length&&parts[0].includes('_'))parts.shift();
  if(parts[0]==='store')return safeNintendoImage('https://assets.nintendo.com/image/upload/f_jpg/q_auto/'+parts.join('/'));
 }
 if(v.includes('/image/fetch/')){const i=v.indexOf('https://',8);if(i>=0&&safeNintendoImage(v.slice(i)))return safeNintendoImage(v.slice(i));}
 return safeNintendoImage(v);
}
export function parseStoreArtwork(html,id){
 const match=html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
 if(!match)return null;
 const apollo=JSON.parse(match[1])?.props?.pageProps?.initialApolloState;
 if(!apollo)return null;
 const resolve=v=>v?.__ref?apollo[v.__ref]:v;
 const products=Object.values(apollo).filter(p=>p?.__typename==='Product'&&String(p.applicationId).toLowerCase()===id.toLowerCase()).sort((a,b)=>Number(!a.productImage)-Number(!b.productImage)||String(a.sku||'').localeCompare(String(b.sku||'')));
 if(!products.length)return null;
 const p=products[0],img=resolve(p.productImage);
 return {banner:storeImageUrl(img?.url||img?.publicId),gallery:(Array.isArray(p.productGallery)?p.productGallery:[]).map(resolve).filter(x=>x?.resourceType==='image').map(x=>storeImageUrl(x.publicId||x.url)).filter(Boolean)};
}
export function createWideArtworkResolver({deadline=Date.now()+90000,fetcher=fetch}={}){
 const catalogs=new Map();
 async function get(url,ms=10000,allowed=safeNintendoImage){
  let current=url;
  for(let i=0;i<6;i++){
   if(!allowed(current)||deadline<=Date.now())throw Error('source unavailable');
   const r=await fetcher(current,{headers,redirect:'manual',signal:AbortSignal.timeout(Math.max(1,Math.min(ms,deadline-Date.now())))});
   if(r.status>=300&&r.status<400){const location=r.headers.get('location');if(!location)throw Error('redirect');current=new URL(location,current).href;continue;}
   if(!r.ok)throw Error('HTTP '+r.status);
   return {r,url:current};
  }
  throw Error('redirect limit');
 }
 async function catalog(region){
  if(!catalogs.has(region))catalogs.set(region,(async()=>{try{
   const url='https://raw.githubusercontent.com/blawar/titledb/master/'+region+'.json';
   const {r}=await get(url,20000,u=>u===url);
   const data=await r.json(),map=new Map();
   for(const v of Object.values(data))if(v?.id&&safeNintendoImage(v.bannerUrl))map.set(String(v.id).toLowerCase(),v.bannerUrl);
   return map;
  }catch{return new Map()}})());
  return catalogs.get(region);
 }
 async function download(url,kind){
  if(!url)return null;
  try{
   const {r}=await get(url);
   if(Number(r.headers.get('content-length'))>12*1024*1024)return null;
   const raw=Buffer.from(await r.arrayBuffer());
   if(raw.length>12*1024*1024)return null;
   const sharp=(await import('sharp')).default;
   const decoder=sharp(raw,{limitInputPixels:25_000_000}),meta=await decoder.metadata();
   if(!meta.width||!meta.height||meta.width<800||meta.width/meta.height<1.45)return null;
   return {buffer:await decoder.resize(1600,1200,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer(),source:url,kind,width:meta.width,height:meta.height};
  }catch{return null;}
 }
 return async function resolve(game){
  const ids=(game.titleIds||[]).filter(id=>/^[0-9a-f]{16}$/i.test(id));
  const galleries=[];
  async function store(id,region){
   try{
    const {r,url}=await get('https://ec.nintendo.com/apps/'+id.toUpperCase()+'/'+region);
    if(new URL(url).hostname!=='www.nintendo.com')return null;
    const page=parseStoreArtwork(await r.text(),id);
    if(!page)return null;
    const art=await download(page.banner,'store_banner');if(art)return art;
    galleries.push(...page.gallery.slice(0,2));
   }catch{}
   return null;
  }
  for(const id of ids){const art=await store(id,'US');if(art)return art;}
  if(deadline<=Date.now())return null;
  const dbs=await Promise.all(['US.en','AU.en','JP.ja','HK.zh'].map(catalog));
  for(const id of ids)for(const map of dbs){
   const art=await download(map.get(id.toLowerCase()),'titledb_banner');if(art)return art;
  }
  // Exact application IDs remain mandatory. Regional stores can retain a
  // title removed from the US listing; never substitute by fuzzy title.
  for(const region of ['AU','CA'])for(const id of ids){if(deadline<=Date.now())return null;const art=await store(id,region);if(art)return art;}
  for(const url of galleries){const art=await download(url,'store_screenshot');if(art)return art;}
  return null;
 };
}
