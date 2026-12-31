import {readFile,writeFile,rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {decryptVault,encryptVault} from '../src/crypto.ts';
const DAY=86400000;
export function pendingSteamArtwork(games,{force=false,now=Date.now(),limit=6}={}){
 if(force)return games;
 const due=games.filter(g=>{
  const art=g.nativeArtwork,at=Date.parse(art?.checkedAt||'');
  if(!art)return true;
  // Old snapshots already contain valid candidates. Do not reprocess them just for migration.
  if(!Number.isFinite(at)&&art.hero&&art.sgdb?.candidates?.length)return false;
  if(Number.isFinite(at)&&now-at<DAY)return false;
  return !art.hero||!art.sgdb||!art.sgdb.candidates?.length;
 });
 return due.sort((a,b)=>Number(!!a.nativeArtwork)-Number(!!b.nativeArtwork)||(Date.parse(a.nativeArtwork?.checkedAt||'')||0)-(Date.parse(b.nativeArtwork?.checkedAt||'')||0)).slice(0,limit);
}
async function main(){
 const [mode,file]=process.argv.slice(2),password=process.env.APP_PASSWORD,force=process.env.STEAM_FORCE_ARTWORK==='true';
 if(!file||!password)throw Error('Missing archive configuration');
 const report=await decryptVault(JSON.parse(await readFile(file,'utf8')),password);
 if(report?.platform!=='Steam'||report.complete!==true||!Array.isArray(report.games))throw Error('Invalid archive');
 const pending=pendingSteamArtwork(report.games,{force});
 const centers=report.games.filter(g=>!g.nativeArtwork?.center&&Date.now()-(g.nativeArtwork?.centerAttempt||0)>7*DAY);
 if(mode==='--pending'){console.log(pending.length||centers.length?'true':'false');return;}
 if(mode!=='--refresh')throw Error('Invalid artwork mode');
 if(centers.length){
  const {generateCenters}=await import('./steam-center.mjs');
  await generateCenters(centers);
 }
 if(pending.length){
 const {enrichNativeArtwork}=await import('./steam-native-artwork.mjs');
 const {collectTop5}=await import('./steam-cover-management-lab.mjs');
 const subset={games:pending.map(g=>structuredClone(g))};
 // New/missing titles get official square and hero before the existing TOP5 fallback chain.
 const native=await enrichNativeArtwork(subset);
 let top5=null;
 if(process.env.STEAMGRIDDB_API_KEY)try{top5=await collectTop5(subset,process.env.STEAMGRIDDB_API_KEY);}catch{}
 const at=new Date().toISOString(),updated=new Map(subset.games.map(g=>[g.appid,g.nativeArtwork]));
 for(const game of pending){
  const art=updated.get(game.appid);
  if(!art)continue;
  const old=game.nativeArtwork||{};
  // Never discard already archived art/candidate IDs on an unsuccessful refresh.
  const candidates=art.sgdb?.candidates||[],previous=old.sgdb?.candidates||[];
  const retained=[...previous,...candidates.filter(c=>!previous.some(p=>p.gridId===c.gridId))].slice(0,5);
  game.nativeArtwork={...old,...art,officialSquare:art.officialSquare||old.officialSquare||null,square:art.square||old.square||null,hero:art.hero||old.hero||null,portraitCrop:art.portraitCrop||old.portraitCrop||null,sgdb:{...old.sgdb,...art.sgdb,candidates:retained,selectedId:retained[0]?.gridId??null},checkedAt:at};
 }
 }
 const envelope=JSON.stringify(await encryptVault(report,password,2));
 if(Buffer.byteLength(envelope)>350_000_000)throw Error('Artwork size limit');
 await writeFile(file+'.tmp',envelope,{mode:0o600});await rename(file+'.tmp',file);
 console.log('STEAM_ARTWORK_INCREMENTAL '+JSON.stringify({attempted:pending.length,centered:report.games.filter(g=>g.nativeArtwork?.center).length}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Steam artwork refresh unavailable; game records and previous cover candidates preserved.');process.exitCode=1;});
