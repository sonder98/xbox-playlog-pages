import sharp from 'sharp';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {assetUrl,fetchBytes,storeAssets} from './steam-native-artwork.mjs';
export async function cropPortrait(bytes){
 try{
  const im=sharp(bytes,{limitInputPixels:12_000_000,failOn:'error'});
  const m=await im.metadata();
  if(!m.width||!m.height||m.width<200||m.height<=m.width||m.height/m.width>2||m.height/m.width<1.25||m.orientation&&m.orientation!==1)return null;
  const size=m.width,top=Math.floor((m.height-size)/2);
  const data=await im.extract({left:0,top,width:size,height:size}).webp({quality:90}).toBuffer();
  if(data.length>1024*1024)return null;
  return {type:'image/webp',data:data.toString('base64'),width:size,height:size,originalWidth:m.width,originalHeight:m.height,cropTop:top,tier:'portrait-crop'};
 }catch{return null;}
}
export function portraitUrls(game,assets){
 const base='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/'+game.appid+'/';
 return [...new Set([assetUrl(assets,'library_capsule_2x'),base+'library_600x900.jpg',game.libraryPortrait,assetUrl(assets,'library_capsule')].filter(Boolean))];
}
export async function choosePortrait(game,assets,cache,fetcher=fetch){
 let best=null;
 for(const source of portraitUrls(game,assets)){
  const key=createHash('sha256').update(source).digest('hex'),cached=cache?.[key];
  const bytes=await fetchBytes(source,fetcher)??(cached?.data?Buffer.from(cached.data,'base64'):null);
  if(!bytes)continue;
  const crop=await cropPortrait(bytes);
  if(crop&&(!best||crop.width>best.width))best={...crop,source};
  if(best?.width>=600)return best;
 }
 return best;
}
export async function enrichPortraits(archive,fetcher=fetch){
 const assets=await storeAssets(archive.games.map(g=>g.appid),fetcher);
 let cursor=0;
 await Promise.all(Array.from({length:6},async()=>{
  while(cursor<archive.games.length){
   const g=archive.games[cursor++],portraitCrop=await choosePortrait(g,assets.get(g.appid),archive.artwork?.cache,fetcher);
   g.nativeArtwork={...g.nativeArtwork,portraitCrop};
  }
 }));
 const stats={total:archive.games.length,matched:0,missing:0,highRes:0,lowRes:0,bytes:0,previousMatched:0};
 for(const g of archive.games){
  const a=g.nativeArtwork.portraitCrop;
  if(g.nativeArtwork.square)stats.previousMatched++;
  if(a){stats.matched++;stats.bytes+=Buffer.from(a.data,'base64').length;stats[a.width>=600?'highRes':'lowRes']++;}
  else stats.missing++;
 }
 return stats;
}
function originalDigest(archive){
 return createHash('sha256').update(JSON.stringify({...archive,games:archive.games.map(g=>{const {portraitCrop,...art}=g.nativeArtwork??{};return {...g,nativeArtwork:art};})})).digest('hex');
}
async function main(){
 const path=process.argv[2],password=process.env.APP_PASSWORD;
 if(!path||!password)throw Error('Missing configuration');
 const {encryptVault,decryptVault}=await import('../src/crypto.ts');
 const a=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 if(a.platform!=='Steam'||a.schemaVersion!==1||!a.complete||!Array.isArray(a.games))throw Error('Invalid archive');
 const before=originalDigest(a);
 const stats=await enrichPortraits(a);
 if(!stats.matched||originalDigest(a)!==before)throw Error('Artwork-only check failed');
 const output=JSON.stringify(await encryptVault(a,password,2));
 if(Buffer.byteLength(output)>95*1024*1024)throw Error('Archive too large');
 const temp=path+'.tmp';await writeFile(temp,output,{mode:0o600});await rename(temp,path);
 console.log('STEAM_PORTRAIT_CROP '+JSON.stringify(stats));
 console.log('STEAM_PREVIOUS_ARTWORK_AND_RECORDS_UNCHANGED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Portrait crop experiment failed; source archive preserved.');process.exitCode=1;});
