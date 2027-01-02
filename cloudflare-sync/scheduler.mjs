// Cloudflare Worker: half-hourly Xbox dispatch plus mobile Nintendo reauthorization.
// Bind a KV namespace as NINTENDO_AUTH. Keep GITHUB_ACTIONS_TOKEN as a Worker Secret.
// The Nintendo session token is encrypted in KV using a key derived from that secret.
const endpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/sync.yml/dispatches';
const healthEndpoint=endpoint.replace('/sync.yml/','/sync-health.yml/');
export const HEALTH_CRON='37 * * * *';
const nintendoDispatchEndpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/nintendo-sync.yml/dispatches';
const psnDispatchEndpoint='https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/playstation-sync.yml/dispatches';
const clientId='5c38e31cd085304b';
const redirectUri='npf'+clientId+'://auth';
const accounts='https://accounts.nintendo.com';
const repo='sonder98/xbox-playlog-pages';
const workflowRef=repo+'/.github/workflows/nintendo-sync.yml@refs/heads/main';
const psnWorkflowRef=repo+'/.github/workflows/playstation-sync.yml@refs/heads/main';
const oidcAudience='playlog-nintendo-sync';
const allowedOrigins=new Set(['https://sonder98.github.io','https://gametime-sonder98.pages.dev','http://localhost:5173','http://127.0.0.1:4173']);
export const CRON_RULES=Object.freeze(['17 * * * *','47 * * * *','42 15 * * *','2 16 * * *']);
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
 // A nonempty request ID skips all three hourly fan-out jobs in sync.yml.
 if(cron==='47 * * * *')return {ref:'main',inputs:{force_sweep:'false',sync_mechanism:'cloudflare',request_id:'xbox-only-'+crypto.randomUUID()}};
 const forceSweep=cron==='42 15 * * *'||cron==='2 16 * * *';
 return {ref:'main',inputs:{force_sweep:forceSweep?'true':'false',sync_mechanism:forceSweep?'day-boundary':'cloudflare'}};
}
export async function sendScheduledDispatch(cron,token,request=fetch,options={}){
 if(typeof token!=='string'||!token.trim())throw new Error('Missing GITHUB_ACTIONS_TOKEN Worker Secret');
 const health=cron===HEALTH_CRON;
 const payload=health?{ref:'main'}:dispatchRequest(cron),pause=options.pause||sleep,maxAttempts=Math.max(1,Math.min(5,options.maxAttempts??4));
 for(let attempt=1;attempt<=maxAttempts;attempt++){
  let response;
  try{response=await request(health?healthEndpoint:endpoint,{method:'POST',headers:{'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'XBOX-Playlog-Cloudflare-Cron','Content-Type':'application/json'},body:JSON.stringify(payload)});}
  catch{if(attempt<maxAttempts){await pause(retryDelay(undefined,attempt));continue;}throw new Error('GitHub workflow dispatch connection failed after retries.');}
  if(response.status===200||response.status===204)return {cron,forceSweep:payload.inputs?.force_sweep==='true',status:response.status};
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
 if(!env?.NINTENDO_AUTH||typeof env.NINTENDO_AUTH.get!=='function'||typeof env.NINTENDO_AUTH.put!=='function')throw Object.assign(new Error('Platform authorization storage is not configured.'),{status:503});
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
async function requireNintendoOwner(request,kv,providedProof){
 const expected=await kv.get('nintendo:owner-proof-digest');
 if(!expected)throw Object.assign(new Error('授权安全校验尚未初始化，请稍后重试。'),{status:503});
 const proof=(typeof providedProof==='string'&&/^[0-9a-f]{64}$/i.test(providedProof)?providedProof:null)||(request.headers.get('Authorization')||'').match(/^Bearer ([0-9a-f]{64})$/i)?.[1];
 if(!proof)throw Object.assign(new Error('请重新解锁游戏档案后再授权。'),{status:401});
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof)));
 const actual=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 let difference=expected.length^actual.length;
 for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^(expected.charCodeAt(i)||0);
 if(difference)throw Object.assign(new Error('档案安全校验失败，请重新解锁最新档案。'),{status:403});
}
// Version 1 is the existing PAT-derived envelope. Version 2 uses only the
// dedicated Worker secret. Separate HKDF domains prevent cross-platform reuse.
const credentialDomains={
 nintendo:{salt:'xbox-playlog-nintendo-auth-v1',info:'nintendo-session-token',aad:'xbox-playlog:nintendo-session'},
 psn:{salt:'xbox-playlog-psn-auth-v1',info:'psn-refresh-token',aad:'xbox-playlog:psn-refresh-token'}
};
const hasDedicatedKey=env=>typeof env?.PLAYLOG_AUTH_ENCRYPTION_KEY==='string'&&env.PLAYLOG_AUTH_ENCRYPTION_KEY.length>=43;
const credentialVersion=env=>hasDedicatedKey(env)?2:1;
async function credentialKey(env,domain,version){
 const secret=version===2?(hasDedicatedKey(env)?env.PLAYLOG_AUTH_ENCRYPTION_KEY:null):env?.GITHUB_ACTIONS_TOKEN;
 if(typeof secret!=='string'||!secret)throw Error('Worker credential encryption secret is not configured.');
 const enc=new TextEncoder();
 const material=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode(domain.salt),info:enc.encode(domain.info)},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function encryptCredential(value,env,platform){
 const version=credentialVersion(env),domain=credentialDomains[platform],enc=new TextEncoder();
 const key=await credentialKey(env,domain,version),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(domain.aad+':v'+version)},key,enc.encode(value));
 return JSON.stringify({version,iv:bytesToBase64Url(iv),ciphertext:bytesToBase64Url(new Uint8Array(ciphertext))});
}
async function decryptCredential(envelope,env,platform){
 const parsed=typeof envelope==='string'?JSON.parse(envelope):envelope;
 if(![1,2].includes(parsed?.version)||typeof parsed.iv!=='string'||typeof parsed.ciphertext!=='string')throw Error('Worker credential record is invalid.');
 const domain=credentialDomains[platform],key=await credentialKey(env,domain,parsed.version);
 const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64UrlToBytes(parsed.iv),additionalData:new TextEncoder().encode(domain.aad+':v'+parsed.version)},key,base64UrlToBytes(parsed.ciphertext));
 return new TextDecoder().decode(plaintext);
}
const needsCredentialMigration=(envelope,env)=>hasDedicatedKey(env)&&JSON.parse(envelope).version===1;
const encryptSessionToken=(value,env)=>encryptCredential(value,env,'nintendo');
const decryptSessionToken=(value,env)=>decryptCredential(value,env,'nintendo');
async function dispatchNintendoSync(env,request=fetch,requestId){
 if(!env?.GITHUB_ACTIONS_TOKEN)throw new Error('Missing GITHUB_ACTIONS_TOKEN Worker Secret');
 const response=await request(nintendoDispatchEndpoint,{method:'POST',headers:{'Authorization':'Bearer '+env.GITHUB_ACTIONS_TOKEN,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'XBOX-Playlog-Nintendo-Authorization','Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{request_id:requestId,sync_mechanism:'mobile-auth',force_artwork:'false'}})});
 if(response.status!==200&&response.status!==204)throw new Error('Nintendo sync dispatch failed (HTTP '+response.status+').');
}
export async function verifyGitHubActionsOidc(token,fetchImpl=fetch,now=Math.floor(Date.now()/1000),policy={}){
 const audience=policy.audience||oidcAudience,expectedWorkflowRef=policy.workflowRef||workflowRef;
 const parts=String(token||'').split('.');
 if(parts.length!==3)throw new Error('GitHub Actions identity token is invalid.');
 let header,claims;
 try{header=decodeJwtPart(parts[0]);claims=decodeJwtPart(parts[1]);}catch{throw new Error('GitHub Actions identity token is invalid.');}
 if(header.alg!=='RS256'||typeof header.kid!=='string')throw new Error('GitHub Actions identity token algorithm is not accepted.');
 if(claims.iss!=='https://token.actions.githubusercontent.com'||!(claims.aud===audience||(Array.isArray(claims.aud)&&claims.aud.includes(audience)))||
  claims.repository!==repo||claims.ref!=='refs/heads/main'||claims.workflow_ref!==expectedWorkflowRef||
  !Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60)
  throw new Error('GitHub Actions identity is not authorized for this protected sync workflow.');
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

const psnAuthBase='https://ca.account.sony.com/api/authz/v3/oauth';
const psnClientId='09515159-7237-4370-9b40-3806e67c0891';
const psnBasic='Basic MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=';
const psnRedirect='com.scee.psxandroid.scecompcall://redirect';
const psnGamesBase='https://m.np.playstation.com/api/gamelist/v2/users';
const psnTrophyBase='https://m.np.playstation.com/api/trophy';
async function requireArchiveOwner(request,kv,providedProof){
 const expected=await kv.get('nintendo:owner-proof-digest');
 if(!expected)throw Object.assign(new Error('档案安全校验尚未初始化，请先打开并解锁 Playlog。'),{status:503});
 const proof=(typeof providedProof==='string'&&/^[0-9a-f]{64}$/i.test(providedProof)?providedProof:null)||(request.headers.get('Authorization')||'').match(/^Bearer ([0-9a-f]{64})$/i)?.[1];
 if(!proof)throw Object.assign(new Error('请先解锁游戏档案，再连接 PlayStation。'),{status:401});
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof)));
 const actual=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 let difference=expected.length^actual.length;
 for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^(expected.charCodeAt(i)||0);
 if(difference)throw Object.assign(new Error('档案安全校验失败，请重新解锁最新档案。'),{status:403});
}
async function psnFetch(fetchImpl,url,init,stage){
 let response;
 try{response=await fetchImpl(url,{...init,signal:AbortSignal.timeout(20000)});}
 catch{throw Object.assign(new Error('PlayStation '+stage+' 网络连接失败，请检查网络或 VPN。'),{status:502});}
 if(!response.ok)throw Object.assign(new Error('PlayStation '+stage+' 请求失败（HTTP '+response.status+'）。'),{status:502});
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength>12*1024*1024)throw Object.assign(new Error('PlayStation '+stage+' 返回数据超出安全限制。'),{status:502});
 try{return JSON.parse(new TextDecoder().decode(bytes));}
 catch{throw Object.assign(new Error('PlayStation '+stage+' 返回了无法识别的数据。'),{status:502});}
}
async function exchangePsnNpsso(npsso,fetchImpl){
 const url=new URL(psnAuthBase+'/authorize');
 url.search=new URLSearchParams({access_type:'offline',client_id:psnClientId,redirect_uri:psnRedirect,response_type:'code',scope:'psn:mobile.v2.core psn:clientapp'}).toString();
 let response;
 try{response=await fetchImpl(url.href,{headers:{Cookie:'npsso='+npsso},redirect:'manual',signal:AbortSignal.timeout(20000)});}
 catch{throw Object.assign(new Error('无法连接 Sony 授权服务，请检查网络或 VPN。'),{status:502});}
 const location=response.headers.get('location')||'';
 let code='';
 try{code=new URL(location).searchParams.get('code')||'';}catch{code=location.match(/[?&]code=([^&]+)/)?.[1]||'';try{code=decodeURIComponent(code);}catch{}}
 if(!code)throw Object.assign(new Error(response.status===401||response.status===403?'NPSSO 无效或已过期，请重新获取。':'Sony 未返回授权码，请重新登录后获取 NPSSO。'),{status:401});
 const token=await psnFetch(fetchImpl,psnAuthBase+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:psnBasic},body:new URLSearchParams({code,redirect_uri:psnRedirect,grant_type:'authorization_code',token_format:'jwt'}).toString()},'令牌交换');
 if(typeof token.access_token!=='string'||typeof token.refresh_token!=='string'||typeof token.id_token!=='string')throw Object.assign(new Error('Sony 授权响应缺少必要凭证。'),{status:502});
 return token;
}
async function refreshPsnTokens(refreshToken,fetchImpl){
 const token=await psnFetch(fetchImpl,psnAuthBase+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:psnBasic},body:new URLSearchParams({refresh_token:refreshToken,grant_type:'refresh_token',token_format:'jwt',scope:'psn:mobile.v2.core psn:clientapp'}).toString()},'令牌续期');
 if(typeof token.access_token!=='string')throw Object.assign(new Error('Sony 令牌续期失败，请重新连接账号。'),{status:401});
 return token;
}
function psnSubject(idToken){
 try{const payload=JSON.parse(new TextDecoder().decode(base64UrlToBytes(idToken.split('.')[1])));return typeof payload.sub==='string'&&payload.sub?payload.sub:null;}catch{return null;}
}
async function psnSubjectDigest(subject){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(subject)));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
function parsePsnDuration(value){
 if(typeof value!=='string')return 0;
 const match=value.match(/^P(?:(\d+(?:\.\d+)?)D)?T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/);
 if(!match)return 0;
 return Math.max(0,Math.round((Number(match[1]||0)*86400+Number(match[2]||0)*3600+Number(match[3]||0)*60+Number(match[4]||0))));
}
async function psnApiJson(fetchImpl,url,accessToken,stage){
 return psnFetch(fetchImpl,url,{headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'}},stage);
}
async function readPsnReport(accessToken,fetchImpl,now=new Date().toISOString()){
 const games=[],limit=200;let totalGames=0;
 for(let offset=0,page=0;page<8;page++,offset+=limit){
  const url=new URL(psnGamesBase+'/me/titles');url.search=new URLSearchParams({limit:String(limit),offset:String(offset),categories:'ps4_game,ps5_native_game'}).toString();
  const data=await psnApiJson(fetchImpl,url.href,accessToken,'游戏列表');
  if(!Array.isArray(data.titles))throw Object.assign(new Error('PSN 游戏列表结构发生变化，暂不保存授权。'),{status:502});
  totalGames=Number.isSafeInteger(data.totalItemCount)?data.totalItemCount:games.length+data.titles.length;
  for(const item of data.titles){
   if(!item||typeof item.titleId!=='string'||typeof item.name!=='string'||!['ps4_game','ps5_native_game'].includes(item.category))continue;
   const seconds=parsePsnDuration(item.playDuration);
   games.push({titleId:item.titleId,name:item.localizedName||item.name,category:item.category,seconds,firstPlayedDateTime:typeof item.firstPlayedDateTime==='string'?item.firstPlayedDateTime:null,lastPlayedDateTime:typeof item.lastPlayedDateTime==='string'?item.lastPlayedDateTime:null,imageUrl:typeof item.localizedImageUrl==='string'?item.localizedImageUrl:typeof item.imageUrl==='string'?item.imageUrl:null,playCount:Number.isFinite(item.playCount)?item.playCount:0});
  }
  if(games.length>=totalGames||data.titles.length===0||data.titles.length<limit)break;
 }
 if(!games.length)throw Object.assign(new Error('PSN 未返回 PS4 / PS5 游戏记录，授权未保存。请检查游戏历史隐私设置。'),{status:422});
 const trophyTitlesRaw=[];let totalTrophyTitles=0;
 for(let offset=0,page=0;page<5;page++,offset+=800){
  const trophyUrl=new URL(psnTrophyBase+'/v1/users/me/trophyTitles');trophyUrl.search=new URLSearchParams({limit:'800',offset:String(offset)}).toString();
  const trophyData=await psnApiJson(fetchImpl,trophyUrl.href,accessToken,'奖杯目录');
  if(!Array.isArray(trophyData.trophyTitles))throw Object.assign(new Error('PSN 奖杯目录结构发生变化，暂不保存授权。'),{status:502});
  totalTrophyTitles=Number(trophyData.totalItemCount)||trophyTitlesRaw.length+trophyData.trophyTitles.length;
  trophyTitlesRaw.push(...trophyData.trophyTitles);
  if(trophyTitlesRaw.length>=totalTrophyTitles||trophyData.trophyTitles.length===0||trophyData.trophyTitles.length<800)break;
 }
 const trophyTitles=trophyTitlesRaw.filter(t=>/PS4|PS5/i.test(String(t?.trophyTitlePlatform||'')));
 const sample=trophyTitles.find(t=>t?.hasTrophyGroups&&t?.npCommunicationId)||trophyTitles.find(t=>t?.npCommunicationId);
 let sampleReport=null;
 if(sample){
  const service=sample.npServiceName==='trophy2'?'trophy2':'trophy';
  const groupsUrl=new URL(psnTrophyBase+'/v1/npCommunicationIds/'+encodeURIComponent(sample.npCommunicationId)+'/trophyGroups');
  groupsUrl.search=new URLSearchParams({npServiceName:service}).toString();
  const groups=await psnApiJson(fetchImpl,groupsUrl.href,accessToken,'奖杯分组');
  const earnedUrl=new URL(psnTrophyBase+'/v1/users/me/npCommunicationIds/'+encodeURIComponent(sample.npCommunicationId)+'/trophyGroups/all/trophies');
  earnedUrl.search=new URLSearchParams({npServiceName:service,limit:'1000',offset:'0'}).toString();
  const earned=await psnApiJson(fetchImpl,earnedUrl.href,accessToken,'奖杯解锁记录');
  const earnedTrophies=Array.isArray(earned.trophies)?earned.trophies:[];
  sampleReport={name:sample.trophyTitleName||'未知游戏',platform:sample.trophyTitlePlatform||'',service,groupCount:Array.isArray(groups.trophyGroups)?groups.trophyGroups.length:0,groupNames:Array.isArray(groups.trophyGroups)?groups.trophyGroups.slice(0,12).map(g=>g.trophyGroupName||g.trophyGroupId):[],earnedCount:earnedTrophies.filter(t=>t?.earned===true).length,earnedWithDateCount:earnedTrophies.filter(t=>t?.earned===true&&typeof t.earnedDateTime==='string'&&t.earnedDateTime).length,totalTrophies:Number(earned.totalItemCount)||earnedTrophies.length};
 }
 const totalSeconds=games.reduce((sum,g)=>sum+g.seconds,0);
 const ps4Count=games.filter(g=>g.category==='ps4_game').length,ps5Count=games.filter(g=>g.category==='ps5_native_game').length;
 const firstDates=games.map(g=>g.firstPlayedDateTime).filter(Boolean).sort(),lastDates=games.map(g=>g.lastPlayedDateTime).filter(Boolean).sort();
 const topGames=[...games].sort((a,b)=>b.seconds-a.seconds).slice(0,12).map(g=>({titleId:g.titleId,name:g.name,category:g.category,hours:Math.round(g.seconds/360)/10,firstPlayedDateTime:g.firstPlayedDateTime,lastPlayedDateTime:g.lastPlayedDateTime,imageUrl:g.imageUrl}));
 const earnedTotals=trophyTitles.reduce((sum,t)=>sum+['bronze','silver','gold','platinum'].reduce((n,k)=>n+(Number(t?.earnedTrophies?.[k])||0),0),0);
 const definedTotals=trophyTitles.reduce((sum,t)=>sum+['bronze','silver','gold','platinum'].reduce((n,k)=>n+(Number(t?.definedTrophies?.[k])||0),0),0);
 return {fetchedAt:now,gameCount:games.length,totalGameCount:totalGames,ps4Count,ps5Count,totalHours:Math.round(totalSeconds/360)/10,earliestFirstPlayed:firstDates[0]||null,latestLastPlayed:lastDates.at(-1)||null,trophyTitleCount:trophyTitles.length,totalTrophyTitles:trophyTitles.length,earnedTrophies:earnedTotals,definedTrophies:definedTotals,sampleTrophy:sampleReport,topGames};
}
const encryptPsnRefreshToken=(value,env)=>encryptCredential(value,env,'psn');
const decryptPsnRefreshToken=(value,env)=>decryptCredential(value,env,'psn');
async function dispatchPlaystationSync(env,request=fetch,requestId,forceArtwork=false){
 if(!env?.GITHUB_ACTIONS_TOKEN)throw new Error('Missing GITHUB_ACTIONS_TOKEN Worker Secret');
 const response=await request(psnDispatchEndpoint,{method:'POST',headers:{'Authorization':'Bearer '+env.GITHUB_ACTIONS_TOKEN,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'XBOX-Playlog-PlayStation-Authorization','Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{request_id:requestId,force_artwork:forceArtwork?'true':'false'}})});
 if(response.status!==200&&response.status!==204)throw new Error('PlayStation sync dispatch failed (HTTP '+response.status+').');
}
async function handleSteamRequest(request,env,path){
 if(path!=='/api/steam/sync/dispatch'||request.method!=='POST')throw Object.assign(new Error('Not found.'),{status:404});
 const body=await parseJsonBody(request);await requireArchiveOwner(request,requireKv(env),body.ownerProof);
 if(typeof body.requestId!=='string'||!/^([a-f0-9-]{36})$/i.test(body.requestId))throw Object.assign(new Error('同步请求 ID 无效。'),{status:400});
 if(!env.GITHUB_ACTIONS_TOKEN)throw new Error('Steam 同步服务未配置。');
 const requestImpl=env.__testFetch||fetch;
 const response=await requestImpl('https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/steam-sync.yml/dispatches',{method:'POST',headers:{Authorization:'Bearer '+env.GITHUB_ACTIONS_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'GameTime-Steam-Sync','Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{request_id:body.requestId,sync_mechanism:'manual',refresh_artwork:body.refreshArtwork===true}})});
 if(response.status!==200&&response.status!==204)throw new Error('Steam 同步提交失败（HTTP '+response.status+'）。');
 return jsonResponse(request,{ok:true,requestId:body.requestId});
}
async function handlePsnRequest(request,env,path){
 const kv=requireKv(env),fetchImpl=env.__testFetch||fetch;
 if(path==='/api/psn/internal/access-token'&&request.method==='GET'){
  const token=(request.headers.get('Authorization')||'').match(/^Bearer\s+(.+)$/i)?.[1]||'';
  try{await verifyGitHubActionsOidc(token,fetchImpl,Math.floor(Date.now()/1000),{audience:'playlog-psn-sync',workflowRef:psnWorkflowRef});}
  catch{throw Object.assign(new Error('GitHub Actions identity is not authorized for PlayStation sync.'),{status:401});}
  const envelope=await kv.get('psn:refresh-token');
  if(!envelope)throw Object.assign(new Error('PlayStation account has not been connected.'),{status:404});
  const metadataText=await kv.get('psn:metadata');let metadata={};try{metadata=metadataText?JSON.parse(metadataText):{};}catch{}
  if(typeof metadata.subjectHash!=='string'||!/^[a-f0-9]{64}$/i.test(metadata.subjectHash))throw Object.assign(new Error('PlayStation account identity metadata is missing.'),{status:409});
  const refreshToken=await decryptPsnRefreshToken(envelope,env);
  const tokens=await refreshPsnTokens(refreshToken,fetchImpl);
  const subject=psnSubject(tokens.id_token);
  if(!subject||await psnSubjectDigest(subject)!==metadata.subjectHash)throw Object.assign(new Error('PlayStation account identity changed; refusing to issue a sync token.'),{status:409});
  const nextRefreshToken=typeof tokens.refresh_token==='string'&&tokens.refresh_token?tokens.refresh_token:refreshToken;
  if(nextRefreshToken!==refreshToken||needsCredentialMigration(envelope,env))await kv.put('psn:refresh-token',await encryptPsnRefreshToken(nextRefreshToken,env));
  const refreshTokenExpiresAt=Number.isFinite(tokens.refresh_token_expires_in)?new Date(Date.now()+tokens.refresh_token_expires_in*1000).toISOString():metadata.refreshTokenExpiresAt||null;
  await kv.put('psn:metadata',JSON.stringify({...metadata,refreshTokenExpiresAt,lastTokenIssuedAt:new Date().toISOString()}));
  return jsonResponse(request,{accessToken:tokens.access_token,accountHash:metadata.subjectHash,refreshTokenExpiresAt});
 }
 if(path==='/api/psn/sync/dispatch'&&request.method==='POST'){
  const body=await parseJsonBody(request);await requireArchiveOwner(request,kv,body.ownerProof);
  if(!await kv.get('psn:refresh-token'))throw Object.assign(new Error('PlayStation 尚未连接。'),{status:404});
  const requestId=typeof body.requestId==='string'&&/^[0-9a-f-]{36}$/i.test(body.requestId)?body.requestId:crypto.randomUUID();
  await dispatchPlaystationSync(env,fetchImpl,requestId,body.forceArtwork===true);
  return jsonResponse(request,{ok:true,requestId});
 }
 if(path==='/api/psn/auth/status'&&request.method==='POST'){
  const body=await parseJsonBody(request);await requireArchiveOwner(request,kv,body.ownerProof);
  const [credential,metadata]=await Promise.all([kv.get('psn:refresh-token'),kv.get('psn:metadata')]);
  let details={};try{details=metadata?JSON.parse(metadata):{};}catch{}
  return jsonResponse(request,{connected:!!credential,connectedAt:details.connectedAt||null,lastVerifiedAt:details.lastVerifiedAt||null,games:details.games||0,trophyTitles:details.trophyTitles||0,refreshTokenExpiresAt:details.refreshTokenExpiresAt||null});
 }
 if(path==='/api/psn/auth/verify'&&request.method==='POST'){
  const body=await parseJsonBody(request);await requireArchiveOwner(request,kv,body.ownerProof);
  const npsso=typeof body.npsso==='string'?body.npsso.trim():'';
  if(!/^[A-Za-z0-9_-]{64}$/.test(npsso))throw Object.assign(new Error('NPSSO 格式不正确，请重新复制 64 位授权值。'),{status:400});
  const tokens=await exchangePsnNpsso(npsso,fetchImpl);
  const subject=psnSubject(tokens.id_token);
  if(!subject)throw Object.assign(new Error('Sony 账号身份校验失败，授权未保存。'),{status:502});
  const report=await readPsnReport(tokens.access_token,fetchImpl);
  const previousText=await kv.get('psn:metadata');let previous={};try{previous=previousText?JSON.parse(previousText):{};}catch{}
  const subjectHash=await psnSubjectDigest(subject);
  if(previous.subjectHash&&previous.subjectHash!==subjectHash)throw Object.assign(new Error('当前 PSN 账号与已连接账号不同。为避免覆盖旧凭证，本次未保存。'),{status:409});
  const connectedAt=previous.connectedAt||new Date().toISOString();
  const refreshTokenExpiresAt=Number.isFinite(tokens.refresh_token_expires_in)?new Date(Date.now()+tokens.refresh_token_expires_in*1000).toISOString():null;
  await kv.put('psn:refresh-token',await encryptPsnRefreshToken(tokens.refresh_token,env));
  await kv.put('psn:metadata',JSON.stringify({subjectHash,connectedAt,lastVerifiedAt:report.fetchedAt,games:report.gameCount,trophyTitles:report.trophyTitleCount,refreshTokenExpiresAt}));
  return jsonResponse(request,{ok:true,report});
 }
 if(path==='/api/psn/auth/probe'&&request.method==='POST'){
  const body=await parseJsonBody(request);await requireArchiveOwner(request,kv,body.ownerProof);
  const envelope=await kv.get('psn:refresh-token');if(!envelope)throw Object.assign(new Error('PlayStation 尚未连接。'),{status:404});
  const refreshToken=await decryptPsnRefreshToken(envelope,env);
  const tokens=await refreshPsnTokens(refreshToken,fetchImpl);
  const report=await readPsnReport(tokens.access_token,fetchImpl);
  const metadataText=await kv.get('psn:metadata');let metadata={};try{metadata=metadataText?JSON.parse(metadataText):{};}catch{}
  const nextRefreshToken=typeof tokens.refresh_token==='string'&&tokens.refresh_token?tokens.refresh_token:refreshToken;
  if(nextRefreshToken!==refreshToken||needsCredentialMigration(envelope,env))await kv.put('psn:refresh-token',await encryptPsnRefreshToken(nextRefreshToken,env));
  const refreshTokenExpiresAt=Number.isFinite(tokens.refresh_token_expires_in)?new Date(Date.now()+tokens.refresh_token_expires_in*1000).toISOString():metadata.refreshTokenExpiresAt;
  await kv.put('psn:metadata',JSON.stringify({...metadata,lastVerifiedAt:report.fetchedAt,games:report.gameCount,trophyTitles:report.trophyTitleCount,refreshTokenExpiresAt}));
  return jsonResponse(request,{ok:true,report});
 }
 throw Object.assign(new Error('Not found.'),{status:404});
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
  const body=await parseJsonBody(request);
  await requireNintendoOwner(request,kv,body.ownerProof);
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
  const body=await parseJsonBody(request);
  await requireNintendoOwner(request,kv,body.ownerProof);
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
  const jobKey='nintendo:auth-job:'+sessionId;
  // Only an opaque job ID enters Actions inputs. The one-time code and verifier
  // are encrypted in KV and retrieved exclusively by the authorized workflow.
  if(await kv.get(jobKey))return jsonResponse(request,{pending:true,jobId:sessionId},202);
  const encrypted=await encryptSessionToken(JSON.stringify({code,verifier:pending.verifier}),env);
  await kv.put(jobKey,encrypted,{expirationTtl:900});
  try{await dispatchNintendoSync(env,fetchImpl,'mobile-auth-'+sessionId);}
  catch{await kv.delete(jobKey);throw Object.assign(new Error('授权任务提交失败，请使用原链接重试。'),{status:503});}
  await Promise.all([kv.delete('nintendo:pending:'+sessionId),kv.delete('nintendo:pending-state:'+pending.state)]);
  return jsonResponse(request,{pending:true,jobId:sessionId},202);
 }
 if(path==='/api/nintendo/auth/result'&&request.method==='POST'){
  const body=await parseJsonBody(request);
  await requireNintendoOwner(request,kv,body.ownerProof);
  const {jobId}=body;
  if(typeof jobId!=='string'||!/^[0-9a-f-]{36}$/i.test(jobId))throw Object.assign(new Error('Invalid authorization job.'),{status:400});
  const result=await kv.get('nintendo:auth-result:'+jobId);
  return jsonResponse(request,result?JSON.parse(result):{state:'pending'});
 }
 if(path==='/api/nintendo/internal/auth-job'&&request.method==='POST'){
  const token=(request.headers.get('Authorization')||'').match(/^Bearer\s+(.+)$/i)?.[1]||'';
  try{await verifyGitHubActionsOidc(token,fetchImpl);}catch{throw Object.assign(new Error('GitHub Actions identity is not authorized.'),{status:401});}
  const body=await parseJsonBody(request),jobId=body.jobId;
  if(typeof jobId!=='string'||!/^[0-9a-f-]{36}$/i.test(jobId))throw Object.assign(new Error('Invalid authorization job.'),{status:400});
  const key='nintendo:auth-job:'+jobId,resultKey='nintendo:auth-result:'+jobId;
  const previous=await kv.get(resultKey);
  if(previous)return jsonResponse(request,{state:JSON.parse(previous).state,finished:true});
  const envelope=await kv.get(key);
  if(!envelope)throw Object.assign(new Error('Authorization job unavailable.'),{status:404});
  if(body.action==='claim')return jsonResponse(request,JSON.parse(await decryptSessionToken(envelope,env)));
  if(body.action==='fail'){
   await kv.put(resultKey,JSON.stringify({state:'failed'}),{expirationTtl:3600});
   await kv.delete(key);
   return jsonResponse(request,{ok:true});
  }
  if(body.action==='finish'){
   if(typeof body.sessionToken!=='string'||!body.sessionToken||body.sessionToken.length>8192||typeof body.subject!=='string'||!body.subject||body.subject.length>300||!Number.isSafeInteger(body.games)||body.games<=0)throw Object.assign(new Error('Invalid verified authorization.'),{status:400});
   const metadata=await kv.get('nintendo:metadata'),existingSubject=metadata?JSON.parse(metadata).subject:null;
   if(existingSubject&&existingSubject!==body.subject)throw Object.assign(new Error('Nintendo account mismatch.'),{status:422});
   const connectedAt=new Date().toISOString();
   await kv.put('nintendo:session',await encryptSessionToken(body.sessionToken,env));
   await kv.put('nintendo:metadata',JSON.stringify({connectedAt,games:body.games,subject:body.subject}));
   await kv.put(resultKey,JSON.stringify({state:'success',connectedAt}),{expirationTtl:3600});
   await kv.delete(key);
   return jsonResponse(request,{ok:true});
  }
  throw Object.assign(new Error('Invalid authorization action.'),{status:400});
 }
 if(path==='/api/nintendo/internal/session-token'&&request.method==='GET'){
  const authorization=request.headers.get('Authorization')||'';
  const token=authorization.match(/^Bearer\s+(.+)$/i)?.[1]||'';
  try{await verifyGitHubActionsOidc(token,fetchImpl);}catch{throw Object.assign(new Error('GitHub Actions identity is not authorized.'),{status:401});}
  const envelope=await kv.get('nintendo:session');
  if(!envelope)throw Object.assign(new Error('Nintendo account has not been connected.'),{status:404});
  const sessionToken=await decryptSessionToken(envelope,env);
  // Both session read and authorization finish are restricted to the same
  // serialized Nintendo workflow. Do not replace a newly changed record.
  if(needsCredentialMigration(envelope,env)&&await kv.get('nintendo:session')===envelope){
   try{await kv.put('nintendo:session',await encryptSessionToken(sessionToken,env));}
   catch{console.warn('Nintendo credential migration deferred.');}
  }
  return jsonResponse(request,{sessionToken});
 }
 throw Object.assign(new Error('Not found.'),{status:404});
}
export default {
 async fetch(request,env={}){
  if(!request)return new Response('Not found.',{status:404});
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/nintendo/')&&!url.pathname.startsWith('/api/psn/')&&!url.pathname.startsWith('/api/steam/'))return new Response('Not found.',{status:404});
  if(!requestOriginAllowed(request))return new Response('Forbidden.',{status:403});
  if(request.method==='OPTIONS'){const response=jsonResponse(request,{});return new Response(null,{status:204,headers:response.headers});}
  try{return url.pathname.startsWith('/api/steam/')?await handleSteamRequest(request,env,url.pathname):url.pathname.startsWith('/api/psn/')?await handlePsnRequest(request,env,url.pathname):await handleNintendoRequest(request,env,url.pathname);}
  catch(error){
   const status=Number.isInteger(error?.status)?error.status:502;
   const message=error instanceof Error?error.message:'Nintendo authorization failed.';
   return jsonResponse(request,{error:message},status);
  }
 },
 async scheduled(event,env){const outcome=await sendScheduledDispatch(event.cron,env.GITHUB_ACTIONS_TOKEN);console.log(event.cron===HEALTH_CRON?'Independent health check dispatched':'Xbox sync dispatched',JSON.stringify(outcome));}
};
