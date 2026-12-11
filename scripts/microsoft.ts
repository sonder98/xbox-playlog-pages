// Own-app Microsoft OAuth and read-only Xbox REST adapter. Never logs credentials.
import {isCredentialRejection,markAuthRejected} from './platform-auth-health.ts';
export const microsoftTokenUrl='https://login.microsoftonline.com/consumers/oauth2/v2.0/token';
export const xboxScopes='XboxLive.signin XboxLive.offline_access';
export class XboxReadError extends Error { status:number; constructor(label:string,status:number){super(`${label} HTTP ${status}。`);this.status=status;} }
export type DirectConfig={clientId:string;refreshToken:string;clientSecret?:string;onRefreshToken?:(token:string)=>void|Promise<void>};
const retryableStatus=new Set([408,425,429,500,502,503,504]);
const defaultPause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function retryAfterMs(response:Response,fallback:number){
 const value=response.headers.get('retry-after');
 if(value){const seconds=Number(value);if(Number.isFinite(seconds)&&seconds>=0)return Math.min(30_000,Math.max(250,seconds*1000));const date=Date.parse(value);if(Number.isFinite(date))return Math.min(30_000,Math.max(250,date-Date.now()));}
 return fallback;
}
export async function microsoftProvider(config:DirectConfig,request:typeof fetch=fetch,options:{pause?:(ms:number)=>Promise<void>;maxAttempts?:number}={}){
 if(!/^[a-f0-9]{8}-[a-f0-9-]{27}$/i.test(config.clientId)||!config.refreshToken)throw Error('请先设置自己的 XBOX_CLIENT_ID 和 XBOX_REFRESH_TOKEN。');
 const pause=options.pause||defaultPause,maxAttempts=Math.max(1,Math.min(5,options.maxAttempts??4));
 async function json(url:string,init:RequestInit,label:string,retryTransient=false){
  for(let attempt=1;attempt<=(retryTransient?maxAttempts:1);attempt++){
   let response:Response;
   try{response=await request(url,{...init,redirect:'error',signal:AbortSignal.timeout(30000)});}
   catch{
    if(retryTransient&&attempt<maxAttempts){await pause([1000,2500,6000,10000][Math.min(attempt-1,3)]);continue;}
    throw Error(label+'连接失败。');
   }
   if(!response.ok){
    if(retryTransient&&retryableStatus.has(response.status)&&attempt<maxAttempts){await pause(retryAfterMs(response,[1000,2500,6000,10000][Math.min(attempt-1,3)]));continue;}
    if(label==='微软令牌刷新'&&await isCredentialRejection(response))markAuthRejected();
    throw new XboxReadError(label,response.status);
   }
   try{const value=await response.json();if(!value||typeof value!=='object')throw Error();return value as any;}
   catch{throw Error(label+'返回无效 JSON。');}
  }
  throw Error(label+'连接失败。');
 }
 // Refresh-token rotation is not retried: the server may have rotated the token
 // even if the response was lost. The latest token is atomically saved on success.
 const form=new URLSearchParams({client_id:config.clientId,refresh_token:config.refreshToken,grant_type:'refresh_token',scope:xboxScopes});if(config.clientSecret)form.set('client_secret',config.clientSecret);
 const oauth=await json(microsoftTokenUrl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form},'微软令牌刷新');
 if(typeof oauth.access_token!=='string')throw Error('微软没有返回访问令牌。');
 if(typeof oauth.refresh_token==='string'&&config.onRefreshToken)await config.onRefreshToken(oauth.refresh_token);
 const authHeaders={'Content-Type':'application/json','x-xbl-contract-version':'1'};
 const user=await json('https://user.auth.xboxlive.com/user/authenticate',{method:'POST',headers:authHeaders,body:JSON.stringify({RelyingParty:'http://auth.xboxlive.com',TokenType:'JWT',Properties:{AuthMethod:'RPS',SiteName:'user.auth.xboxlive.com',RpsTicket:'d='+oauth.access_token}})},'Xbox 用户认证',true);
 if(typeof user.Token!=='string')throw Error('Xbox 用户令牌缺失。');
 const xsts=await json('https://xsts.auth.xboxlive.com/xsts/authorize',{method:'POST',headers:authHeaders,body:JSON.stringify({RelyingParty:'http://xboxlive.com',TokenType:'JWT',Properties:{SandboxId:'RETAIL',UserTokens:[user.Token]}})},'Xbox XSTS 认证',true);
 const hash=xsts.DisplayClaims?.xui?.[0]?.uhs;if(typeof hash!=='string'||typeof xsts.Token!=='string')throw Error('Xbox 授权响应格式不受支持。');
 const authorization=`XBL3.0 x=${hash};${xsts.Token}`;let xuid='';
 return {source:'Xbox',get xuid(){return xuid;},async call(path:string,body?:unknown){
  const local=new URL(path,'https://local.invalid');
  if(local.origin!=='https://local.invalid')throw Error('不支持的 Xbox 只读接口。');
  let url:string,method='GET',contract='2';
  const continuation=()=>{const params=new URLSearchParams({maxItems:'100'});const next=local.searchParams.get('continuationToken');if(next)params.set('continuationToken',next);return params;};
  if(local.pathname==='/account'&&!body){url='https://profile.xboxlive.com/users/me/profile/settings?settings=Gamertag,GameDisplayPicRaw';}
  else{
   if(!xuid)throw Error('尚未确认 Xbox 账号身份。');
   if(local.pathname==='/player/titleHistory'&&!body){const params=continuation();params.set('maxItems','5000');url=`https://titlehub.xboxlive.com/users/xuid(${xuid})/titles/titlehistory/decoration/achievement,image,scid?${params}`;}
   else if(local.pathname==='/player/achievementHistory'&&!body){
    contract=local.searchParams.get('contractVersion')||'2';if(!['1','2'].includes(contract))throw Error('不支持的游戏历史协议版本。');
    url=`https://achievements.xboxlive.com/users/xuid(${xuid})/history/titles?${continuation()}`;
   }else if(/^\/player\/achievements\/[0-9]{1,10}$/.test(local.pathname)&&!body){
    const titleId=local.pathname.split('/').pop()!;if(Number(titleId)<1||Number(titleId)>4294967295)throw Error('Title ID 格式无效。');
    const params=continuation();params.set('titleId',titleId);params.set('unlockedOnly',local.searchParams.get('unlockedOnly')==='true'?'true':'false');
    const version=local.searchParams.get('contractVersion')||'2';if(!['2','4','6'].includes(version))throw Error('不支持的成就协议版本。');contract=version;
    params.set('possibleOnly',local.searchParams.get('possibleOnly')==='true'?'true':'false');params.set('types','Persistent');
    url=`https://achievements.xboxlive.com/users/xuid(${xuid})/achievements?${params}`;
   }else if(/^\/player\/legacy-achievements\/[0-9]{1,10}$/.test(local.pathname)&&!body){
    const id=local.pathname.split('/').pop()!;if(Number(id)<1||Number(id)>4294967295)throw Error('Title ID 格式无效。');contract='1';const params=continuation();params.set('titleId',id);
    url=`https://achievements.xboxlive.com/users/xuid(${xuid})/${local.searchParams.get('earned')==='true'?'achievements':'titleachievements'}?${params}`;
   }else if(local.pathname==='/player/stats'&&body){
    const data=body as {xuids?:unknown};
    if(!Array.isArray(data.xuids)||data.xuids.length!==1||data.xuids[0]!==xuid)throw Error('验证程序仅查询当前授权账号。');
    url='https://userstats.xboxlive.com/batch';method='POST';
   }else throw Error('不支持的 Xbox 只读接口。');
  }
  const result=await json(url,{method,headers:{Authorization:authorization,'x-xbl-contract-version':contract,'Accept-Language':local.searchParams.get('locale')==='en-AU'?'en-AU':local.searchParams.get('locale')==='en-US'?'en-US':'zh-CN','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})},'Xbox 数据读取',true);
  if(local.pathname==='/account'){const id=result.profileUsers?.[0]?.id;if(typeof id!=='string'||!/^\d{5,25}$/.test(id))throw Error('无法确认 Xbox 玩家身份。');xuid=id;}
  return result;
 }};
}
