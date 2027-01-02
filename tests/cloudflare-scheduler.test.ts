import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {deriveNintendoOwnerProof,nintendoOwnerProofDigest} from '../src/nintendo-auth-session.ts';
const mod=await import(new URL('../cloudflare-sync/scheduler.mjs',import.meta.url).href);
const origin='https://sonder98.github.io';
const ownerProof=await deriveNintendoOwnerProof('fixture-archive-password');
const ownerDigest=await nintendoOwnerProofDigest(ownerProof);
const ownerHeaders={Authorization:'Bearer '+ownerProof};
function fakeKv(){
 const values=new Map<string,string>([['nintendo:owner-proof-digest',ownerDigest]]);
 return {values,async get(key:string):Promise<string|null>{return values.get(key)??null;},async put(key:string,value:string,_options?:{expirationTtl?:number}):Promise<void>{values.set(key,String(value));},async delete(key:string):Promise<void>{values.delete(key);}};
}
async function encryptFixtureSessionToken(secret:string,sessionToken:string):Promise<string>{
 const material=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(secret),'HKDF',false,['deriveKey']);
 const key=await webcrypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('xbox-playlog-nintendo-auth-v1'),info:new TextEncoder().encode('nintendo-session-token')},material,{name:'AES-GCM',length:256},false,['encrypt']);
 const iv=webcrypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('xbox-playlog:nintendo-session:v1')},key,new TextEncoder().encode(sessionToken));
 return JSON.stringify({version:1,iv:Buffer.from(iv).toString('base64url'),ciphertext:Buffer.from(ciphertext).toString('base64url')});
}
const request=(path:string,{method='GET',body,headers={}}:{method?:string;body?:Record<string,unknown>;headers?:Record<string,string>}={})=>new Request('https://worker.example'+path,{method,headers:{Origin:origin,...headers,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
test('Cloudflare schedules match the hourly sync and daily Beijing day-boundary checks',()=>{
 const solo=mod.dispatchRequest('47 * * * *').inputs;
 assert.match(solo.request_id,/^xbox-only-/);
 assert.equal(solo.sync_mechanism,'cloudflare');
 assert.equal(solo.force_sweep,'false');
 assert.equal(mod.dispatchRequest('17 * * * *').inputs.request_id,undefined);
 assert.deepEqual(mod.CRON_RULES,['17 * * * *','47 * * * *','42 15 * * *','2 16 * * *']);
 assert.equal(mod.dispatchRequest(mod.CRON_RULES[0]).inputs.force_sweep,'false');
 assert.equal(mod.dispatchRequest(mod.CRON_RULES[0]).inputs.sync_mechanism,'cloudflare');
 for(const cron of mod.CRON_RULES.slice(2))assert.equal(mod.dispatchRequest(cron).inputs.force_sweep,'true');
 for(const cron of mod.CRON_RULES.slice(2))assert.equal(mod.dispatchRequest(cron).inputs.sync_mechanism,'day-boundary');
 assert.equal(mod.dispatchRequest('17 */2 * * *').inputs.force_sweep,'false','legacy two-hour cron accepted during Cloudflare cutover');
 assert.throws(()=>mod.dispatchRequest('*/1 * * * *'),/Unexpected Cron/);
});
test('Worker sends one authenticated, least-privilege workflow_dispatch per tick',async()=>{
 const seen:Array<{url:string;init:RequestInit}>=[];
 const request:typeof fetch=async(url,init={})=>{seen.push({url:String(url),init:init||{}});return new Response(null,{status:204});};
 const result=await mod.sendScheduledDispatch('42 15 * * *','github_pat_fixture_test',request);
 assert.deepEqual(result,{cron:'42 15 * * *',forceSweep:true,status:204});
 assert.equal(seen.length,1);
 assert.equal(seen[0].url,'https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/sync.yml/dispatches');
 assert.equal(new Headers(seen[0].init.headers).get('authorization'),'Bearer github_pat_fixture_test');
 assert.deepEqual(JSON.parse(String(seen[0].init.body)),{ref:'main',inputs:{force_sweep:'true',sync_mechanism:'day-boundary'}});
});
test('Dispatch failure is surfaced without leaking secrets and missing secret cannot dispatch',async()=>{
 await assert.rejects(mod.sendScheduledDispatch(mod.CRON_RULES[0],'',async()=>new Response(null,{status:204})),/Missing GITHUB_ACTIONS_TOKEN/);
 await assert.rejects(mod.sendScheduledDispatch(mod.CRON_RULES[0],'fixture-secret',async()=>new Response(null,{status:401})),/HTTP 401/);
 assert.equal((await mod.default.fetch()).status,404,'Public root remains closed');
});
test('GitHub sync workflow attributes legacy Worker dispatches without a sync_mechanism input',()=>{
 const workflow=readFileSync('.github/workflows/sync.yml','utf8');
 assert.ok(workflow.includes("inputs.force_sweep == 'true' && 'day-boundary' || 'cloudflare'"));
 assert.ok(workflow.includes("inputs.request_id != '' && 'manual'"));
 assert.ok(workflow.includes("github.event_name == 'push' && 'code-update'"));
});
test('scheduled Worker dispatch retries transient network, 429 and 5xx failures',async()=>{
 const delays:number[]=[],statuses=[429,503,204];let calls=0;
 const request:typeof fetch=async()=>{const status=statuses[calls++];return new Response(null,{status,headers:status===429?{'retry-after':'3'}:{}});};
 const result=await mod.sendScheduledDispatch(mod.CRON_RULES[0],'fixture-secret',request,{pause:async(ms:number)=>{delays.push(ms);}});
 assert.equal(result.status,204);assert.equal(calls,3);assert.deepEqual(delays,[3000,2500]);
});
test('scheduled Worker dispatch retries a transient network failure',async()=>{
 let calls=0;const request:typeof fetch=async()=>{if(++calls===1)throw Error('offline');return new Response(null,{status:204});};
 const result=await mod.sendScheduledDispatch(mod.CRON_RULES[0],'fixture-secret',request,{pause:async()=>{}});
 assert.equal(result.status,204);assert.equal(calls,2);
});
test('Safari-safe Nintendo authorization uses a CORS-simple text/plain request with the owner proof in its body',async()=>{
 const kv=fakeKv(),body={ownerProof,fixture:true};
 const req=new Request('https://worker.example/api/nintendo/auth/start',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(body)});
 assert.equal(req.headers.has('Authorization'),false);
 const response=await mod.default.fetch(req,{NINTENDO_AUTH:kv});
 assert.equal(response.status,200);
 assert.equal(response.headers.get('access-control-allow-origin'),origin);
 const payload=await response.json();assert.match(payload.sessionId,/^[0-9a-f-]{36}$/i);
});
test('mobile Nintendo login start creates a short-lived PKCE session and only returns its login URL',async()=>{
 const kv=fakeKv(),response=await mod.default.fetch(request('/api/nintendo/auth/start',{method:'POST',headers:ownerHeaders}),{NINTENDO_AUTH:kv});
 const body=await response.json();
 assert.equal(response.status,200);assert.match(body.sessionId,/^[0-9a-f-]{36}$/i);assert.equal(body.expiresIn,900);
 const url=new URL(body.authorizationUrl);
 assert.equal(url.origin,'https://accounts.nintendo.com');
 assert.equal(url.searchParams.get('redirect_uri'),'npf5c38e31cd085304b://auth');
 assert.equal(url.searchParams.get('response_type'),'session_token_code');
 const pendingText=await kv.get('nintendo:pending:'+body.sessionId);if(!pendingText)throw new Error('Missing PKCE fixture.');const pending=JSON.parse(pendingText);
 assert.equal(pending.verifier.length>30,true);assert.equal(url.searchParams.get('state'),pending.state);
 assert.ok(url.searchParams.get('session_token_code_challenge'));
 assert.equal(response.headers.get('access-control-allow-origin'),origin);
});
test('mobile Nintendo callback queues only an opaque job and retains the old credential until OIDC completion',async()=>{
 const kv=fakeKv(),secret='fixture-github-token';
 kv.values.set('nintendo:session',await encryptFixtureSessionToken(secret,'old-token'));
 const original=await kv.get('nintendo:session');
 const session=await (await mod.default.fetch(request('/api/nintendo/auth/start',{method:'POST',headers:ownerHeaders}),{NINTENDO_AUTH:kv})).json();
 const pending=JSON.parse((await kv.get('nintendo:pending:'+session.sessionId))!);
 const calls:Array<{url:string;init:RequestInit}>=[];
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk=publicKey.export({format:'jwk'}),now=Math.floor(Date.now()/1000);
 const h=Buffer.from(JSON.stringify({alg:'RS256',kid:'fixture-mobile-job'})).toString('base64url');
 const claims={iss:'https://token.actions.githubusercontent.com',aud:'playlog-nintendo-sync',repository:'sonder98/xbox-playlog-pages',ref:'refs/heads/main',workflow_ref:'sonder98/xbox-playlog-pages/.github/workflows/nintendo-sync.yml@refs/heads/main',iat:now,exp:now+300};
 const p=Buffer.from(JSON.stringify(claims)).toString('base64url'),input=h+'.'+p;
 const token=input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
 const mocked=async(url:string,init:RequestInit={})=>{
  calls.push({url:String(url),init});
  if(String(url).includes('/dispatches'))return new Response(null,{status:204});
  if(String(url).includes('/jwks'))return Response.json({keys:[{...jwk,kid:'fixture-mobile-job'}]});
  throw Error('Worker must not call Nintendo');
 };
 const env={NINTENDO_AUTH:kv,GITHUB_ACTIONS_TOKEN:secret,__testFetch:mocked};
 const callbackUrl='npf5c38e31cd085304b://auth#session_token_code=one-time-code&state='+pending.state;
 const response=await mod.default.fetch(request('/api/nintendo/auth/complete',{method:'POST',headers:ownerHeaders,body:{sessionId:null,callbackUrl}}),env);
 const body=await response.json();assert.equal(response.status,202);assert.equal(body.pending,true);assert.equal(body.jobId,session.sessionId);
 assert.equal(calls.length,1);assert.ok(!String(calls[0].init.body).includes('one-time-code'));
 assert.equal(await kv.get('nintendo:session'),original);
 const encrypted=await kv.get('nintendo:auth-job:'+body.jobId);assert.ok(encrypted);assert.ok(!encrypted.includes('one-time-code'));
 const invoke=(action:string,extra:Record<string,unknown>={})=>mod.default.fetch(request('/api/nintendo/internal/auth-job',{method:'POST',headers:{Authorization:'Bearer '+token},body:{jobId:body.jobId,action,...extra}}),env);
 const denied=await mod.default.fetch(request('/api/nintendo/internal/auth-job',{method:'POST',body:{jobId:body.jobId,action:'claim'}}),env);assert.equal(denied.status,401);
 const claim=await invoke('claim');assert.equal(claim.status,200);assert.deepEqual(await claim.json(),{code:'one-time-code',verifier:pending.verifier});
 assert.equal((await invoke('finish',{sessionToken:'new-token',subject:'owner',games:2})).status,200);
 assert.notEqual(await kv.get('nintendo:session'),original);
 assert.equal(await kv.get('nintendo:auth-job:'+body.jobId),null);
 const status=await mod.default.fetch(request('/api/nintendo/auth/result',{method:'POST',headers:ownerHeaders,body:{jobId:body.jobId}}),env);
 assert.equal((await status.json()).state,'success');
 assert.equal((await (await invoke('claim')).json()).finished,true);
});
test('mobile Nintendo callback rejects wrong state, expired sessions and foreign web origins',async()=>{
 const kv=fakeKv(),start=await mod.default.fetch(request('/api/nintendo/auth/start',{method:'POST',headers:ownerHeaders}),{NINTENDO_AUTH:kv});
 const session=await start.json();
 const wrong=await mod.default.fetch(request('/api/nintendo/auth/complete',{method:'POST',headers:ownerHeaders,body:{sessionId:session.sessionId,callbackUrl:'npf5c38e31cd085304b://auth#session_token_code=code&state=wrong'}}),{NINTENDO_AUTH:kv});
 assert.equal(wrong.status,400);
 const expired=await mod.default.fetch(request('/api/nintendo/auth/complete',{method:'POST',headers:ownerHeaders,body:{sessionId:'00000000-0000-4000-8000-000000000000',callbackUrl:'npf5c38e31cd085304b://auth#session_token_code=code'}}),{NINTENDO_AUTH:kv});
 assert.equal(expired.status,410);
 const foreign=await mod.default.fetch(new Request('https://worker.example/api/nintendo/auth/start',{method:'POST',headers:{Origin:'https://evil.example'}}),{NINTENDO_AUTH:kv});
 assert.equal(foreign.status,403);
});
test('Nintendo authorization rejects an unauthenticated browser before creating a session',async()=>{
 const kv=fakeKv();
 const denied=await mod.default.fetch(request('/api/nintendo/auth/start',{method:'POST'}),{NINTENDO_AUTH:kv});
 assert.equal(denied.status,401);
 const wrong=await mod.default.fetch(request('/api/nintendo/auth/start',{method:'POST',headers:{Authorization:'Bearer '+'0'.repeat(64)}}),{NINTENDO_AUTH:kv});
 assert.equal(wrong.status,403);
 const deniedComplete=await mod.default.fetch(request('/api/nintendo/auth/complete',{method:'POST',body:{}}),{NINTENDO_AUTH:kv});
 assert.equal(deniedComplete.status,401);
 assert.equal(kv.values.size,1);
});
test('GitHub Actions OIDC is verified and restricted to the Nintendo sync workflow',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk=publicKey.export({format:'jwk'}),now=Math.floor(Date.now()/1000);
 const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'fixture-kid'})).toString('base64url');
 const claims={iss:'https://token.actions.githubusercontent.com',aud:'playlog-nintendo-sync',repository:'sonder98/xbox-playlog-pages',ref:'refs/heads/main',workflow_ref:'sonder98/xbox-playlog-pages/.github/workflows/nintendo-sync.yml@refs/heads/main',iat:now,exp:now+300};
 const payload=Buffer.from(JSON.stringify(claims)).toString('base64url'),input=header+'.'+payload;
 const token=input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
 const fetchImpl=async(_url:string)=>Response.json({keys:[{...jwk,kid:'fixture-kid'}]});
 const verified=await mod.verifyGitHubActionsOidc(token,fetchImpl,now);
 assert.equal(verified.repository,'sonder98/xbox-playlog-pages');
 const kv=fakeKv(),digest='a'.repeat(64);
 const enrollment=await mod.default.fetch(request('/api/nintendo/internal/owner',{method:'POST',headers:{Authorization:'Bearer '+token},body:{digest}}),{NINTENDO_AUTH:kv,__testFetch:fetchImpl});
 assert.equal(enrollment.status,200);
 assert.equal(await kv.get('nintendo:owner-proof-digest'),digest);
 const bad=Buffer.from(JSON.stringify({...claims,workflow_ref:'sonder98/xbox-playlog-pages/.github/workflows/sync.yml@refs/heads/main'})).toString('base64url');
 const badInput=header+'.'+bad;
 const badToken=badInput+'.'+sign('RSA-SHA256',Buffer.from(badInput),privateKey).toString('base64url');
 await assert.rejects(mod.verifyGitHubActionsOidc(badToken,fetchImpl,now),/not authorized/);
});
test('protected Nintendo session endpoint accepts a standard Bearer header and decrypts the stored token',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk=publicKey.export({format:'jwk'}),now=Math.floor(Date.now()/1000);
 const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'fixture-endpoint-kid'})).toString('base64url');
 const claims={iss:'https://token.actions.githubusercontent.com',aud:'playlog-nintendo-sync',repository:'sonder98/xbox-playlog-pages',ref:'refs/heads/main',workflow_ref:'sonder98/xbox-playlog-pages/.github/workflows/nintendo-sync.yml@refs/heads/main',iat:now,exp:now+300};
 const payload=Buffer.from(JSON.stringify(claims)).toString('base64url'),input=header+'.'+payload;
 const token=input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
 const kv=fakeKv(),secret='fixture-github-token';
 kv.values.set('nintendo:session',await encryptFixtureSessionToken(secret,'fixture-nintendo-session'));
 const fetchImpl=async(_url:string)=>Response.json({keys:[{...jwk,kid:'fixture-endpoint-kid'}]});
 const response=await mod.default.fetch(request('/api/nintendo/internal/session-token',{headers:{Authorization:'Bearer '+token}}),{NINTENDO_AUTH:kv,GITHUB_ACTIONS_TOKEN:secret,__testFetch:fetchImpl});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{sessionToken:'fixture-nintendo-session'});
});
test('Nintendo sync workflow uses GitHub OIDC and keeps legacy secret fallback during migration',()=>{
 const workflow=readFileSync('.github/workflows/nintendo-sync.yml','utf8');
 assert.ok(workflow.includes('id-token: write'));
 assert.ok(workflow.includes('NINTENDO_AUTH_WORKER_URL'));
 assert.ok(workflow.includes('playlog-nintendo-sync'));
 assert.ok(workflow.includes('secrets.NINTENDO_SESSION_TOKEN'),'Legacy secret remains as a safe migration fallback');
});
test('Pages build receives the public Nintendo Worker URL as a Vite build variable',()=>{
 const workflow=readFileSync('.github/workflows/pages.yml','utf8');
 assert.ok(workflow.includes('VITE_NINTENDO_AUTH_WORKER_URL: https://xbox-playlog-scheduler.sonder98-playlog-3d9eb5.workers.dev'));
});


test('PSN mobile verification exchanges NPSSO, probes PS4/PS5 and trophy APIs, then stores only an encrypted refresh token',async()=>{
 const kv=fakeKv(),secret='fixture-github-token',npsso='A'.repeat(64),calls:Array<{url:string;init:RequestInit}>=[];
 const idToken='e30.'+Buffer.from(JSON.stringify({sub:'psn-account-fixture'})).toString('base64url')+'.signature';
 const fetchImpl=async(url:string,init:RequestInit={})=>{
  const target=String(url);calls.push({url:target,init});
  if(target.includes('/authorize?')){
   assert.equal(new Headers(init.headers).get('cookie'),'npsso='+npsso);
   assert.equal(init.redirect,'manual');
   return new Response(null,{status:302,headers:{location:'com.scee.psxandroid.scecompcall://redirect/?code=v3-fixture-code'}});
  }
  if(target.endsWith('/oauth/token')){
   const body=String(init.body||'');
   if(body.includes('grant_type=authorization_code'))assert.ok(body.includes('code=v3-fixture-code'));
   else assert.ok(body.includes('grant_type=refresh_token'));
   return Response.json({access_token:'fixture-access-token',refresh_token:'fixture-refresh-token',id_token: idToken,expires_in:3600,refresh_token_expires_in:5184000});
  }
  if(target.includes('/gamelist/v2/users/me/titles')){
   return Response.json({totalItemCount:2,titles:[
    {titleId:'CUSA00001_00',name:'PS4 Test Game',localizedName:'PS4 Test Game',category:'ps4_game',playDuration:'PT10H30M0S',firstPlayedDateTime:'2022-01-01T00:00:00Z',lastPlayedDateTime:'2026-12-09T00:00:00Z',imageUrl:'https://image.example/ps4.jpg',playCount:12},
    {titleId:'PPSA00002_00',name:'PS5 Test Game',localizedName:'PS5 Test Game',category:'ps5_native_game',playDuration:'PT2H15M0S',firstPlayedDateTime:'2024-01-01T00:00:00Z',lastPlayedDateTime:'2026-12-08T00:00:00Z',imageUrl:'https://image.example/ps5.jpg',playCount:3}
   ]});
  }
  if(target.includes('/trophy/v1/users/me/trophyTitles'))return Response.json({totalItemCount:1,trophyTitles:[{npServiceName:'trophy2',npCommunicationId:'NPWR12345_00',trophyTitleName:'PS5 Test Game',trophyTitlePlatform:'PS5',hasTrophyGroups:true,definedTrophies:{bronze:2,silver:1,gold:1,platinum:1},earnedTrophies:{bronze:2,silver:1,gold:0,platinum:0}}]});
  if(target.includes('/trophyGroups?'))return Response.json({trophyGroups:[{trophyGroupId:'default',trophyGroupName:'Main Game'},{trophyGroupId:'001',trophyGroupName:'DLC 1'}]});
  if(target.includes('/trophyGroups/all/trophies?'))return Response.json({totalItemCount:5,trophies:[{earned:true,earnedDateTime:'2026-01-01T00:00:00Z'},{earned:true,earnedDateTime:'2026-02-01T00:00:00Z'},{earned:false}]});
  throw Error('Unexpected PSN request: '+target);
 };
 const response=await mod.default.fetch(request('/api/psn/auth/verify',{method:'POST',headers:ownerHeaders,body:{npsso}}),{NINTENDO_AUTH:kv,GITHUB_ACTIONS_TOKEN:secret,__testFetch:fetchImpl});
 const result=await response.json();
 assert.equal(response.status,200);assert.equal(result.ok,true);
 assert.equal(result.report.gameCount,2);assert.equal(result.report.ps4Count,1);assert.equal(result.report.ps5Count,1);
 assert.equal(result.report.totalHours,12.8);assert.equal(result.report.trophyTitleCount,1);
 assert.equal(result.report.sampleTrophy.groupCount,2);assert.equal(result.report.sampleTrophy.earnedWithDateCount,2);
 const encrypted=await kv.get('psn:refresh-token');assert.ok(encrypted);assert.ok(!encrypted.includes('fixture-refresh-token'));assert.ok(!encrypted.includes(npsso));
 const metadata=JSON.parse((await kv.get('psn:metadata'))!);assert.equal(metadata.games,2);assert.equal(metadata.subjectHash.length,64);assert.equal(metadata.subject,undefined);
 assert.equal(calls[0].url.includes('npsso='),false,'NPSSO must not appear in request URLs');
 const status=await mod.default.fetch(request('/api/psn/auth/status',{method:'POST',headers:ownerHeaders,body:{}}),{NINTENDO_AUTH:kv});
 assert.equal((await status.json()).connected,true);
});
test('PSN validation requires the unlocked archive proof and does not call Sony for unauthorized requests',async()=>{
 const kv=fakeKv();let calls=0;
 const denied=await mod.default.fetch(request('/api/psn/auth/verify',{method:'POST',body:{npsso:'A'.repeat(64)}}),{NINTENDO_AUTH:kv,__testFetch:async()=>{calls++;return Response.json({});}});
 assert.equal(denied.status,401);assert.equal(calls,0);assert.equal(await kv.get('psn:refresh-token'),null);
});

test('Nintendo legacy credential migrates to dedicated key and survives a simulated GitHub token rotation',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const kid='nintendo-key-migration-fixture',jwk=publicKey.export({format:'jwk'}),now=Math.floor(Date.now()/1000);
 const header=Buffer.from(JSON.stringify({alg:'RS256',kid})).toString('base64url');
 const claims={iss:'https://token.actions.githubusercontent.com',aud:'playlog-nintendo-sync',repository:'sonder98/xbox-playlog-pages',ref:'refs/heads/main',workflow_ref:'sonder98/xbox-playlog-pages/.github/workflows/nintendo-sync.yml@refs/heads/main',iat:now,exp:now+300};
 const input=header+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url');
 const token=input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
 const kv=fakeKv(),old='old-pat-fixture',dedicated='a'.repeat(64);
 kv.values.set('nintendo:session',await encryptFixtureSessionToken(old,'fixture-session'));
 const invoke=(pat:string,key:string=dedicated)=>mod.default.fetch(request('/api/nintendo/internal/session-token',{headers:{Authorization:'Bearer '+token}}),{NINTENDO_AUTH:kv,GITHUB_ACTIONS_TOKEN:pat,PLAYLOG_AUTH_ENCRYPTION_KEY:key,__testFetch:async()=>Response.json({keys:[{...jwk,kid}]})});
 assert.deepEqual(await (await invoke(old)).json(),{sessionToken:'fixture-session'});
 const migrated=(await kv.get('nintendo:session'))!;
 assert.equal(JSON.parse(migrated).version,2);assert.ok(!migrated.includes('fixture-session'));
 assert.deepEqual(await (await invoke('new-pat-fixture')).json(),{sessionToken:'fixture-session'});
 assert.equal(await kv.get('nintendo:session'),migrated);
 assert.equal((await invoke('new-pat-fixture','b'.repeat(64))).status,502);
 assert.equal(await kv.get('nintendo:session'),migrated);
});


test('Independent Cloudflare health cron dispatches only the health workflow and retries temporary failure',async()=>{
 const calls:Array<{url:string;body:unknown}>=[];const request:typeof fetch=async(url,init)=>{calls.push({url:String(url),body:JSON.parse(String(init?.body))});return new Response(null,{status:calls.length===1?503:204});};
 const result=await mod.sendScheduledDispatch(mod.HEALTH_CRON,'fixture-secret',request,{pause:async()=>{}});
 assert.equal(result.status,204);assert.equal(result.forceSweep,false);assert.equal(calls.length,2);
 for(const call of calls){assert.equal(call.url,'https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/sync-health.yml/dispatches');assert.deepEqual(call.body,{ref:'main'});}
 assert.equal(mod.HEALTH_CRON,'37 * * * *');
});
