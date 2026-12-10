import {readFile,appendFile} from 'node:fs/promises';
import {decryptVault} from '../src/crypto.ts';
import {exchangeSessionToken,readNintendoHistory} from './nintendo-sync-api.mjs';

const jobId=(process.env.MOBILE_AUTH_REQUEST_ID||'').replace(/^mobile-auth-/,'');
const url=(process.env.NINTENDO_AUTH_WORKER_URL||'').replace(/\/+$/,'');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function worker(body){
 const oidc=await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL+'&audience=playlog-nintendo-sync',{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(15000)});
 if(!oidc.ok)throw Error('Worker identity unavailable');
 const {value}=await oidc.json();
 const res=await fetch(url+'/api/nintendo/internal/auth-job',{method:'POST',headers:{Authorization:'Bearer '+value,'Content-Type':'application/json'},body:JSON.stringify({jobId,...body}),signal:AbortSignal.timeout(15000)});
 if(!res.ok){const e=Error('Worker authorization request failed');e.status=res.status;throw e;}
 return res.json();
}
async function main(){
 if(!/^[0-9a-f-]{36}$/i.test(jobId)||!url)throw Error('Authorization job configuration missing');
 let job;
 // KV can take time to become visible in another region.
 for(let attempt=0;attempt<15;attempt++){
  try{job=await worker({action:'claim'});break;}catch(e){if(e.status!==404||attempt===14)throw e;await pause(4000);}
 }
 if(job.finished){
  // A duplicate dispatch must never exchange the one-time code again.
  if(job.state!=='success')throw Error('Authorization job already failed');
  await appendFile(process.env.GITHUB_OUTPUT,'configured=false\n');return;
 }
 if(typeof job.code!=='string'||typeof job.verifier!=='string')throw Error('Authorization job incomplete');
 const envelope=JSON.parse(await readFile(process.argv[2],'utf8'));
 let baseline;
 try{baseline=await decryptVault(envelope,process.env.APP_PASSWORD);}catch{baseline=await decryptVault(envelope,process.env.NEW_APP_PASSWORD||process.env.APP_PASSWORD);}
 const sessionToken=await exchangeSessionToken(job.code,job.verifier);
 const first=await readNintendoHistory(sessionToken),second=await readNintendoHistory(sessionToken);
 if(!first.subject||first.subject!==second.subject||(baseline.subject&&baseline.subject!==first.subject)||!first.history.playHistories.length||!second.history.playHistories.length)throw Error('Nintendo account or inventory validation failed');
 // Validate against the encrypted historical account before replacing the old credential.
 const result=await worker({action:'finish',sessionToken,subject:first.subject,games:second.history.playHistories.length});
 if(!result.ok)throw Error('Authorization could not be committed');
 if(/[\r\n]/.test(sessionToken))throw Error('Unexpected credential format');
 console.log('::add-mask::'+sessionToken);
 await appendFile(process.env.GITHUB_ENV,'NINTENDO_SESSION_TOKEN='+sessionToken+'\n');
 await appendFile(process.env.GITHUB_OUTPUT,'configured=true\n');
 console.log('Nintendo mobile authorization validated and saved.');
}
main().catch(async()=>{try{await worker({action:'fail'});}catch{}console.error('Nintendo mobile authorization failed; previous credentials retained unless the verified replacement was already committed.');process.exitCode=1;});
