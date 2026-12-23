import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';

const types=new Map([['image/webp','webp'],['image/jpeg','jpg'],['image/png','png'],['image/gif','gif']]);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function externalize(item,mediaDir,stats){
 if(!item||typeof item!=='object'||typeof item.data!=='string')return item;
 const extension=types.get(item.type);
 if(!extension)throw Error('Unsupported Steam artwork type');
 const bytes=Buffer.from(item.data,'base64');
 if(!bytes.length||bytes.length>1024*1024||bytes.toString('base64').replace(/=+$/,'')!==item.data.replace(/=+$/,''))throw Error('Invalid Steam artwork bytes');
 const filename=digest(bytes)+'.'+extension;
 await writeFile(join(mediaDir,filename),bytes);
 stats.files.add(filename);stats.bytes+=bytes.length;
 const {data,...rest}=item;
 return {...rest,size:bytes.length,path:'assets/steam-media/'+filename};
}
export async function exportSteamWebArchive(input,outputDir,password){
 if(!input||!outputDir||typeof password!=='string'||password.length<8)throw Error('Missing Steam export configuration');
 const {decryptVault,encryptVault}=await import('../src/crypto.ts');
 const envelope=JSON.parse(await readFile(input,'utf8'));
 const archive=await decryptVault(envelope,password);
 if(archive?.schemaVersion!==1||archive.platform!=='Steam'||archive.complete!==true||!Array.isArray(archive.games))throw Error('Invalid Steam archive; web export stopped');
 const mediaDir=join(outputDir,'assets','steam-media');
 await rm(mediaDir,{recursive:true,force:true});await mkdir(mediaDir,{recursive:true});
 const stats={files:new Set(),bytes:0};
 for(const game of archive.games){
  const art=game.nativeArtwork;
  if(!art)continue;
  for(const key of ['square','officialSquare','hero','portraitCrop'])if(art[key])art[key]=await externalize(art[key],mediaDir,stats);
  if(art.sgdb?.candidates)art.sgdb.candidates=await Promise.all(art.sgdb.candidates.map(item=>externalize(item,mediaDir,stats)));
 }
 if(archive.artwork?.cache){
  for(const [key,item] of Object.entries(archive.artwork.cache))archive.artwork.cache[key]=await externalize(item,mediaDir,stats);
 }
 const encrypted=JSON.stringify(await encryptVault(archive,password,2));
 await mkdir(outputDir,{recursive:true});
 const temp=join(outputDir,'steam-vault.json.tmp');
 await writeFile(temp,encrypted,{mode:0o600});await writeFile(join(outputDir,'steam-vault.json'),encrypted,{mode:0o600});await rm(temp,{force:true});
 const result={games:archive.games.length,mediaFiles:stats.files.size,mediaBytes:stats.bytes,encryptedBytes:Buffer.byteLength(encrypted)};
 console.log('STEAM_WEB_EXPORT '+JSON.stringify(result));
 return result;
}
async function main(){
 const [input,outputDir]=process.argv.slice(2),password=process.env.APP_PASSWORD;
 await exportSteamWebArchive(input,outputDir,password);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Steam web export failed; previous published archive is unchanged.');process.exitCode=1;});
