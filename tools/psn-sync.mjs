import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {decryptVault,encryptVault} from '../src/crypto.ts';
import {fetchPsnGames,fetchPsnTrophyTitles,fetchPsnTitleDetails} from './psn-sync-api.mjs';
import {buildPlayStationLibrary} from './psn-library-model.mjs';
import {cachePlayStationArtwork} from './psn-artwork.mjs';

const target=process.argv[2]||'playstation-vault.json';
const password=process.env.APP_PASSWORD,accessToken=process.env.PSN_ACCESS_TOKEN;
if(!password||password.length<8)throw new Error('APP_PASSWORD is required.');
if(!accessToken)throw new Error('PSN_ACCESS_TOKEN is required.');
let previous=null;
try{previous=await decryptVault(JSON.parse(await readFile(target,'utf8')),password);}catch(error){if(error.code!=='ENOENT')throw new Error('Existing PlayStation snapshot could not be decrypted; refusing to overwrite it.');}
const [gameResult,trophyTitles]=await Promise.all([fetchPsnGames(accessToken),fetchPsnTrophyTitles(accessToken)]);
const library=await buildPlayStationLibrary({
 games:gameResult.games,trophyTitles,previous,
 fetchedAt:new Date().toISOString(),
 fetchTitleDetails:title=>fetchPsnTitleDetails(accessToken,title),
 mechanism:process.env.PSN_SYNC_MECHANISM||'schedule'
});
const artwork=await cachePlayStationArtwork(library,{root:dirname(target)==='.'?'.':dirname(target),force:process.env.PSN_FORCE_ARTWORK==='true'});
const envelope=await encryptVault(library,password,2);
const verified=await decryptVault(envelope,password);
if(verified.schemaVersion!==1||verified.platform!=='PlayStation'||verified.games?.length!==library.games.length)throw new Error('Encrypted PlayStation snapshot verification failed.');
await mkdir(dirname(target),{recursive:true});
await writeFile(target,JSON.stringify(envelope));
console.log(JSON.stringify({fetchedAt:library.fetchedAt,games:library.games.length,ps4:library.games.filter(x=>x.category==='ps4_game').length,ps5:library.games.filter(x=>x.category==='ps5_native_game').length,totalHours:Math.round(library.games.reduce((sum,x)=>sum+x.minutes,0)/60*10)/10,trophyGames:library.games.filter(x=>x.total>0).length,trophies:library.games.reduce((sum,x)=>sum+x.earned,0),trophyDetailsFetched:library.diagnostics.trophyDetailsFetched,ambiguousTrophyMatches:library.diagnostics.ambiguousTrophyMatches,unmatchedTrophyGames:library.diagnostics.unmatchedTrophyGames,artwork}));
