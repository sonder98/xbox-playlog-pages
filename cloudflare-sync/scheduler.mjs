// Cloudflare Worker: hourly GitHub dispatch plus mobile Nintendo reauthorization.
// Bind a KV namespace as NINTENDO_AUTH. Keep GITHUB_ACTIONS_TOKEN as a Worker Secret.
// The Nintendo session token is encrypted in KV using a key derived from that secret.
const endpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/sync.yml/dispatches';
const nintendoDispatchEndpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/nintendo-sync.yml/dispatches';
const clientId='5c38e31cd085304b';
const redirectUri='npf'+clientId+'://auth';
const accounts='https://accounts.nintendo.com';
const historyUrl='https://app-api.znej.nintendo.com/api/v2.0/users/me/play_histories';
const userAgent='com.nintendo.znej/3.0.3 (iOS/26.0.1)';
const repo='sonder98/xbox-playlog-pages';
const workflowRef=repo+'/.github/workflows/nintendo-sync.yml@refs/heads/main';
const oidcAudience='playlog-nintendo-sync';
const allowedOrigins=new Set(['https://sonder98.github.io','http://localhost:5173','http://127.0.0.1:4173']);
export const CRON_RULES=Object.freeze(['17 * * * *','42 15 * * *','2 16 * * *']);
const LEGACY_TWO_HOUR_CRON='17 */2 * * *';
const retryable=new Set([408,425,429,500,502,503,504]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let jwksCache=null,jwksCachedAt=0;
function retryDelay(response,attempt){
 const raw=response?.headers.get('retry-after');
 if(raw){const seconds=Number(raw);if(Number.isFinite(seconds)&&seconds>=0)return Math.min(30000,Math.max(250,seconds*1000));const date=Date.parse(raw);if(Number.isFinite(date))return Math.min(30000,Math.max(250,date-Date.now()));}
 return [1000,2500,6000][Math.min(attempt-1,2)];
}
export function dispatchRequest(cron){
 if(!CRON_RULES.includes(cron)&&cron!==LEGACY_TWO_HOUR_CRON)throw new Error('Unexpected Cron Trigger: '+cron);
 const forceSweep=cron==='42 15 * * *'||cron==='2 16 * * *';
 return {ref:'main',inputs:{force_sweep:forceSweep?'true':'false',sync_mechanism:forceSweep?'day-boundary':'cloudflare'}};
}
export async function sendScheduledDispatch(cron,token,request=fetch,options={}){
 if(typeof token!=='string'||!token.trim())throw new Error('Missing GITHUB_ACTIONS_TOKEN Worker Secret');
 const payload=dispatchRequest(cron),pause=options.pause||sleep,maxAttempts=Math.max(1,Math.min(5,options.maxAttempts??4));
 for(let attempt=1;attempt<=maxAttempts;attempt++){
  let response;
  try{response=await request(endpoint,{method:'POST',headers:{'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'XBOX-Playlog-Cloudflare-Cron','Content-Type':'application/json'},body:JSON.stringify(payload)});}
  catch{if(attempt<maxAttempts){await pause(retryDelay(undefined,attempt));continue;}throw new Error('GitHub workflow dispatch connection failed after retries.');}
  if(response.status===200||response.status===204)return {cron,forceSweep:payload.inputs.force_sweep==='true',status:response.status};
  if(retryable.has(response.status)&&attempt<maxAttempts){await pause(retryDelay(response,attempt));continue;}
  throw new Error('GitHub workflow dispatch failed (HTTP '+response.status+')');
 }
 throw new Error('GitHub workflow dispatch failed after retries.');
}
function bytesToBase64Url(bytes){
 let binary='';for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);
 return btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
function base64UrlToBytes(value){
 const normalized=String(value).replace(/-/g,'+').replace(/_/g,'/');
 const binary=atob(normalized+'='.repeat((4-normalized.length%4)%4));
 return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
function decodeJwtPart(value){return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));}
function jsonResponse(request,payload,status=200){
 const origin=request?.headers?.get('Origin')||'';
 const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'});
 if(allowedOrigins.has(origin)){
  headers.set('Access-Control-Allow-Origin',origin);
  headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers','Content-Type, Authorization');
  headers.set('Access-Control-Max-Age','86400');
  headers.set('Vary','Origin');
 }
 return new Response(JSON.stringify(payload),{status,headers});
}
function requestOriginAllowed(request){
 const origin=request.headers.get('Origin');
 return !origin||allowedOrigins.has(origin);
}
function requireKv(env){
 if(!env?.NINTENDO_AUTH||typeof env.NINTENDO_AUTH.get!=='function'||typeof env.NINTENDO_AUTH.put!=='function')throw Object.assign(new Error('Nintendo authorization storage is not configured.'),{status:503});
 return env.NINTENDO_AUTH;
}
function randomBase64Url(size){return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(size)));}
export async function createNintendoLoginRequest(){
 const state=randomBase64Url(36),verifier=randomBase64Url(32);
 const challenge=bytesToBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const url=new URL('/connect/1.0.0/authorize',accounts);
 url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'session_token_code',scope:'openid user user.mii user.email user.links[].id',session_token_code_challenge:challenge,session_token_code_challenge_method:'S256',state,theme:'login_form'}).toString();
 return {url:url.href,state,verifier};
}
function readNintendoCallback(input){
 let url;
 try{url=new URL(String(input).trim());}catch{throw Object.assign(new Error('授权链接无效，请复制 Nintendo 红色按钮的完整链接。'),{status:400});}
 if(url.protocol!=='npf'+clientId+':'||url.hostname!=='auth')throw Object.assign(new Error('请复制 Nintendo 红色按钮的链接，而不是网页地址。'),{status:400});
 const params=new URLSearchParams((url.hash||'').replace(/^#/,'')||url.search.replace(/^\?/,'')),code=params.get('session_token_code'),state=params.get('state');
 if(!code||params.getAll('session_token_code').length!==1||params.getAll('state').length>1)throw Object.assign(new Error('授权链接不完整，请在 Edge 重新复制完整链接。'),{status:400});
 if(state!==null&&!/^[A-Za-z0-9_-]{48}$/.test(state))throw Object.assign(new Error('授权会话校验值不正确，请使用本次登录返回的链接。'),{status:400});
 return {code,state};
}
export function parseNintendoCallback(input,state){
 const callback=readNintendoCallback(input);
 if(callback.state!==null&&callback.state!==state)throw Object.assign(new Error('授权链接属于另一场登录，请使用原登录地址重新获取链接。'),{status:400});
 return callback.code;
}
async function requireNintendoOwner(request,kv){
 const expected=await kv.get('nintendo:owner-proof-digest');
 if(!expected)throw Object.assign(new Error('授权安全校验尚未初始化，请稍后重试。'),{status:503});
 const proof=(request.headers.get('Authorization')||'').match(/^Bearer ([0-9a-f]{64})$/i)?.[1];
 if(!proof)throw Object.assign(new Error('请重新解锁游戏档案后再授权。'),{status:401});
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof)));
 const actual=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 let difference=expected.length^actual.length;
 for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^(expected.charCodeAt(i)||0);
 if(difference)throw Object.assign(new Error('档案安全校验失败，请重新解锁最新档案。'),{status:403});
}
class NintendoHttpError extends Error{constructor(stage,status){super(stage+' failed (HTTP '+status+').');this.status=status;}}
async function safeNintendoJson(fetchImpl,url,init,stage){
 let response;
 try{response=await fetchImpl(url,{...init,redirect:'error',signal:AbortSignal.timeout(20000)});}
 catch{throw new Error(stage+' network failure.');}
 if(!response.ok)throw new NintendoHttpError(stage,response.status);
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength>8*1024*1024)throw new Error(stage+' response too large.');
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw new Error(stage+' invalid JSON.');}
}
const nintendoHeaders={'Accept':'application/json','User-Agent':userAgent};
async function exchangeNintendoSessionToken(code,verifier,fetchImpl){
 const result=await safeNintendoJson(fetchImpl,accounts+'/connect/1.0.0/api/session_token',{method:'POST',headers:{...nintendoHeaders,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,session_token_code:code,session_token_code_verifier:verifier}).toString()},'Nintendo authorization');
 if(typeof result.session_token!=='string'||!result.session_token)throw new Error('Nintendo session token missing.');
 return result.session_token;
}
async function readNintendoHistory(sessionToken,fetchImpl){
 const derived=await safeNintendoJson(fetchImpl,accounts+'/connect/1.0.0/api/token',{method:'POST',headers:{...nintendoHeaders,'Content-Type':'application/json'},body:JSON.stringify({client_id:clientId,session_token:sessionToken,grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer-session-token'})},'Nintendo token exchange');
 const tokens=[...new Set([derived.access_token,derived.id_token].filter(value=>typeof value==='string'&&value.length))];
 if(!tokens.length)throw new Error('Nintendo short-lived token missing.');
 const get=token=>safeNintendoJson(fetchImpl,historyUrl,{method:'GET',headers:{...nintendoHeaders,Authorization:'Bearer '+token,'Gentry-Locale':'en-GB'}},'Nintendo play history');
 let history;
 try{history=await get(tokens[0]);}catch(error){
  if(tokens.length!==2||!(error instanceof NintendoHttpError)||![401,403].includes(error.status))throw error;
  history=await get(tokens[1]);
 }
 if(!Array.isArray(history?.playHistories)||!Array.isArray(history?.recentPlayHistories))throw new Error('Nintendo play history schema changed.');
 let subject=null;
 if(typeof derived.id_token==='string'){
  try{const claims=decodeJwtPart(derived.id_token.split('.')[1]);if(typeof claims.sub==='string'&&claims.sub)subject=claims.sub;}catch{}
 }
 return {history,subject};
}
async function deriveEncryptionKey(env){
 if(typeof env?.GITHUB_ACTIONS_TOKEN!=='string'||!env.GITHUB_ACTIONS_TOKEN)throw new Error('Worker GitHub secret is not configured.');
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.GITHUB_ACTIONS_TOKEN),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('xbox-playlog-nintendo-auth-v1'),info:new TextEncoder().encode('nintendo-session-token')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function encryptSessionToken(sessionToken,env){
 const key=await deriveEncryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('xbox-playlog:nintendo-session:v1')},key,new TextEncoder().encode(sessionToken));
 return JSON.stringify({version:1,iv:bytesToBase64Url(iv),ciphertext:bytesToBase64Url(new Uint8Array(ciphertext))});
}
async function decryptSessionToken(envelope,env){
 const parsed=typeof envelope==='string'?JSON.parse(envelope):envelope;
 if(parsed?.version!==1||typeof parsed.iv!=='string'||typeof parsed.ciphertext!=='string')throw new Error('Nintendo authorization record is invalid.');
 const key=await deriveEncryptionKey(env);
 const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64UrlToBytes(parsed.iv),additionalData:new TextEncoder().encode('xbox-playlog:nintendo-session:v1')},key,base64UrlToBytes(parsed.ciphertext));
 return new TextDecoder().decode(plaintext);
}
async function dispatchNintendoSync(env,request=fetch,requestId){
 if(!env?.GITHUB_ACTIONS_TOKEN)throw new Error('Missing GITHUB_ACTIONS_TOKEN Worker Secret');
 const response=await request(nintendoDispatchEndpoint,{method:'POST',headers:{'Authorization':'Bearer '+env.GITHUB_ACTIONS_TOKEN,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'XBOX-Playlog-Nintendo-Authorization','Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{request_id:requestId,sync_mechanism:'mobile-auth',force_artwork:'false'}})});
 if(response.status!==200&&response.status!==204)throw new Error('Nintendo sync dispatch failed (HTTP '+response.status+').');
}
export async function verifyGitHubActionsOidc(token,fetchImpl=fetch,now=Math.floor(Date.now()/1000)){
 const parts=String(token||'').split('.');
 if(parts.length!==3)throw new Error('GitHub Actions identity token is invalid.');
 let header,claims;
 try{header=decodeJwtPart(parts[0]);claims=decodeJwtPart(parts[1]);}catch{throw new Error('GitHub Actions identity token is invalid.');}
 if(header.alg!=='RS256'||typeof header.kid!=='string')throw new Error('GitHub Actions identity token algorithm is not accepted.');
 if(claims.iss!=='https://token.actions.githubusercontent.com'||!(claims.aud===oidcAudience||(Array.isArray(claims.aud)&&claims.aud.includes(oidcAudience)))||
  claims.repository!==repo||claims.ref!=='refs/heads/main'||claims.workflow_ref!==workflowRef||
  !Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60)
  throw new Error('GitHub Actions identity is not authorized for Nintendo sync.');
 let keys=jwksCache;
 if(!keys||Date.now()-jwksCachedAt>10*60_000){
  const response=await fetchImpl('https://token.actions.githubusercontent.com/.well-known/jwks');
  if(!response.ok)throw new Error('GitHub identity verification is temporarily unavailable.');
  const body=await response.json();
  if(!Array.isArray(body.keys))throw new Error('GitHub identity verification response is invalid.');
  keys=body.keys;jwksCache=keys;jwksCachedAt=Date.now();
 }
 let jwk=keys.find(key=>key.kid===header.kid&&key.kty==='RSA');
 // GitHub may rotate signing keys while this Worker still has a cached JWKS.
 // Refresh once when the token's key ID is unknown before rejecting it.
 if(!jwk){
  const response=await fetchImpl('https://token.actions.githubusercontent.com/.well-known/jwks');
  if(!response.ok)throw new Error('GitHub identity verification is temporarily unavailable.');
  const body=await response.json();
  if(!Array.isArray(body.keys))throw new Error('GitHub identity verification response is invalid.');
  keys=body.keys;jwksCache=keys;jwksCachedAt=Date.now();
  jwk=keys.find(key=>key.kid===header.kid&&key.kty==='RSA');
 }
 if(!jwk)throw new Error('GitHub Actions signing key is not recognized.');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,base64UrlToBytes(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 if(!valid)throw new Error('GitHub Actions identity signature is invalid.');
 return claims;
}
async function parseJsonBody(request){
 const text=await request.text();
 if(text.length>12000)throw Object.assign(new Error('Request is too large.'),{status:413});
 try{return JSON.parse(text||'{}');}catch{throw Object.assign(new Error('Request body is invalid.'),{status:400});}
}
async function handleNintendoRequest(request,env,path){
 const kv=requireKv(env),fetchImpl=env.__testFetch||fetch;
 if(path==='/api/nintendo/internal/owner'&&request.method==='POST'){
  const token=(request.headers.get('Authorization')||'').match(/^Bearer\s+(.+)$/i)?.[1]||'';
  try{await verifyGitHubActionsOidc(token,fetchImpl);}catch{throw Object.assign(new Error('GitHub Actions identity is not authorized.'),{status:401});}
  const body=await parseJsonBody(request);
  if(typeof body.digest!=='string'||!/^[0-9a-f]{64}$/.test(body.digest))throw Object.assign(new Error('Invalid owner verifier.'),{status:400});
  if(await kv.get('nintendo:owner-proof-digest')!==body.digest)await kv.put('nintendo:owner-proof-digest',body.digest);
  return jsonResponse(request,{ok:true});
 }
 if(path==='/api/nintendo/auth/start'&&request.method==='POST'){
  await requireNintendoOwner(request,kv);
  const login=await createNintendoLoginRequest(),sessionId=crypto.randomUUID(),ttl=900;
  await Promise.all([
   kv.put('nintendo:pending:'+sessionId,JSON.stringify({version:2,state:login.state,verifier:login.verifier,createdAt:new Date().toISOString()}),{expirationTtl:ttl}),
   kv.put('nintendo:pending-state:'+login.state,sessionId,{expirationTtl:ttl})
  ]);
  return jsonResponse(request,{sessionId,authorizationUrl:login.url,expiresIn:ttl});
 }
 if(path==='/api/nintendo/auth/status'&&request.method==='GET'){
  const metadata=await kv.get('nintendo:metadata');
  const session=await kv.get('nintendo:session');
  let details={};try{details=metadata?JSON.parse(metadata):{};}catch{}
  return jsonResponse(request,{connected:!!session,connectedAt:details.connectedAt||null,games:details.games||0});
 }
 if(path==='/api/nintendo/auth/complete'&&request.method==='POST'){
  await requireNintendoOwner(request,kv);
  const body=await parseJsonBody(request);
  if((body.sessionId!=null&&(typeof body.sessionId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.sessionId)))||typeof body.callbackUrl!=='string'||body.callbackUrl.length>8192)
   throw Object.assign(new Error('授权信息不完整，请重新开始授权。'),{status:400});
  const callback=readNintendoCallback(body.callbackUrl);
  // Match the exact PKCE session even when iOS discarded the original page.
  let sessionId=body.sessionId,pendingText=sessionId?await kv.get('nintendo:pending:'+sessionId):null;
  if(callback.state&&(!pendingText||JSON.parse(pendingText).state!==callback.state)){
   sessionId=await kv.get('nintendo:pending-state:'+callback.state);
   pendingText=sessionId?await kv.get('nintendo:pending:'+sessionId):null;
  }
  if(!pendingText)throw Object.assign(new Error('这次授权已过期或已使用，请重新连接账号并复制新的链接。'),{status:410});
  const pending=JSON.parse(pendingText);
  if(pending.version!==2||Date.now()-Date.parse(pending.createdAt)>=900000)throw Object.assign(new Error('这次授权已过期，请重新连接账号。'),{status:410});
  const code=parseNintendoCallback(body.callbackUrl,pending.state);
  await Promise.all([kv.delete('nintendo:pending:'+sessionId),kv.delete('nintendo:pending-state:'+pending.state)]);
  const sessionToken=await exchangeNintendoSessionToken(code,pending.verifier,fetchImpl);
  const first=await readNintendoHistory(sessionToken,fetchImpl);
  const second=await readNintendoHistory(sessionToken,fetchImpl);
  if(!second.history.playHistories.length)throw Object.assign(new Error('Nintendo 登录成功，但没有读取到游戏记录；原有授权保持不变。'),{status:422});
  const existingMetadata=await kv.get('nintendo:metadata'),existingSubject=existingMetadata?JSON.parse(existingMetadata).subject:null;
  if((first.subject&&second.subject&&first.subject!==second.subject)||(existingSubject&&(!first.subject||!second.subject||first.subject!==existingSubject||second.subject!==existingSubject)))throw Object.assign(new Error('Nintendo 账号与原档案不一致，原有授权保持不变。'),{status:422});
  const encrypted=await encryptSessionToken(sessionToken,env);
  const connectedAt=new Date().toISOString();
  await kv.put('nintendo:session',encrypted);
  await kv.put('nintendo:metadata',JSON.stringify({connectedAt,games:second.history.playHistories.length,subject:first.subject||second.subject||null}));
  let syncTriggered=false;
  try{await dispatchNintendoSync(env,fetchImpl,'mobile-auth-'+crypto.randomUUID());syncTriggered=true;}catch{}
  return jsonResponse(request,{ok:true,connected:true,connectedAt,games:second.history.playHistories.length,syncTriggered});
 }
 if(path==='/api/nintendo/internal/session-token'&&request.method==='GET'){
  const authorization=request.headers.get('Authorization')||'';
  const token=authorization.match(/^Bearer\s+(.+)$/i)?.[1]||'';
  try{await verifyGitHubActionsOidc(token,fetchImpl);}catch{throw Object.assign(new Error('GitHub Actions identity is not authorized.'),{status:401});}
  const envelope=await kv.get('nintendo:session');
  if(!envelope)throw Object.assign(new Error('Nintendo account has not been connected.'),{status:404});
  const sessionToken=await decryptSessionToken(envelope,env);
  return jsonResponse(request,{sessionToken});
 }
 throw Object.assign(new Error('Not found.'),{status:404});
}
export default {
 async fetch(request,env={}){
  if(!request)return new Response('Not found.',{status:404});
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/nintendo/'))return new Response('Not found.',{status:404});
  if(!requestOriginAllowed(request))return new Response('Forbidden.',{status:403});
  if(request.method==='OPTIONS'){const response=jsonResponse(request,{});return new Response(null,{status:204,headers:response.headers});}
  try{return await handleNintendoRequest(request,env,url.pathname);}
  catch(error){
   const status=Number.isInteger(error?.status)?error.status:502;
   const message=error instanceof Error?error.message:'Nintendo authorization failed.';
   return jsonResponse(request,{error:message},status);
  }
 },
 async scheduled(event,env){const outcome=await sendScheduledDispatch(event.cron,env.GITHUB_ACTIONS_TOKEN);console.log('Xbox sync dispatched',JSON.stringify(outcome));}
};
