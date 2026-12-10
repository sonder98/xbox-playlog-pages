const AUTH='https://ca.account.sony.com/api/authz/v3/oauth';
const CLIENT_ID='09515159-7237-4370-9b40-3806e67c0891';
const BASIC='Basic MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=';
const REDIRECT='com.scee.psxandroid.scecompcall://redirect';
const GAMES='https://m.np.playstation.com/api/gamelist/v2/users';
const TROPHIES='https://m.np.playstation.com/api/trophy/v1';
const IMAGE_HOSTS=new Set(['image.api.playstation.com','image.api.np.playstation.com','psnobj.prod.dl.playstation.net']);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export function safePsnImage(value){
 try{const url=new URL(String(value));return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&IMAGE_HOSTS.has(url.hostname.toLowerCase())?url.href:'';}catch{return '';}
}
export function parsePsnDuration(value){
 if(typeof value!=='string')return 0;
 const match=value.match(/^P(?:(\d+(?:\.\d+)?)D)?T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/);
 if(!match)return 0;
 return Math.max(0,Math.round((Number(match[1]||0)*86400+Number(match[2]||0)*3600+Number(match[3]||0)*60+Number(match[4]||0))));
}
async function json(fetchImpl,url,token,stage,options={}){
 const maxAttempts=options.maxAttempts??4;
 for(let attempt=1;attempt<=maxAttempts;attempt++){
  let response;
  try{response=await fetchImpl(url,{...options.init,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(options.init?.headers||{})},signal:AbortSignal.timeout(20000)});}
  catch(error){if(attempt<maxAttempts){await pause([700,1800,4000][attempt-1]||4000);continue;}throw new Error('PlayStation '+stage+' 网络请求失败。');}
  if(response.ok){
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength>20*1024*1024)throw new Error('PlayStation '+stage+' 响应超过安全容量。');
   try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw new Error('PlayStation '+stage+' 返回了无法识别的数据。');}
  }
  if([408,425,429,500,502,503,504].includes(response.status)&&attempt<maxAttempts){
   const retry=Number(response.headers.get('retry-after'));await pause(Number.isFinite(retry)&&retry>0?Math.min(15000,retry*1000):[700,1800,4000][attempt-1]||4000);continue;
  }
  const status=response.status;
  const error=new Error('PlayStation '+stage+' 请求失败（HTTP '+status+'）。');error.status=status;throw error;
 }
 throw new Error('PlayStation '+stage+' 请求失败。');
}
export async function refreshPsnAccessToken(refreshToken,fetchImpl=fetch){
 const response=await fetchImpl(AUTH+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:BASIC},body:new URLSearchParams({refresh_token:refreshToken,grant_type:'refresh_token',token_format:'jwt',scope:'psn:mobile.v2.core psn:clientapp'}).toString(),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('Sony 登录凭证续期失败（HTTP '+response.status+'），请重新连接 PlayStation。');
 const data=await response.json();
 if(typeof data.access_token!=='string'||!data.access_token)throw new Error('Sony 未返回有效访问令牌。');
 return data;
}
export async function fetchPsnGames(accessToken,fetchImpl=fetch){
 const games=[],limit=200;let total=0;
 for(let offset=0,page=0;page<20;page++,offset+=limit){
  const url=new URL(GAMES+'/me/titles');url.search=new URLSearchParams({limit:String(limit),offset:String(offset),categories:'ps4_game,ps5_native_game'}).toString();
  const data=await json(fetchImpl,url.href,accessToken,'游戏列表');
  if(!Array.isArray(data.titles))throw new Error('PSN 游戏列表结构发生变化，已停止发布。');
  total=Number.isSafeInteger(data.totalItemCount)?data.totalItemCount:games.length+data.titles.length;
  for(const item of data.titles){
   if(!item||typeof item.titleId!=='string'||!item.titleId||!['ps4_game','ps5_native_game'].includes(item.category))continue;
   const concept=item.concept&&typeof item.concept==='object'?item.concept:{};
   const images=Array.isArray(concept.media?.images)?concept.media.images.map(image=>({url:safePsnImage(image?.url),type:String(image?.type||'').toUpperCase()})).filter(image=>image.url):[];
   games.push({
    titleId:item.titleId,name:String(item.localizedName||item.name||'').trim(),originalName:String(item.name||'').trim(),
    category:item.category,seconds:parsePsnDuration(item.playDuration),
    firstPlayedDateTime:typeof item.firstPlayedDateTime==='string'?item.firstPlayedDateTime:null,
    lastPlayedDateTime:typeof item.lastPlayedDateTime==='string'?item.lastPlayedDateTime:null,
    imageUrl:safePsnImage(item.imageUrl),localizedImageUrl:safePsnImage(item.localizedImageUrl),
    playCount:Number.isFinite(item.playCount)?Math.max(0,item.playCount):0,
    conceptId:concept.id==null?null:String(concept.id),
    conceptName:typeof concept.name==='string'?concept.name:null,
    conceptTitleIds:Array.isArray(concept.titleIds)?concept.titleIds.filter(x=>typeof x==='string').slice(0,30):[],
    conceptImages:images
   });
  }
  if(games.length>=total||data.titles.length===0||data.titles.length<limit)break;
 }
 if(!games.length)throw new Error('PSN 未返回 PS4 / PS5 游戏记录，已停止发布。');
 const ids=new Set();for(const game of games){if(ids.has(game.titleId))throw new Error('PSN 返回了重复游戏 Title ID：'+game.titleId);ids.add(game.titleId);}
 return {games,totalCount:total};
}
export async function fetchPsnTrophyTitles(accessToken,fetchImpl=fetch){
 const titles=[],limit=800;let total=0;
 for(let offset=0,page=0;page<10;page++,offset+=limit){
  const url=new URL(TROPHIES+'/users/me/trophyTitles');url.search=new URLSearchParams({limit:String(limit),offset:String(offset)}).toString();
  const data=await json(fetchImpl,url.href,accessToken,'奖杯目录');
  if(!Array.isArray(data.trophyTitles))throw new Error('PSN 奖杯目录结构发生变化，已停止发布。');
  total=Number(data.totalItemCount)||titles.length+data.trophyTitles.length;titles.push(...data.trophyTitles);
  if(titles.length>=total||data.trophyTitles.length===0||data.trophyTitles.length<limit)break;
 }
 return titles.filter(item=>item&&typeof item.npCommunicationId==='string'&&/PS4|PS5/i.test(String(item.trophyTitlePlatform||''))&&!item.hiddenFlag);
}
async function pagedTrophies(accessToken,base,service,fetchImpl,stage){
 const result=[],limit=1000;let total=0;
 for(let offset=0,page=0;page<10;page++,offset+=limit){
  const url=new URL(base);url.search=new URLSearchParams({npServiceName:service,limit:String(limit),offset:String(offset)}).toString();
  const data=await json(fetchImpl,url.href,accessToken,stage);
  if(!Array.isArray(data.trophies))throw new Error('PSN '+stage+' 结构发生变化。');
  total=Number(data.totalItemCount)||result.length+data.trophies.length;result.push(...data.trophies);
  if(result.length>=total||data.trophies.length===0||data.trophies.length<limit)break;
 }
 return result;
}
export async function fetchPsnTitleDetails(accessToken,title,fetchImpl=fetch){
 const id=encodeURIComponent(title.npCommunicationId),service=title.npServiceName==='trophy2'?'trophy2':'trophy';
 const groupsUrl=new URL(TROPHIES+'/npCommunicationIds/'+id+'/trophyGroups');groupsUrl.search=new URLSearchParams({npServiceName:service}).toString();
 const groups=json(fetchImpl,groupsUrl.href,accessToken,'奖杯分组');
 const definitions=pagedTrophies(accessToken,TROPHIES+'/npCommunicationIds/'+id+'/trophyGroups/all/trophies',service,fetchImpl,'奖杯定义');
 const earned=pagedTrophies(accessToken,TROPHIES+'/users/me/npCommunicationIds/'+id+'/trophyGroups/all/trophies',service,fetchImpl,'奖杯解锁记录');
 const [groupData,allDefinitions,earnedRows]=await Promise.all([groups,definitions,earned]);
 return {npCommunicationId:title.npCommunicationId,npServiceName:service,trophySetVersion:String(title.trophySetVersion||''),trophyTitleName:String(title.trophyTitleName||''),trophyTitlePlatform:String(title.trophyTitlePlatform||''),trophyTitleIconUrl:safePsnImage(title.trophyTitleIconUrl),groups:Array.isArray(groupData.trophyGroups)?groupData.trophyGroups:[],definitions:allDefinitions,earned:earnedRows};
}
