import sharp from 'sharp';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {candidateUrls,inspectNative,selectNative,storeAssets} from './steam-native-artwork.mjs';
import {queryGrids,rankGrids,loadGrid} from './steamgriddb-square-lab.mjs';
const MAX_CANDIDATE=90*1024;
export async function packCandidate(image){
 const bytes=Buffer.from(image.data,'base64');
 for(const size of [...new Set([Math.min(image.width,512),448,384])]){
  for(const quality of [82,74,66,58,50,42]){
   const pipeline=sharp(bytes,{limitInputPixels:2_000_000});
   if(size!==image.width)pipeline.resize(size,size,{fit:'inside',withoutEnlargement:true});
   const data=await pipeline.webp({quality}).toBuffer();
   if(data.length<=MAX_CANDIDATE)return {...image,type:'image/webp',data:data.toString('base64'),width:size,height:size,sourceWidth:image.sourceWidth??image.width,sourceHeight:image.sourceHeight??image.height};
  }
 }
 return null;
}
export async function cropOfficialPortrait(image){
 try{
  const bytes=Buffer.from(image.data,'base64'),meta=await sharp(bytes,{limitInputPixels:12_000_000,failOn:'error'}).metadata();
  if(!meta.width||!meta.height||meta.height<=meta.width||meta.width<300||meta.height/meta.width<1.25||meta.height/meta.width>2)return null;
  const size=meta.width,top=Math.floor((meta.height-size)/2);
  for(const outputSize of [...new Set([Math.min(size,512),448,384])]){
   for(const quality of [82,74,66,58,50,42]){
    let pipeline=sharp(bytes).extract({left:0,top,width:size,height:size});
    if(outputSize!==size)pipeline=pipeline.resize(outputSize,outputSize,{fit:'fill'});
    const data=await pipeline.webp({quality}).toBuffer();
    if(data.length<=MAX_CANDIDATE)return {type:'image/webp',data:data.toString('base64'),width:outputSize,height:outputSize,source:image.source,tier:'official-portrait-crop',sourceWidth:meta.width,sourceHeight:meta.height,cropTop:top};
   }
  }
 }catch{}
 return null;
}
const validCandidate=c=>c&&Number.isSafeInteger(c.gridId)&&c.width===c.height&&c.width>=512&&typeof c.data==='string'&&Buffer.from(c.data,'base64').length<=MAX_CANDIDATE;
export async function collectTop5(report,key,fetcher=fetch){
 const probe=await queryGrids(413150,key,fetcher);
 if(probe.status!=='ok')throw Error('SGDB_PROBE_FAILED');
 const assets=await storeAssets(report.games.map(g=>g.appid),fetcher);
 const stats={total:report.games.length,five:0,four:0,three:0,two:0,one:0,zero:0,candidates:0,officialSquareFallback:0,portraitCropFallback:0,missing:0,apiError:0,bytes:0};
 let cursor=0;
 await Promise.all(Array.from({length:5},async()=>{
  while(cursor<report.games.length){
   const game=report.games[cursor++],old=game.nativeArtwork??{};
   const response=await queryGrids(game.appid,key,fetcher);
   if(!['ok','not-found'].includes(response.status)){stats.apiError++;continue;}
   const candidates=[],seen=new Set();
   for(const prior of old.sgdb?.candidates??[]){
    if(candidates.length===5)break;
    if(!validCandidate(prior)||seen.has(prior.gridId))continue;
    const packed=await packCandidate(prior);
    if(packed){candidates.push(packed);seen.add(packed.gridId);}
   }
   for(const row of rankGrids(response.rows).slice(0,30)){
    if(candidates.length===5)break;
    if(seen.has(row.id))continue;
    const image=await loadGrid(row,fetcher);
    if(!image)continue;
    const packed=await packCandidate(image);
    if(packed){candidates.push(packed);seen.add(row.id);}
   }
   const official=old.officialSquare??(old.square?.tier==='SGDB'?null:old.square)??null;
   let portraitCrop=old.portraitCrop??null;
   if(!candidates.length&&!official&&!portraitCrop){
    const portrait=await selectNative(candidateUrls(game,assets.get(game.appid)).portrait,'portrait',fetcher);
    if(portrait)portraitCrop=await cropOfficialPortrait(portrait);
   }
   const {square,sgdb,portraitCrop:oldPortrait,...rest}=old;
   game.nativeArtwork={...rest,square:official,officialSquare:official,portraitCrop,sgdb:{status:response.status,selectedId:candidates[0]?.gridId??null,candidates}};
   stats[['zero','one','two','three','four','five'][candidates.length]]++;
   stats.candidates+=candidates.length;
   stats.bytes+=candidates.reduce((sum,c)=>sum+Buffer.from(c.data,'base64').length,0);
   if(!candidates.length){if(official)stats.officialSquareFallback++;else if(portraitCrop)stats.portraitCropFallback++;else stats.missing++;}
  }
 }));
 return stats;
}
function unchanged(report){
 return createHash('sha256').update(JSON.stringify({...report,games:report.games.map(g=>{const {square,officialSquare,portraitCrop,sgdb,...rest}=g.nativeArtwork??{};return {...g,nativeArtwork:rest};})})).digest('hex');
}
async function main(){
 const path=process.argv[2],key=process.env.STEAMGRIDDB_API_KEY,password=process.env.APP_PASSWORD;
 if(!path||!key||!password)throw Error('Missing configuration');
 const {decryptVault,encryptVault}=await import('../src/crypto.ts');
 const report=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 if(report.platform!=='Steam'||report.schemaVersion!==1||!report.complete||!Array.isArray(report.games))throw Error('Invalid archive');
 const before=unchanged(report),stats=await collectTop5(report,key);
 console.log('STEAM_TOP5_ATTEMPT '+JSON.stringify(stats));
 if(stats.apiError||!stats.candidates||before!==unchanged(report))throw Error('TOP5_INVARIANT');
 const envelope=JSON.stringify(await encryptVault(report,password,2));
 if(Buffer.byteLength(envelope)>94*1024*1024)throw Error('TOP5_SIZE');
 const temp=path+'.tmp';await writeFile(temp,envelope,{mode:0o600});await rename(temp,path);
 console.log('STEAM_TOP5_COVERAGE '+JSON.stringify(stats));
 console.log('STEAM_TOP5_OTHER_DATA_UNCHANGED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(/^(SGDB|TOP5)_[A-Z_]+$/.test(e.message)?e.message:'Steam TOP5 collection failed; existing archive preserved');process.exitCode=1;});
