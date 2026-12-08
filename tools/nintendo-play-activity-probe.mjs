#!/usr/bin/env node
/**
 * One-shot, read-only Nintendo Play Activity probe.
 *
 * No dependencies, no file writes, no token persistence, no GitHub calls.
 * Nintendo's Play Activity endpoint is undocumented and not an approved
 * third-party developer API. Use only after considering Nintendo's terms.
 */
import {createHash,randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {pathToFileURL} from 'node:url';

const CLIENT_ID='5c38e31cd085304b';
const REDIRECT_URI=`npf${CLIENT_ID}://auth`;
const ACCOUNTS='https://accounts.nintendo.com';
const APP_API='https://app-api.znej.nintendo.com';
const USER_AGENT='com.nintendo.znej/3.0.3 (iOS/26.0.1)';
const LOCALE=process.env.NINTENDO_LOCALE||'en-GB';
const TIMEOUT_MS=15_000;
const MAX_RESPONSE_BYTES=8*1024*1024;

const base64url=bytes=>Buffer.from(bytes).toString('base64url');

export function createLoginRequest(){
  const state=base64url(randomBytes(36));
  const verifier=base64url(randomBytes(32));
  const challenge=base64url(createHash('sha256').update(verifier).digest());
  const url=new URL('/connect/1.0.0/authorize',ACCOUNTS);
  url.search=new URLSearchParams({
    client_id:CLIENT_ID,
    redirect_uri:REDIRECT_URI,
    response_type:'session_token_code',
    scope:'openid user user.mii user.email user.links[].id',
    session_token_code_challenge:challenge,
    session_token_code_challenge_method:'S256',
    state,
    theme:'login_form'
  }).toString();
  return {url:url.toString(),state,verifier};
}

export function parseCallback(callbackText,expectedState){
  const text=String(callbackText||'').trim().replace(/^["']|["']$/g,'');
  let callback;
  try{callback=new URL(text);}catch{throw new Error('回调链接格式无效，请复制“Select this person”按钮的链接地址。');}
  if(callback.protocol!==`npf${CLIENT_ID}:`||callback.hostname!=='auth'){
    throw new Error('回调链接不是本次 Nintendo 登录生成的 npf...://auth 链接。');
  }
  const fragment=new URLSearchParams(callback.hash.replace(/^#/,''));
  const code=fragment.get('session_token_code');
  if(!code)throw new Error('回调链接中没有 session_token_code；请复制按钮的链接地址，而不是登录页面网址。');
  const returnedState=fragment.get('state');
  if(returnedState&&returnedState!==expectedState)throw new Error('OAuth state 不匹配，已停止交换凭据。请重新开始登录。');
  return {code,stateReturned:!!returnedState};
}

async function requestJson(url,init,label){
  let response;
  try{
    response=await fetch(url,{...init,signal:AbortSignal.timeout(TIMEOUT_MS)});
  }catch(error){
    throw new Error(`${label} 网络请求失败（${error?.name||'fetch error'}）。请稍后重试。`);
  }
  const text=await response.text();
  if(Buffer.byteLength(text)>MAX_RESPONSE_BYTES)throw new Error(`${label} 响应超过 8 MiB 安全上限。`);
  let body;
  try{body=JSON.parse(text);}catch{
    throw new Error(`${label} 返回了非 JSON 响应（HTTP ${response.status}）。`);
  }
  if(!response.ok){
    const detail=[body?.error,body?.error_description,body?.title,body?.code].filter(v=>typeof v==='string'&&v.length<160).join(': ');
    throw new Error(`${label} 请求失败（HTTP ${response.status}${detail?`: ${detail}`:''}）。`);
  }
  return body;
}

async function exchangeSessionToken(code,verifier){
  const form=new URLSearchParams({
    client_id:CLIENT_ID,
    session_token_code:code,
    session_token_code_verifier:verifier
  });
  const result=await requestJson(`${ACCOUNTS}/connect/1.0.0/api/session_token`,{
    method:'POST',
    headers:{'Accept':'application/json','Content-Type':'application/x-www-form-urlencoded','User-Agent':USER_AGENT},
    body:form.toString()
  },'Nintendo 登录凭据交换');
  if(typeof result.session_token!=='string'||!result.session_token)throw new Error('Nintendo 没有返回 session_token。');
  return result.session_token;
}

async function deriveAccessToken(sessionToken){
  const result=await requestJson(`${ACCOUNTS}/connect/1.0.0/api/token`,{
    method:'POST',
    headers:{'Accept':'application/json','Content-Type':'application/json','User-Agent':USER_AGENT},
    body:JSON.stringify({
      client_id:CLIENT_ID,
      session_token:sessionToken,
      grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer-session-token'
    })
  },'Nintendo Access Token');
  if(!result.access_token&&!result.id_token)throw new Error('Nintendo 没有返回可用的短期访问令牌。');
  return result;
}

async function getPlayHistory(token,field){
  return requestJson(`${APP_API}/api/v2.0/users/me/play_histories`,{
    method:'GET',
    headers:{
      'Accept':'application/json',
      'Authorization':`Bearer ${token}`,
      'Gentry-Locale':LOCALE,
      'User-Agent':USER_AGENT
    }
  },`Nintendo Play Activity（${field}）`);
}

const validDate=value=>{
  if(typeof value!=='string'||!value)return null;
  const time=Date.parse(value);
  return Number.isFinite(time)?new Date(time).toISOString():null;
};

export function summarizeHistory(history){
  const titles=Array.isArray(history?.playHistories)?history.playHistories:[];
  const recent=Array.isArray(history?.recentPlayHistories)?history.recentPlayHistories:[];
  const ids=titles.map(t=>t?.titleId).filter(v=>typeof v==='string'&&v);
  const platforms={};
  for(const title of titles){
    const name=String(title?.platform||title?.deviceType||'unknown');
    platforms[name]=(platforms[name]||0)+1;
  }
  const sum=(items,key)=>items.reduce((n,item)=>n+(Number.isFinite(Number(item?.[key]))?Number(item[key]):0),0);
  const first=titles.map(t=>validDate(t?.firstPlayedAt)).filter(Boolean).sort();
  const last=titles.map(t=>validDate(t?.lastPlayedAt)).filter(Boolean).sort();
  const days=recent.map(d=>String(d?.playedDate||'')).filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)).sort();
  const dailyEntries=recent.reduce((n,d)=>n+(Array.isArray(d?.dailyPlayHistories)?d.dailyPlayHistories.length:0),0);
  const dailyIds=recent.flatMap(d=>Array.isArray(d?.dailyPlayHistories)?d.dailyPlayHistories.map(t=>t?.titleId):[]).filter(v=>typeof v==='string'&&v);
  const hasNumber=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
  const missing={
    titleId:titles.filter(t=>!t?.titleId).length,
    titleName:titles.filter(t=>!t?.titleName).length,
    firstPlayedAt:titles.filter(t=>!validDate(t?.firstPlayedAt)).length,
    lastPlayedAt:titles.filter(t=>!validDate(t?.lastPlayedAt)).length,
    totalPlayedMinutes:titles.filter(t=>!hasNumber(t?.totalPlayedMinutes)).length,
    imageUrl:titles.filter(t=>!t?.imageUrl).length
  };
  const sorted=[...titles].sort((a,b)=>(Date.parse(b?.lastPlayedAt||'')||0)-(Date.parse(a?.lastPlayedAt||'')||0));
  return {
    fetchedAt:new Date().toISOString(),
    apiLastUpdatedAt:history?.lastUpdatedAt||null,
    locale:LOCALE,
    titleEntries:titles.length,
    uniqueTitleIds:new Set(ids).size,
    platforms,
    totalPlayedMinutes:sum(titles,'totalPlayedMinutes'),
    totalPlayedHours:Number((sum(titles,'totalPlayedMinutes')/60).toFixed(1)),
    firstPlayedRange:first.length?{earliest:first[0],latest:first.at(-1)}:null,
    lastPlayedRange:last.length?{earliest:last[0],latest:last.at(-1)}:null,
    recentDaily:{
      dayCount:days.length,
      earliestDate:days[0]||null,
      latestDate:days.at(-1)||null,
      titleDayEntries:dailyEntries,
      uniqueTitleIds:new Set(dailyIds).size
    },
    missingFields:missing,
    sampleMostRecentlyPlayed:sorted.slice(0,5).map(t=>({
      titleName:t?.titleName||null,
      platform:t?.platform||t?.deviceType||null,
      totalPlayedMinutes:Number.isFinite(Number(t?.totalPlayedMinutes))?Number(t.totalPlayedMinutes):null,
      firstPlayedAt:validDate(t?.firstPlayedAt),
      lastPlayedAt:validDate(t?.lastPlayedAt),
      hasImage:!!t?.imageUrl
    }))
  };
}

async function main(){
  if(Number(process.versions.node.split('.')[0])<22){
    throw new Error('需要 Node.js 22 或更高版本。');
  }
  const login=createLoginRequest();
  const rl=createInterface({input:stdin,output:stdout});
  try{
    console.log('\nXBOX Playlog · Nintendo Play Activity 一次性验证');
    console.log('只读测试：不会保存 session token、不会写入仓库、不会调用 GitHub。');
    console.log('\n1. 在浏览器打开以下 Nintendo 登录地址：\n');
    console.log(login.url);
    console.log('\n2. 登录后，在“Select this person”按钮上右键，复制链接地址。');
    console.log('   不要把 Nintendo 密码、回调链接或 token 发给任何人。');
    const callback=await rl.question('\n3. 将复制的 npf...://auth 回调链接粘贴到这里：\n> ');
    const parsed=parseCallback(callback,login.state);
    if(!parsed.stateReturned)console.warn('提示：回调未返回 state 参数，已继续使用 PKCE verifier 完成交换。');
    const sessionToken=await exchangeSessionToken(parsed.code,login.verifier);
    const access=await deriveAccessToken(sessionToken);
    let history;
    try{
      history=await getPlayHistory(access.access_token||access.id_token,access.access_token?'access_token':'id_token');
    }catch(firstError){
      if(!access.id_token||!access.access_token)throw firstError;
      history=await getPlayHistory(access.id_token,'id_token fallback');
    }
    if(!Array.isArray(history?.playHistories)){
      throw new Error('接口已响应，但返回结构中没有 playHistories 数组；可能发生 API 版本变化。');
    }
    console.log('\n验证成功。以下报告仅在本机终端显示：\n');
    console.log(JSON.stringify(summarizeHistory(history),null,2));
    console.log('\n安全提示：session token 仅保存在当前进程内存中，进程退出后不保留。');
    console.log('请只把脱敏后的汇总结果发回 ChatGPT；不要发送回调链接或任何 token。');
  }finally{
    rl.close();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(error=>{
    console.error(`\n验证失败：${error?.message||'未知错误'}`);
    process.exitCode=1;
  });
}
