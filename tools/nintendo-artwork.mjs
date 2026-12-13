import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {REGIONAL_CATALOGS,safeNintendoImage,loadRegionalIcons,exactRegionalIcon} from './nintendo-regional-artwork.mjs';
import {verifyWebp,webpHeaderValid} from '../scripts/artwork-integrity.mjs';
const RETRY_MS=24*60*60*1000;
export async function cacheNintendoArtwork(state,previous,root,{force=false,now=Date.now(),fetcher=fetch,budgetMs=120000,resolveRegion=loadRegionalIcons}={}){
 let sharp;try{sharp=(await import('sharp')).default;}catch{}
 const old=new Map((previous?.games||[]).map(g=>[g.gameId,g.artwork]));
 const output=path.join(root,'nintendo-media'),stop=Date.now()+budgetMs,checkedAt=new Date(now).toISOString();
 const verified=new Map(),bySource=new Map(),downloads=new Map(),damaged=new Set();
 let invalidFiles=0,downloaded=0,squareFailed=0,regionalDownloaded=0,regionalFailed=0,indexFailures=0;
 function available(p){
  if(typeof p!=='string'||!/^nintendo-media\/[a-f0-9]{32}\.webp$/.test(p))return false;
  if(!verified.has(p)){const ok=verifyWebp(path.join(root,p),true);verified.set(p,ok);if(!ok)invalidFiles++;}
  return verified.get(p);
 }
 function restore(art){
  if(!art)return {};
  const square=available(art.square),large=available(art.large),source=safeNintendoImage(art.source);
  const result={...(source?{source}:{}),...(square?{square:art.square}:{}),...(large?{large:art.large}:{}),...(art.nativeSquare===true&&square&&large?{nativeSquare:true}:{})};
  if(source&&square&&large&&(!bySource.has(source)||result.nativeSquare))bySource.set(source,result);
  return result;
 }
 async function save(buffer){
  await mkdir(output,{recursive:true});
  const name=createHash('sha256').update(buffer).digest('hex').slice(0,32)+'.webp',file=path.join(output,name);
  if(!webpHeaderValid(buffer,buffer.length))throw Error('invalid generated WebP');
  if(!verifyWebp(file,true)){const tmp=file+'.'+randomUUID()+'.tmp';await writeFile(tmp,buffer);await rename(tmp,file);}
  verified.set('nintendo-media/'+name,true);return 'nintendo-media/'+name;
 }
 for(const g of state.games){
  const prior=old.get(g.gameId),art=restore(prior),regional={},regionalCheckedAt={};
  for(const region of Object.keys(REGIONAL_CATALOGS)){
   const previousRegion=prior?.regional?.[region],saved=restore(previousRegion);
   if(saved.square||saved.large)regional[region]=saved;
   if(previousRegion&&(!saved.square||!saved.large))damaged.add(g.gameId+':'+region);
   if(prior?.regionalCheckedAt?.[region])regionalCheckedAt[region]=prior.regionalCheckedAt[region];
  }
  g.artwork={...art,regional,regionalCheckedAt};
 }
 async function download(source,strictSquare){
  const key=source+':'+strictSquare;
  if(!force&&bySource.has(source)&&(!strictSquare||bySource.get(source).nativeSquare))return bySource.get(source);
  if(!downloads.has(key))downloads.set(key,(async()=>{
   if(!sharp||Date.now()>=stop)throw Error('artwork budget');
   const response=await fetcher(source,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(15000,stop-Date.now())))});
   if(!response.ok)throw Error('image unavailable');
   const raw=Buffer.from(await response.arrayBuffer());if(raw.length>12*1024*1024)throw Error('image size');
   const decoder=sharp(raw,{limitInputPixels:25_000_000}),meta=await decoder.metadata();
   if(!meta.width||!meta.height||strictSquare&&(meta.width!==meta.height||meta.width<512))throw Error('image shape');
   const square=await save(await decoder.clone().resize(512,512,{fit:'cover',position:'centre',withoutEnlargement:strictSquare}).webp({quality:84}).toBuffer());
   const large=await save(await decoder.clone().resize(1000,1000,{fit:strictSquare?'cover':'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer());
   const art={source,square,large,...(meta.width===meta.height&&meta.width>=512?{nativeSquare:true}:{})};bySource.set(source,art);return art;
  })());
  return downloads.get(key);
 }
 const ordered=[...state.games].sort((a,b)=>Number(old.has(a.gameId))-Number(old.has(b.gameId)));
 async function batch(list,fn){for(let i=0;i<list.length&&Date.now()<stop;i+=8)await Promise.all(list.slice(i,i+8).map(fn));}
 async function baseArt(g){
  const source=safeNintendoImage(g.imageUrl);
  if(!source||!sharp||(!force&&g.artwork.square&&g.artwork.large&&g.artwork.source===source))return;
  try{Object.assign(g.artwork,await download(source,false));downloaded++;}catch{squareFailed++;}
 }
 const missing=ordered.filter(g=>!g.artwork.square||!g.artwork.large),ready=ordered.filter(g=>g.artwork.square&&g.artwork.large);
 await batch(missing,baseArt);await batch(ready,baseArt);
 for(const region of Object.keys(REGIONAL_CATALOGS)){
  if(!sharp||Date.now()>=stop)break;
  const pending=ordered.filter(g=>{
   const a=g.artwork.regional[region],last=Date.parse(g.artwork.regionalCheckedAt[region]||'');
   return force||damaged.has(g.gameId+':'+region)||(!a?.square||!a?.large)&&(!Number.isFinite(last)||now-last>=RETRY_MS);
  });
  if(!pending.length)continue;
  let index;
  try{const ids=new Set(pending.flatMap(g=>(g.titleIds||[]).map(id=>id.toLowerCase())));index=await resolveRegion(region,ids,{fetcher,deadline:stop});}
  catch{indexFailures++;continue;}
  await batch(pending,async g=>{
   const source=exactRegionalIcon(index,g.titleIds);
   if(!source){g.artwork.regionalCheckedAt[region]=checkedAt;return;}
   try{
    const prior=g.artwork.regional[region];
    if(!force&&prior?.source===source&&prior.square&&prior.large){g.artwork.regionalCheckedAt[region]=checkedAt;return;}
    g.artwork.regional[region]=await download(source,true);g.artwork.regionalCheckedAt[region]=checkedAt;regionalDownloaded++;
   }catch{regionalFailed++;g.artwork.regionalCheckedAt[region]=checkedAt;}
  });
 }
 const regional=Object.fromEntries(Object.keys(REGIONAL_CATALOGS).map(r=>[r,state.games.filter(g=>g.artwork.regional[r]?.square&&g.artwork.regional[r]?.large).length]));
 const cached=state.games.filter(g=>g.artwork.square&&g.artwork.large).length;
 return {sources:state.games.filter(g=>!!g.imageUrl).length,cached,downloaded,invalidFiles,squareFailed,missingSquare:state.games.length-cached,regional,regionalGames:state.games.filter(g=>Object.values(g.artwork.regional).some(a=>a.square&&a.large)).length,regionalDownloaded,regionalFailed,indexFailures,uniqueDownloads:downloads.size};
}
