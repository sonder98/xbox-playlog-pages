import sharp from 'sharp';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {queryGrids,rankGrids,loadGrid} from './steamgriddb-square-lab.mjs';

export async function packCandidate(image){
 const bytes=Buffer.from(image.data,'base64');
 for(const size of [...new Set([image.width,512])]){
  for(const quality of [85,75,65,55]){
   const pipeline=sharp(bytes,{limitInputPixels:2_000_000});
   if(size!==image.width)pipeline.resize(size,size,{fit:'inside',withoutEnlargement:true});
   const data=await pipeline.webp({quality}).toBuffer();
   if(data.length<=160*1024)return {...image,type:'image/webp',data:data.toString('base64'),width:size,height:size,sourceWidth:image.width,sourceHeight:image.height};
  }
 }
 return null;
}
export async function collectTop3(report,key,fetcher=fetch){
 const probe=await queryGrids(413150,key,fetcher);
 if(probe.status!=='ok')throw Error('SGDB_PROBE_FAILED');
 const stats={total:report.games.length,three:0,two:0,one:0,zero:0,candidates:0,officialFallback:0,missing:0,apiError:0,bytes:0};
 let cursor=0;
 await Promise.all(Array.from({length:5},async()=>{
  while(cursor<report.games.length){
   const game=report.games[cursor++],old=game.nativeArtwork??{};
   const response=await queryGrids(game.appid,key,fetcher);
   if(!['ok','not-found'].includes(response.status)){stats.apiError++;continue;}
   const candidates=[];
   for(const row of rankGrids(response.rows).slice(0,12)){
    const image=old.square?.tier==='SGDB'&&old.square.gridId===row.id?old.square:await loadGrid(row,fetcher);
    if(!image)continue;
    const packed=await packCandidate(image);
    if(packed)candidates.push(packed);
    if(candidates.length===3)break;
   }
   const official=old.officialSquare??(old.square?.tier==='SGDB'?null:old.square)??null;
   const {portraitCrop,sgdb,square,...rest}=old;
   game.nativeArtwork={...rest,square:official,officialSquare:official,sgdb:{status:response.status,selectedId:candidates[0]?.gridId??null,candidates}};
   stats[['zero','one','two','three'][candidates.length]]++;
   stats.candidates+=candidates.length;
   stats.bytes+=candidates.reduce((sum,c)=>sum+Buffer.from(c.data,'base64').length,0);
   if(!candidates.length){if(official)stats.officialFallback++;else stats.missing++;}
  }
 }));
 return stats;
}
function unchanged(report){
 return createHash('sha256').update(JSON.stringify({...report,games:report.games.map(g=>{const {square,officialSquare,sgdb,portraitCrop,...rest}=g.nativeArtwork??{};return {...g,nativeArtwork:rest};})})).digest('hex');
}
async function main(){
 const path=process.argv[2],key=process.env.STEAMGRIDDB_API_KEY,password=process.env.APP_PASSWORD;
 if(!path||!key||!password)throw Error('Missing configuration');
 const {decryptVault,encryptVault}=await import('../src/crypto.ts');
 const report=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 if(report.platform!=='Steam'||report.schemaVersion!==1||!report.complete||!Array.isArray(report.games))throw Error('Invalid archive');
 const before=unchanged(report),stats=await collectTop3(report,key);
 console.log('STEAM_TOP3_ATTEMPT '+JSON.stringify(stats));
 if(stats.apiError||!stats.candidates||before!==unchanged(report))throw Error('TOP3_INVARIANT');
 const envelope=JSON.stringify(await encryptVault(report,password,2));
 if(Buffer.byteLength(envelope)>95*1024*1024)throw Error('TOP3_SIZE');
 const temp=path+'.tmp';await writeFile(temp,envelope,{mode:0o600});await rename(temp,path);
 console.log('STEAM_TOP3_COVERAGE '+JSON.stringify(stats));
 console.log('STEAM_TOP3_OTHER_DATA_UNCHANGED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(/^(SGDB|TOP3)_[A-Z_]+$/.test(e.message)?e.message:'TOP3 collection failed; existing archive preserved');process.exitCode=1;});
