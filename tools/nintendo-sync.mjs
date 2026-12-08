import {readFile,writeFile,rename} from 'node:fs/promises';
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
  const next=await encryptVault(state,nextPassword,2);
  if(!isDeepStrictEqual(await decryptVault(next,nextPassword),state))throw Error('Nintendo encryption round-trip failed.');
  await writeFile(file+'.tmp',JSON.stringify(next),{mode:0o600});
  await rename(file+'.tmp',file);
  console.log('Nintendo sync successful: '+state.games.length+' games, '+state.dailyCoverageDates.length+' covered dates, '+state.dailyLedger.length+' saved day entries.');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Nintendo sync failed.');process.exitCode=1;});
