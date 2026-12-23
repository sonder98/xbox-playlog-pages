import {spawnSync} from 'node:child_process';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {candidateUrls,fetchBytes,inspectNative,selectNative,storeAssets} from './steam-native-artwork.mjs';
const hash=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v)?v:null;
const extractor=fileURLToPath(new URL('./steam-extract-ico.py',import.meta.url));
const root='https://shared.fastly.steamstatic.com/community_assets/images/apps/';
const oldRoot='https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/';
export async function extractIcon(bytes){
 const p=spawnSync('python3',[extractor],{input:bytes,maxBuffer:2*1024*1024,timeout:10000});
 if(p.status!==0||!p.stdout?.length||p.stdout.length>1024*1024)return null;
 const a=await inspectNative(p.stdout,'square');
 return a&&a.width>=256?a:null;
}
async function appInfo(id,fetcher){
 try{
  const r=await fetcher('https://api.steamcmd.net/v1/info/'+id,{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(r.ok)return (await r.json()).data?.[String(id)]?.common??{};
 }catch{}
 return {};
}
export async function chooseSquare(game,info,assets,fetcher=fetch){
 const id=game.appid,client=hash(info.clienticon);
 if(client)for(const base of [root,oldRoot]){
  const source=base+id+'/'+client+'.ico';
  const bytes=await fetchBytes(source,fetcher);
  if(bytes){const a=await extractIcon(bytes);if(a)return {...a,source,tier:'P0'};}
 }
 const icon=hash(info.icon);
 const urls=[...(icon?[root+id+'/'+icon+'_full.jpg',oldRoot+id+'/'+icon+'_full.jpg']:[]),...candidateUrls(game,assets).square];
 const a=await selectNative([...new Set(urls)],'square',fetcher);
 if(a&&a.width>=184)return {...a,tier:'P1'};
 const old=game.nativeArtwork?.square;
 if(old?.width>=184&&old.width===old.height&&old.data&&old.source){
  const verified=await inspectNative(Buffer.from(old.data,'base64'),'square');
  if(verified&&verified.width>=184)return {...old,tier:old.tier==='P0'?'P0':'P1'};
 }
 return null;
}
export async function enrichSquares(report,fetcher=fetch){
 const assets=await storeAssets(report.games.map(g=>g.appid),fetcher);
 let next=0;
 await Promise.all(Array.from({length:6},async()=>{
  while(next<report.games.length){
   const g=report.games[next++];
   const info=await appInfo(g.appid,fetcher);
   const square=await chooseSquare(g,info,assets.get(g.appid),fetcher);
   g.nativeArtwork={...g.nativeArtwork,square};
  }
 }));
 const counts={total:report.games.length,P0:0,P1:0,missing:0};
 for(const g of report.games){const t=g.nativeArtwork.square?.tier;counts[t==='P0'||t==='P1'?t:'missing']++;}
 return counts;
}
function nonSquareDigest(report){
 const data={...report,games:report.games.map(g=>{const {square,...art}=g.nativeArtwork??{};return {...g,nativeArtwork:art};})};
 return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}
async function main(){
 const path=process.argv[2],password=process.env.APP_PASSWORD;
 if(!path||!password)throw Error('Missing configuration');
 const {encryptVault,decryptVault}=await import('../src/crypto.ts');
 const archive=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 if(archive.platform!=='Steam'||archive.schemaVersion!==1||!archive.complete||!Array.isArray(archive.games))throw Error('Invalid archive');
 const before=nonSquareDigest(archive);
 const coverage=await enrichSquares(archive);
 if(!coverage.P0||before!==nonSquareDigest(archive))throw Error('Artwork-only invariant failed');
 const result=await encryptVault(archive,password,2),temp=path+'.tmp';
 await writeFile(temp,JSON.stringify(result),{mode:0o600});await rename(temp,path);
 console.log('STEAM_SQUARE_COVERAGE '+JSON.stringify(coverage));
 console.log('STEAM_NON_SQUARE_DATA_UNCHANGED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Steam square artwork experiment failed; source archive preserved.');process.exitCode=1;});
