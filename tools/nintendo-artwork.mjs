import {createHash,randomUUID} from 'node:crypto';
import {mkdir,access,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
const safeSource=value=>{try{const u=new URL(value);return u.protocol==='https:'&&/(^|\.)nintendo\.(net|com|co\.jp|co\.uk|com\.au)$/.test(u.hostname)?u.href:null;}catch{return null;}};
const exists=async f=>{try{await access(f);return true;}catch{return false;}};
export async function cacheNintendoArtwork(state,previous,root,{force=false}={}){
 let sharp;
 try{sharp=(await import('sharp')).default;}catch{}
 const old=new Map((previous?.games||[]).map(g=>[g.gameId,g.artwork]));
 let cached=0,wide=0,downloaded=0;
 const output=path.join(root,'nintendo-media');
 const safePath=p=>typeof p==='string'&&/^nintendo-media\/[a-f0-9]{32}\.webp$/.test(p);
 async function valid(a){return a&&safePath(a.square)&&safePath(a.large)&&(!a.wide||safePath(a.wide))&&await exists(path.join(root,a.square))&&await exists(path.join(root,a.large))&&(!a.wide||await exists(path.join(root,a.wide)));}
 async function save(buffer){const name=createHash('sha256').update(buffer).digest('hex').slice(0,32)+'.webp';const file=path.join(output,name);if(!await exists(file)){const tmp=file+'.'+randomUUID()+'.tmp';await writeFile(tmp,buffer);await rename(tmp,file);}return 'nintendo-media/'+name;}
 async function one(g){
  const prior=old.get(g.gameId),source=safeSource(g.imageUrl),available=await valid(prior);
  if(available)g.artwork=prior;
  if(!sharp||!source||available&&!force&&prior.source===source){if(g.artwork){cached++;if(g.artwork.wide)wide++;}return;}
  try{
   const response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('image');
   const raw=Buffer.from(await response.arrayBuffer());
   if(raw.length>12*1024*1024)throw Error('image size');
   const decoder=sharp(raw,{limitInputPixels:25_000_000}),meta=await decoder.metadata();
   if(!meta.width||!meta.height)throw Error('image shape');
   await mkdir(output,{recursive:true});
   const square=await save(await decoder.clone().resize(512,512,{fit:'cover',position:'centre'}).webp({quality:84}).toBuffer());
   const large=await save(await decoder.clone().resize(1000,1000,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer());
   const isLandscape=meta.width/meta.height>=1.45;
   g.artwork={source,square,large,...(isLandscape?{wide:large,isLandscape:true}:{})};
   downloaded++;
  }catch{/* Per-title image failure never prevents data sync. */}
  if(g.artwork){cached++;if(g.artwork.wide)wide++;}
 }
 const stop=Date.now()+120_000;
 for(let i=0;i<state.games.length;i+=4){if(Date.now()>stop)break;await Promise.all(state.games.slice(i,i+4).map(one));}
 // Keep old valid assets even if the download time budget was exhausted.
 for(const g of state.games)if(!g.artwork){const prior=old.get(g.gameId);if(await valid(prior)){g.artwork=prior;cached++;if(prior.wide)wide++;}}
 return {sources:state.games.filter(g=>!!g.imageUrl).length,cached,wide,downloaded};
}
