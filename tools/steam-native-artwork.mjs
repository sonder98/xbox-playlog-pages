import sharp from 'sharp';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const root='https://shared.fastly.steamstatic.com';
const maxBytes=1024*1024;
const allowed=value=>{try{const u=new URL(value);return u.protocol==='https:'&&/(^|\.)(steamstatic\.com|akamaihd\.net|steampowered\.com|steamusercontent\.com)$/.test(u.hostname)?u.href:null;}catch{return null;}};
const hash=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v)?v:null;
const unique=xs=>[...new Set(xs.map(allowed).filter(Boolean))];

export function assetUrl(assets,field){
 const format=assets?.asset_url_format,filename=assets?.[field];
 if(typeof format!=='string'||!format.includes('${FILENAME}')||typeof filename!=='string'||!filename||!/^[a-zA-Z0-9_./-]+$/.test(filename)||filename.includes('..'))return null;
 return allowed(root+'/store_item_assets/'+format.replace('${FILENAME}',filename));
}
export function candidateUrls(g,assets){
 const hashes=[...new Set([...(g.accountRecords??[]).map(x=>hash(x.iconHash)),hash(assets?.community_icon)].filter(Boolean))];
 const icon=assetUrl(assets,'community_icon');
 const icons=hashes.flatMap(h=>[
  root+'/community_assets/images/apps/'+g.appid+'/'+h+'_full.jpg',
  root+'/community_assets/images/apps/'+g.appid+'/'+h+'.jpg',
  'https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/'+g.appid+'/'+h+'_full.jpg',
  'https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/'+g.appid+'/'+h+'.jpg'
 ]);
 const square=unique([icon,...icons]);
 const hero=unique([
  assetUrl(assets,'main_capsule'),assetUrl(assets,'main_capsule_2x'),
  root+'/store_item_assets/steam/apps/'+g.appid+'/capsule_616x353.jpg',
  assetUrl(assets,'library_header'),assetUrl(assets,'header'),g.header,g.capsule,
  root+'/store_item_assets/steam/apps/'+g.appid+'/header.jpg'
 ]);
 const portrait=unique([
  assetUrl(assets,'library_capsule_2x'),
  root+'/store_item_assets/steam/apps/'+g.appid+'/library_600x900.jpg',
  assetUrl(assets,'library_capsule')
 ]);
 return {square,hero,portrait};
}
export async function fetchBytes(url,fetcher=fetch){
 try{
  let u=allowed(url);
  for(let attempt=0;u&&attempt<3;attempt++){
   const r=await fetcher(u,{redirect:'manual',signal:AbortSignal.timeout(7000)});
   if(r.status>=300&&r.status<400){const next=r.headers.get('location');await r.body?.cancel();u=next?allowed(new URL(next,u)):null;continue;}
   if(!r.ok||!(/^(image\/|application\/octet-stream)/i.test(r.headers.get('content-type')??''))||Number(r.headers.get('content-length'))>maxBytes||!r.body){await r.body?.cancel();return null;}
   const reader=r.body.getReader(),parts=[];let size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxBytes){await reader.cancel();return null;}parts.push(value);}}finally{reader.releaseLock();}
   return size?Buffer.concat(parts):null;
  }
 }catch{}
 return null;
}
export async function inspectNative(bytes,kind){
 try{
  const meta=await sharp(bytes,{limitInputPixels:30_000_000,failOn:'error'}).metadata();
  const width=meta.width,height=meta.height;
  if(!width||!height||meta.orientation&&meta.orientation!==1||!['jpeg','png','webp'].includes(meta.format))return null;
  const ratio=width/height;
  if(kind==='square'&&(width!==height||width<128))return null;
  if(kind==='hero'&&(width<460||height<200||ratio<1.65||ratio>2.2))return null;
  if(kind==='portrait'&&(width<300||height<400||ratio<0.55||ratio>0.85))return null;
  // Keep the source bytes and dimensions. No resize, crop, stretching or compositing.
  return {type:meta.format==='jpeg'?'image/jpeg':'image/'+meta.format,data:bytes.toString('base64'),width,height};
 }catch{return null;}
}
export async function selectNative(urls,kind,fetcher=fetch){
 let best=null;
 for(const source of urls){
  const bytes=await fetchBytes(source,fetcher);if(!bytes)continue;
  const image=await inspectNative(bytes,kind);if(!image)continue;
  const candidate={...image,source};
  if(kind==='square'){
   if(!best||candidate.width>best.width)best=candidate;
   if(candidate.width>=184)return candidate;
  }else if(kind==='portrait'){
   if(!best||candidate.width>best.width)best=candidate;
   if(candidate.width>=600)return candidate;
  }else{
   const distance=x=>Math.abs(x.width/x.height-16/9);
   if(!best||distance(candidate)<distance(best))best=candidate;
   if(distance(candidate)<0.055)return candidate;
  }
 }
 return best;
}
export async function storeAssets(ids,fetcher=fetch){
 const map=new Map();
 for(let start=0;start<ids.length;start+=30){
  const url=new URL('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/');
  url.searchParams.set('input_json',JSON.stringify({ids:ids.slice(start,start+30).map(appid=>({appid})),context:{country_code:'US',language:'schinese'},data_request:{include_assets:true}}));
  try{
   const r=await fetcher(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
   if(r.ok)for(const row of (await r.json()).response?.store_items??[])if(row.assets)map.set(row.appid,row.assets);
  }catch{}
 }
 return map;
}
export async function enrichNativeArtwork(report,fetcher=fetch){
 const assets=await storeAssets(report.games.map(x=>x.appid),fetcher);
 let cursor=0;
 await Promise.all(Array.from({length:8},async()=>{
  while(cursor<report.games.length){
   const g=report.games[cursor++],urls=candidateUrls(g,assets.get(g.appid)),old=g.nativeArtwork??{};
   const existingSquare=old.officialSquare??(old.square?.tier==='SGDB'?null:old.square)??null;
   const [discoveredSquare,discoveredHero]=await Promise.all([existingSquare?null:selectNative(urls.square,'square',fetcher),old.hero??selectNative(urls.hero,'hero',fetcher)]);
   const square=existingSquare??discoveredSquare??null,hero=old.hero??discoveredHero??null;
   g.nativeArtwork={...old,square:old.square?.tier==='SGDB'?old.square:square,officialSquare:square,hero};
  }
 }));
 let budget=20*1024*1024;
 for(const g of report.games){
  const official=g.nativeArtwork?.officialSquare??(g.nativeArtwork?.square?.tier==='SGDB'?null:g.nativeArtwork?.square);
  for(const [kind,image] of [['officialSquare',official],['hero',g.nativeArtwork?.hero]]){
   if(!image)continue;
   const bytes=Math.ceil(image.data.length*3/4);
   if(bytes>budget){if(kind==='officialSquare'){g.nativeArtwork.officialSquare=null;if(g.nativeArtwork.square===image)g.nativeArtwork.square=null;}else g.nativeArtwork.hero=null;}
   else budget-=bytes;
  }
 }
 const count=kind=>report.games.filter(g=>kind==='square'?!!(g.nativeArtwork?.officialSquare??(g.nativeArtwork?.square?.tier==='SGDB'?null:g.nativeArtwork?.square)):!!g.nativeArtwork?.[kind]).length;
 return {total:report.games.length,square:count('square'),hero:count('hero')};
}
async function main(){
 const path=process.argv[2],password=process.env.APP_PASSWORD;
 if(!path||!password)throw Error('Missing archive configuration');
 const {encryptVault,decryptVault}=await import('../src/crypto.ts');
 const r=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 if(r.platform!=='Steam'||r.schemaVersion!==1||!r.complete||!Array.isArray(r.games))throw Error('Unexpected archive');
 const coverage=await enrichNativeArtwork(r);
 if(!coverage.hero||!coverage.square)throw Error('Native asset discovery returned no eligible images');
 const output=await encryptVault(r,password,2),temp=path+'.tmp';
 await writeFile(temp,JSON.stringify(output),{mode:0o600});await rename(temp,path);
 console.log('STEAM_NATIVE_ARTWORK '+JSON.stringify(coverage));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Native artwork collection failed; original archive preserved.');process.exitCode=1;});
