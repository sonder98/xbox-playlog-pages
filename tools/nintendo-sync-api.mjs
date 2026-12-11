import { createHash, randomBytes } from 'node:crypto';
import {isCredentialRejection,markAuthRejected} from '../scripts/platform-auth-health.ts';
const clientId = '5c38e31cd085304b';
const redirectUri = 'npf' + clientId + '://auth';
const accounts = 'https://accounts.nintendo.com';
const historyUrl = 'https://app-api.znej.nintendo.com/api/v2.0/users/me/play_histories';
const userAgent = 'com.nintendo.znej/3.0.3 (iOS/26.0.1)';
export function createLoginRequest() {
  const state = randomBytes(36).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const url = new URL('/connect/1.0.0/authorize', accounts);
  url.search = new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'session_token_code',scope:'openid user user.mii user.email user.links[].id',session_token_code_challenge:createHash('sha256').update(verifier).digest('base64url'),session_token_code_challenge_method:'S256',state,theme:'login_form'}).toString();
  return {url:url.href,state,verifier};
}
export function parseCallback(input, state) {
  let url;
  try { url = new URL(String(input).trim()); } catch { throw Error('Nintendo 回调地址无效。'); }
  const params = new URLSearchParams(url.hash.slice(1));
  if (url.protocol !== 'npf' + clientId + ':' || url.hostname !== 'auth' || !params.get('session_token_code') || (params.has('state') && params.get('state') !== state)) throw Error('Nintendo 回调或 state 无效，请重新登录。');
  return params.get('session_token_code');
}
class NintendoHttpError extends Error {
  constructor(stage,status){super(stage+' failed (HTTP '+status+').');this.status=status;}
}
async function json(fetchImpl,url,init,stage) {
  // Never include upstream bodies, tokens, or URLs containing credentials in logs.
  let response;
  try { response=await fetchImpl(url,{...init,redirect:'error',signal:AbortSignal.timeout(20000)}); }
  catch { throw Error(stage+' network failure.'); }
  if(!response.ok){if(stage==='Nintendo token exchange'&&await isCredentialRejection(response))markAuthRejected();throw new NintendoHttpError(stage,response.status);}
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength>8*1024*1024) throw Error(stage+' response too large.');
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw Error(stage+' invalid JSON.'); }
}
const headers={'Accept':'application/json','User-Agent':userAgent};
export async function exchangeSessionToken(code,verifier,fetchImpl=fetch) {
  const response=await json(fetchImpl,accounts+'/connect/1.0.0/api/session_token',{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,session_token_code:code,session_token_code_verifier:verifier}).toString()},'Nintendo authorization');
  if(typeof response.session_token!=='string'||!response.session_token)throw Error('Nintendo session token missing.');
  return response.session_token;
}
export async function readNintendoHistory(sessionToken,fetchImpl=fetch) {
  if(typeof sessionToken!=='string'||!sessionToken.trim())throw Error('Nintendo session token missing.');
  const derived=await json(fetchImpl,accounts+'/connect/1.0.0/api/token',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({client_id:clientId,session_token:sessionToken,grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer-session-token'})},'Nintendo token exchange');
  const tokens=[...new Set([derived.access_token,derived.id_token].filter(x=>typeof x==='string'&&x.length))];
  if(!tokens.length)throw Error('Nintendo short-lived token missing.');
  const get=token=>json(fetchImpl,historyUrl,{method:'GET',headers:{...headers,Authorization:'Bearer '+token,'Gentry-Locale':'en-GB'}},'Nintendo play history');
  let history;
  try{history=await get(tokens[0]);}catch(e){
    if(tokens.length!==2||!(e instanceof NintendoHttpError)||![401,403].includes(e.status))throw e;
    history=await get(tokens[1]);
  }
  if(!Array.isArray(history?.playHistories)||!Array.isArray(history?.recentPlayHistories))throw Error('Nintendo play history schema changed.');
  // Subject comparison is only an account-mixup guard, not token verification.
  let subject=null;
  if(typeof derived.id_token==='string'){
    try{const claims=JSON.parse(Buffer.from(derived.id_token.split('.')[1],'base64url').toString('utf8'));if(typeof claims.sub==='string'&&claims.sub)subject=claims.sub;}catch{}
  }
  return {history,subject};
}
