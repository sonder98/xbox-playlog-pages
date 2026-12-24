import {refresh as refreshCartridgeCatalog} from './cartridge-catalog-refresh.mjs';
import {readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {cacheNintendoArtwork} from './nintendo-artwork.mjs';
import {enrichNintendoEnglishTitles} from './nintendo-english-titles.mjs';
import {isDeepStrictEqual} from 'node:util';
import {encryptVault,decryptVault} from '../src/crypto.ts';
import {readNintendoHistory} from './nintendo-sync-api.mjs';
import {mergeNintendoState} from './nintendo-sync-state.mjs';

async function main(){
  const file=process.argv[2], password=process.env.APP_PASSWORD||'', nextPassword=process.env.NEW_APP_PASSWORD||password, sessionToken=process.env.NINTENDO_SESSION_TOKEN||'';
  if(!file||password.length<8||nextPassword.length<8||!sessionToken)throw Error('Nintendo sync configuration missing.');
  let previous=null,envelope;
  try{envelope=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw Error('Nintendo checkpoint unreadable; not replacing.');}
  if(envelope){
    try{previous=await decryptVault(envelope,password);}catch{if(nextPassword===password)throw Error('Nintendo checkpoint cannot be decrypted; not replacing.');previous=await decryptVault(envelope,nextPassword);}
  }
  const {history,subject}=await readNintendoHistory(sessionToken);
  const state=mergeNintendoState(previous,history,{subject});
  const totalMinutes=state.games.reduce((sum,g)=>sum+g.totalPlayedMinutes,0);
  const mechanism=process.env.GITHUB_EVENT_NAME==='schedule'||process.env.NINTENDO_SYNC_MECHANISM==='schedule'?'schedule':process.env.GITHUB_EVENT_NAME==='push'?'code-update':'manual';
  state.syncHistory=[{at:state.fetchedAt,games:state.games.length,minutes:totalMinutes,mechanism},...(Array.isArray(previous?.syncHistory)?previous.syncHistory:[])].slice(0,30);
  try{console.log('Nintendo English title coverage: '+JSON.stringify(await enrichNintendoEnglishTitles(state,previous)));}catch{console.warn('Nintendo English metadata unavailable; retaining source titles.');}
  const previousIds=new Set((previous?.games||[]).map(game=>game.gameId));
  const newGames=state.games.some(game=>!previousIds.has(game.gameId));
  try{await refreshCartridgeCatalog(path.dirname(file),new Date(),{newGames});}catch{console.warn('Cartridge catalogue refresh failed; keeping last verified catalogue.');}
  let artwork;
  try{artwork=await cacheNintendoArtwork(state,previous,path.dirname(file),{force:process.env.NINTENDO_FORCE_ARTWORK==='true'});}catch{artwork={sources:state.games.filter(g=>!!g.imageUrl).length,cached:0,wide:0,downloaded:0};}
  console.log('Nintendo artwork coverage: '+JSON.stringify(artwork));
  console.log('Nintendo lifetime minutes: '+totalMinutes);
  const next=await encryptVault(state,nextPassword,2);
  if(!isDeepStrictEqual(await decryptVault(next,nextPassword),state))throw Error('Nintendo encryption round-trip failed.');
  await writeFile(file+'.tmp',JSON.stringify(next),{mode:0o600});
  await rename(file+'.tmp',file);
  console.log('Nintendo sync successful: '+state.games.length+' games, '+state.dailyCoverageDates.length+' covered dates, '+state.dailyLedger.length+' saved day entries.');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Nintendo sync failed.');process.exitCode=1;});
