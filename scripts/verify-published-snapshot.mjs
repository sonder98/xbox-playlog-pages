// Verify the actual encrypted payload, not just its advertised status hash.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const origin='https://sonder98.github.io/xbox-playlog-pages/';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function verifyPublishedSnapshot({expectedStatus,expectedVault,fetchImpl=fetch,
 base=origin,attempts=32,delayMs,sleep=pause,log=console.log,
 nonce=String(process.env.GITHUB_RUN_ID||'local')+'-'+String(process.env.GITHUB_RUN_ATTEMPT||'1')+'-'+Date.now()}){
 const expected=expectedStatus?.vaultSha256;
 if(!validHash(expected)||hash(expectedVault)!==expected||!Number.isFinite(Date.parse(expectedStatus?.latestAt)))throw Error('Staged Xbox snapshot/status integrity check failed.');
 log('Staged Xbox snapshot: sha256='+expected+' latestAt='+expectedStatus.latestAt);
 for(let attempt=1;attempt<=attempts;attempt++){
  let actual='unavailable',actualAt='unavailable',payloadHash='not-read',age='unknown',edge='unknown';
  const suffix='?verify='+encodeURIComponent(nonce+'-'+attempt);
  const request=name=>fetchImpl(new URL(name+suffix,base),{cache:'no-store',headers:{'Cache-Control':'no-cache, no-store, max-age=0','Pragma':'no-cache'},signal:AbortSignal.timeout(12000)});
  try{
   const response=await request('status.json');
   edge=(response.headers.get('x-served-by')||'unknown').replace(/[^a-zA-Z0-9, ._-]/g,'').slice(0,160);
   const ageHeader=response.headers.get('age');
   if(ageHeader&&/^\d+$/.test(ageHeader))age=ageHeader;
   if(response.ok){
    const status=await response.json();
    if(validHash(status?.vaultSha256))actual=status.vaultSha256;
    if(Number.isFinite(Date.parse(status?.latestAt)))actualAt=new Date(status.latestAt).toISOString();
    if(actual===expected&&Date.parse(actualAt)===Date.parse(expectedStatus.latestAt)){
     const vault=await request('vault.json');
     if(vault.ok)payloadHash=hash(Buffer.from(await vault.arrayBuffer()));
     if(payloadHash===expected){log('Published Xbox encrypted snapshot verified: sha256='+expected+' (attempt '+attempt+')');return;}
    }
   }
  }catch{/* Retry transient network, parsing and edge propagation failures. */}
  log('Published Xbox verification '+attempt+'/'+attempts+': status='+actual+' latestAt='+actualAt+' ciphertext='+payloadHash+' cacheAge='+age+' edge='+edge);
  if(attempt<attempts)await sleep(delayMs??(attempt<=12?5000:attempt<=24?15000:30000));
 }
 throw Error('Published Xbox status/ciphertext did not match the staged snapshot; publication is not verified.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const expectedStatus=JSON.parse(await readFile('dist/status.json','utf8'));
  const expectedVault=await readFile('dist/vault.json');
  await verifyPublishedSnapshot({expectedStatus,expectedVault});
 }catch(error){console.error('::error::'+(error instanceof Error?error.message:'Xbox verification failed'));process.exitCode=1;}
}
