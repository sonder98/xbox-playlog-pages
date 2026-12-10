import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {safePsnImage} from './psn-sync-api.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,28);
const exists=async file=>{try{await access(file);return true;}catch{return false;}};
const SQUARE_TYPES=new Set(['MASTER','FOUR_BY_THREE_BANNER','COVER_ART','PORTRAIT_BANNER']);
const WIDE_TYPES=new Set(['GAMEHUB_COVER_ART','HERO','BACKGROUND','BANNER','SCREENSHOT']);
export function choosePsnArtwork(game){
 const images=Array.isArray(game.conceptImages)?game.conceptImages:[];
 const pick=types=>images.find(item=>types.has(String(item.type||'').toUpperCase())&&safePsnImage(item.url))?.url||'';
 const square=pick(SQUARE_TYPES)||safePsnImage(game.localizedImageUrl)||safePsnImage(game.imageUrl)||safePsnImage(game.trophyTitleIconUrl);
 const wide=pick(WIDE_TYPES)||'';
 return {square:safePsnImage(square),wide:safePsnImage(wide)};
}
async function downloadImage(url,fetchImpl){
 const response=await fetchImpl(url,{headers:{Accept:'image/avif,image/webp,image/png,image/jpeg,*/*'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('HTTP '+response.status);
 const type=(response.headers.get('content-type')||'').toLowerCase();
 if(!type.startsWith('image/'))throw new Error('Unsupported image content type');
 const bytes=Buffer.from(await response.arrayBuffer());
 if(!bytes.length||bytes.length>15*1024*1024)throw new Error('Image size outside safe bounds');
 const metadata=await sharp(bytes,{limitInputPixels:80_000_000}).metadata();
 if(!metadata.width||!metadata.height||metadata.width<64||metadata.height<64||metadata.width>12000||metadata.height>12000)throw new Error('Invalid image dimensions');
 return bytes;
}
async function saveVariant(bytes,file,width){
 if(await exists(file))return;
 const output=await sharp(bytes,{limitInputPixels:80_000_000}).rotate().resize({width,withoutEnlargement:true}).webp({quality:86,effort:5}).toBuffer();
 await writeFile(file,output);
}
export async function cachePlayStationArtwork(library,{root='.',fetchImpl=fetch,force=false,now=new Date()}={}){
 const dir=path.join(root,'psn-media');await mkdir(dir,{recursive:true});
 const generation=Math.floor(now.getTime()/(30*24*3600_000));
 let cached=0,failed=0,missing=0,downloaded=0;
 for(const game of library.games){
  const choice=choosePsnArtwork(game),old=game.artwork||{};
  if(!choice.square){missing++;if(old.square)game.artwork=old;continue;}
  const sourceChanged=old.source!==choice.square||old.wideSource!==choice.wide;
  const age=Date.parse(old.checkedAt||'')?now.getTime()-Date.parse(old.checkedAt):Infinity;
  if(!force&&!sourceChanged&&age<30*24*3600_000&&old.square&&await exists(path.join(root,old.square))){cached++;continue;}
  const base=digest(choice.square+'|'+generation);
  const square='psn-media/'+base+'-480.webp',large='psn-media/'+base+'-1400.webp';
  const wide=choice.wide?'psn-media/'+digest(choice.wide+'|'+generation)+'-wide.webp':'';
  try{
   const bytes=await downloadImage(choice.square,fetchImpl);
   await saveVariant(bytes,path.join(root,square),480);
   await saveVariant(bytes,path.join(root,large),1400);
   if(choice.wide){
    try{const wideBytes=await downloadImage(choice.wide,fetchImpl);await saveVariant(wideBytes,path.join(root,wide),1600);}catch{game.artwork={...old,source:choice.square,square:old.square||square,large:old.large||large,wide:old.wide||'',wideSource:choice.wide,checkedAt:now.toISOString()};failed++;continue;}
   }
   game.artwork={source:choice.square,square,large,wide:wide||old.wide||'',wideSource:choice.wide,checkedAt:now.toISOString()};
   downloaded++;
  }catch{
   if(old.square&&await exists(path.join(root,old.square))){game.artwork={...old,checkedAt:now.toISOString()};cached++;}
   else{game.artwork={...old,source:choice.square,wideSource:choice.wide,checkedAt:now.toISOString()};failed++;}
  }
 }
 return {cached,downloaded,failed,missing,total:library.games.length};
}
