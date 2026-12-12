import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {createWideArtworkResolver,safeNintendoImage} from './nintendo-wide-artwork.mjs';
import {verifyWebp,webpHeaderValid} from '../scripts/artwork-integrity.mjs';
const RETRY_MS=24*60*60*1000;
export async function cacheNintendoArtwork(state,previous,root,{force=false,resolveWide,now=Date.now(),fetcher=fetch,budgetMs=120000}={}){
 let sharp;
 try{sharp=(await import('sharp')).default;}catch{}
 const old=new Map((previous?.games||[]).map(g=>[g.gameId,g.artwork]));
 let cached=0,wide=0,downloaded=0,wideDownloaded=0,wideAttempted=0,invalidFiles=0,squareFailed=0,wideFailed=0;
 const damagedWide=new Set(),verified=new Map();
 const kinds={};
 const output=path.join(root,'nintendo-media');
 const stop=Date.now()+budgetMs;
 const resolve=resolveWide||createWideArtworkResolver({deadline:stop});
 const safePath=p=>typeof p==='string'&&/^nintendo-media\/[a-f0-9]{32}\.webp$/.test(p);
 const available=async p=>{if(!safePath(p))return false;if(!verified.has(p)){const ok=verifyWebp(path.join(root,p),true);verified.set(p,ok);if(!ok)invalidFiles++;}return verified.get(p);};
 async function save(buffer){await mkdir(output,{recursive:true});const name=createHash('sha256').update(buffer).digest('hex').slice(0,32)+'.webp';const file=path.join(output,name);if(!webpHeaderValid(buffer,buffer.length))throw Error('invalid generated WebP');if(!verifyWebp(file,true)){const tmp=file+'.'+randomUUID()+'.tmp';await writeFile(tmp,buffer);await rename(tmp,file);}verified.set('nintendo-media/'+name,true);return 'nintendo-media/'+name;}
 // Restore independently validated fields before attempting any network I/O.
 for(const g of state.games){
  const prior=old.get(g.gameId);if(!prior)continue;
  const {wide:oldWide,wideSource,wideKind,isLandscape,...rest}=prior;
  const [square,large,hasWide]=await Promise.all([available(prior.square),available(prior.large),available(oldWide)]);
  if(square||large){
   g.artwork={...rest};
   if(!square)delete g.artwork.square;
   if(!large)delete g.artwork.large;
  }else if(prior.wideCheckedAt)g.artwork={wideCheckedAt:prior.wideCheckedAt};
  if(oldWide&&!hasWide)damagedWide.add(g.gameId);
  if(hasWide)g.artwork={...g.artwork,wide:oldWide,...(wideSource?{wideSource}:{}),...(wideKind?{wideKind}:{}),...(isLandscape?{isLandscape:true}:{})};
 }
 async function squareArt(g){
  const source=safeNintendoImage(g.imageUrl);
  if(sharp&&source&&Date.now()<stop&&(force||!g.artwork?.square||!g.artwork?.large||g.artwork.source!==source)){
   try{
    const response=await fetcher(source,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(10000,stop-Date.now())))});
    if(!response.ok)throw Error('image');
    const raw=Buffer.from(await response.arrayBuffer());if(raw.length>12*1024*1024)throw Error('image size');
    const decoder=sharp(raw,{limitInputPixels:25_000_000}),meta=await decoder.metadata();
    if(!meta.width||!meta.height)throw Error('image shape');
    const square=await save(await decoder.clone().resize(512,512,{fit:'cover',position:'centre'}).webp({quality:84}).toBuffer());
    const large=await save(await decoder.clone().resize(1000,1000,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer());
    g.artwork={...g.artwork,source,square,large};
    if(!g.artwork.wide&&meta.width/meta.height>=1.45)Object.assign(g.artwork,{wide:large,isLandscape:true,wideKind:'original_wide'});
    downloaded++;
   }catch{squareFailed++;}
  }
 }
 async function wideArt(g){
  const prior=old.get(g.gameId),attempted=Date.parse(prior?.wideCheckedAt||'');
  // Retry misses at most daily. Force refresh can improve any cached image;
  // a failed refresh never removes the previously valid wide image.
  if(sharp&&Date.now()<stop&&(force||(!g.artwork?.wide&&(damagedWide.has(g.gameId)||!Number.isFinite(attempted)||now-attempted>=RETRY_MS)))){
   wideAttempted++;
   g.artwork={...g.artwork,wideCheckedAt:new Date(now).toISOString()};
   try{
    const art=await resolve(g);
    if(art?.buffer&&safeNintendoImage(art.source)){
     Object.assign(g.artwork,{wide:await save(art.buffer),wideSource:art.source,wideKind:art.kind,isLandscape:false});wideDownloaded++;
    }else wideFailed++;
   }catch{wideFailed++;}
  }
 }
 // First fill new/missing square art, then new/missing wide art; only
 // after that spend the remaining budget on optional refreshes.
 const ordered=[...state.games].sort((a,b)=>Number(old.has(a.gameId))-Number(old.has(b.gameId)));
 const missing=ordered.filter(g=>!g.artwork?.square||!g.artwork?.large);
 const ready=ordered.filter(g=>g.artwork?.square&&g.artwork?.large);
 const run=async(list,fn)=>{for(let i=0;i<list.length&&Date.now()<stop;i+=5)await Promise.all(list.slice(i,i+5).map(fn));};
 await run(missing,squareArt);
 await run(ordered.filter(g=>!g.artwork?.wide),wideArt);
 await run(ready,squareArt);
 if(force)await run(ordered.filter(g=>g.artwork?.wide&&(!g.artwork.wideCheckedAt||g.artwork.wideCheckedAt!==new Date(now).toISOString())),wideArt);
 for(const g of state.games){
  if(g.artwork?.square&&g.artwork?.large)cached++;
  if(g.artwork?.wide){wide++;const k=g.artwork.wideKind||'legacy';kinds[k]=(kinds[k]||0)+1;}
 }
 return {sources:state.games.filter(g=>!!g.imageUrl).length,cached,wide,downloaded,wideDownloaded,wideAttempted,kinds,invalidFiles,squareFailed,wideFailed,missingSquare:state.games.length-cached,missingWide:state.games.length-wide};
}
