import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';

const api='https://api.steampowered.com';
const store='https://store.steampowered.com/api/appdetails';
const stats='/ISteamUserStats/';
const player='/IPlayerService/';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const text=v=>typeof v==='string'&&v.length>0?v:null;
const number=v=>integer(v)?v:null;
const percent=v=>{const n=typeof v==='string'&&/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v)?Number(v):v;return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100?n:null;};
const date=v=>integer(v)&&v>0&&v<253402300800?new Date(v*1000).toISOString():null;
const chinese=v=>typeof v==='string'&&/[\u3400-\u9fff]/u.test(v);

export function steamClient(fetcher=fetch){
 let calls=0;
 return {
  get calls(){return calls;},
  async read(base,path,params){
   const url=new URL(base+path);
   url.search=new URLSearchParams(params);
   calls++;
   let response;
   try{response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/json'}});}
   catch{return {status:'network'};}
   if(!response.ok)return {status:'http-'+response.status};
   try{return {status:'ok',body:await response.json()};}
   catch{return {status:'invalid-json'};}
  }
 };
}

export function ownedGames(result){
 if(result.status!=='ok')return {status:result.status,games:null};
 const r=result.body?.response;
 if(!integer(r?.game_count))return {status:'unavailable-or-private',games:null};
 if(!Array.isArray(r.games))return r.game_count===0?{status:'ok',games:[]}:{status:'invalid-schema',games:null};
 if(r.games.length!==r.game_count)return {status:'incomplete',games:null};
 const ids=new Set(),games=[];
 for(const g of r.games){
  if(!integer(g?.appid)||g.appid===0||ids.has(g.appid))return {status:'invalid-schema',games:null};
  ids.add(g.appid);
  games.push({appid:g.appid,name:text(g.name),minutes:number(g.playtime_forever),recentMinutes:number(g.playtime_2weeks),
   deckMinutes:number(g.playtime_deck_forever),lastPlayed:date(g.rtime_last_played),
   iconHash:typeof g.img_icon_url==='string'&&/^[a-f0-9]{40}$/i.test(g.img_icon_url)?g.img_icon_url:null,
   communityStats:typeof g.has_community_visible_stats==='boolean'?g.has_community_visible_stats:null});
 }
 return {status:'ok',games};
}

export function summarizeAchievements(earned,schema,english,global){
 const e=earned.body?.playerstats, s=schema.body?.game?.availableGameStats?.achievements;
 const en=english.body?.game?.availableGameStats?.achievements;
 const p=global.body?.achievementpercentages?.achievements;
 const personal=earned.status==='ok'&&e?.success===true&&Array.isArray(e.achievements)?e.achievements:null;
 const definitions=schema.status==='ok'&&Array.isArray(s)?s:null;
 const rates=global.status==='ok'&&Array.isArray(p)?p:null;
 const byEarned=new Map((personal??[]).filter(x=>text(x.apiname)).map(x=>[x.apiname,x]));
 const byEnglish=new Map((Array.isArray(en)?en:[]).map(x=>[x.name,x]));
 const byRate=new Map((rates??[]).filter(x=>text(x.name)&&percent(x.percent)!==null).map(x=>[x.name,percent(x.percent)]));
 const items=(definitions??[]).filter(x=>text(x.name)).map(x=>{
  const a=byEarned.get(x.name);
  return {id:x.name,name:text(x.displayName),description:text(x.description),icon:text(x.icon),lockedIcon:text(x.icongray),
   unlocked:a?.achieved===1?true:a?.achieved===0?false:null,unlockedAt:a?.achieved===1?date(a.unlocktime):null,rarity:byRate.get(x.name)??null,
   chineseName:chinese(x.displayName),chineseDescription:chinese(x.description),changedFromEnglish:byEnglish.has(x.name)?x.displayName!==byEnglish.get(x.name).displayName:null};
 });
 const uniqueDefinitions=definitions!==null&&items.length===definitions.length&&new Set(items.map(x=>x.id)).size===items.length;
 const complete=uniqueDefinitions&&personal!==null&&personal.length===items.length&&byEarned.size===items.length&&items.every(x=>x.unlocked!==null);
 return {status:{personal:personal!==null?'ok':earned.status==='ok'?'unavailable':earned.status,schema:definitions!==null?'ok':schema.status==='ok'?'unavailable':schema.status,english:english.status,rarity:rates!==null?'ok':global.status==='ok'?'unavailable':global.status},
  total:uniqueDefinitions?items.length:null,unlocked:complete?items.filter(x=>x.unlocked).length:null,
  unlockDates:items.filter(x=>x.unlockedAt).length,rarityCoverage:items.filter(x=>x.rarity!==null).length,
  chineseNames:items.filter(x=>x.chineseName).length,chineseDescriptions:items.filter(x=>x.chineseDescription).length,
  localizedNamesChanged:items.filter(x=>x.changedFromEnglish).length,items};
}

function storeFields(r,appid){
 const data=r.body?.[String(appid)];
 if(r.status!=='ok'||data?.success!==true)return {status:r.status==='ok'?'unavailable':r.status,score:null,header:null,capsule:null};
 const d=data.data;
 return {status:'ok',score:integer(d?.metacritic?.score)&&d.metacritic.score>0&&d.metacritic.score<=100?d.metacritic.score:null,
  scoreUrl:text(d?.metacritic?.url),header:text(d?.header_image),capsule:text(d?.capsule_image)};
}
async function publicTitle(client,appid){
 const rates=await client.read(api,stats+'GetGlobalAchievementPercentagesForApp/v2/',{gameid:appid});
 const storeResult=await client.read(store,'',{appids:appid,l:'schinese',cc:'US'});
 const list=rates.body?.achievementpercentages?.achievements;
 return {rates,store:storeFields(storeResult,appid),rarityCount:Array.isArray(list)?list.filter(x=>text(x.name)&&percent(x.percent)!==null).length:null,rawRarityCount:Array.isArray(list)?list.length:null,percentTypes:Array.isArray(list)?[...new Set(list.map(x=>typeof x.percent))]:[]};
}

export async function publicProbe(client=steamClient()){
 const r=await publicTitle(client,413150);
 return {sample:'Stardew Valley (public AppID 413150)',requests:client.calls,rarityStatus:r.rates.status,rarityCount:r.rarityCount,rawRarityCount:r.rawRarityCount,percentTypes:r.percentTypes,storeStatus:r.store.status,metacritic:r.store.score,headerPresent:!!r.store.header,capsulePresent:!!r.store.capsule};
}
async function sampleTitle({key,steamid,client},appid){
 const personal=await client.read(api,stats+'GetPlayerAchievements/v1/',{key,steamid,appid,l:'schinese'});
 const schema=await client.read(api,stats+'GetSchemaForGame/v2/',{key,appid,l:'schinese'});
 const english=await client.read(api,stats+'GetSchemaForGame/v2/',{key,appid,l:'english'});
 const pub=await publicTitle(client,appid);
 return {appid,achievements:summarizeAchievements(personal,schema,english,pub.rates),store:pub.store};
}
export async function accountProbe({key,steamid,client=steamClient()}){
 if(!/^[a-f0-9]{32}$/i.test(key??'')||!/^[0-9]{17}$/.test(steamid??''))throw Error('Missing or invalid Steam credentials.');
 const start=Date.now();
 const result=ownedGames(await client.read(api,player+'GetOwnedGames/v1/',{key,steamid,include_appinfo:1,include_played_free_games:1}));
 if(result.games===null)return {status:result.status,requests:client.calls,elapsedMs:Date.now()-start};
 const games=result.games;
 const recent=await client.read(api,player+'GetRecentlyPlayedGames/v1/',{key,steamid,count:0});
 const rec=recent.body?.response;
 const recentCount=recent.status==='ok'&&integer(rec?.total_count)?rec.total_count:null;
 const samples=[];
 const played=games.filter(g=>(g.minutes??0)>0);
 const candidates=[...played].sort((a,b)=>Number(b.communityStats===true)-Number(a.communityStats===true)||b.minutes-a.minutes||a.appid-b.appid).slice(0,3);
 for(const game of candidates)samples.push(await sampleTitle({key,steamid,client},game.appid));
 return {status:'ok',checkedAt:new Date().toISOString(),requests:client.calls,elapsedMs:Date.now()-start,
  coverage:{owned:games.length,played:played.length,minutes:games.filter(x=>x.minutes!==null).length,
   recentCount,lastPlayed:played.filter(x=>x.lastPlayed!==null).length,deckField:played.filter(x=>x.deckMinutes!==null).length,
   positiveDeckTime:played.filter(x=>(x.deckMinutes??0)>0).length,icon:games.filter(x=>x.iconHash!==null).length},
  games,samples};
}

export function mergeAccounts(accounts){
 const successful=accounts.filter(a=>a.status==='ok'),titles=new Map();
 for(const a of successful)for(const g of a.games){
  const list=titles.get(g.appid)??[];
  list.push({...g,account:a.account,achievements:a.samples.find(s=>s.appid===g.appid)?.achievements??null});
  titles.set(g.appid,list);
 }
 const sum=(rows,key)=>rows.every(g=>g[key]!==null)?rows.reduce((n,g)=>n+g[key],0):null;
 const games=[...titles].map(([appid,rows])=>{
  const known=rows.filter(g=>g.achievements?.total>0&&g.achievements.unlocked!==null);
  known.sort((a,b)=>b.achievements.unlocked/b.achievements.total-a.achievements.unlocked/a.achievements.total||b.achievements.unlocked-a.achievements.unlocked);
  const full=known.some(g=>g.achievements.unlocked===g.achievements.total);
  return {appid,accounts:rows.map(g=>g.account),minutes:sum(rows,'minutes'),deckMinutes:sum(rows,'deckMinutes'),
   lastPlayed:rows.map(g=>g.lastPlayed).filter(Boolean).sort().at(-1)??null,
   completion:known.length?{account:known[0].account,total:known[0].achievements.total,unlocked:known[0].achievements.unlocked}:null,
   full:full?true:known.length===rows.length?false:null};
 });
 return {complete:successful.length===accounts.length,unique:games.length,overlap:games.filter(g=>g.accounts.length>1).length,games};
}

export async function multiAccountProbe(configs){
 if(new Set(configs.map(c=>c.steamid)).size!==configs.length)throw Error('Duplicate Steam account configuration.');
 const configsWithClients=configs.map(c=>({...c,client:c.client??steamClient()}));
 const accounts=await Promise.all(configsWithClients.map(async(c,i)=>{
  try{return {account:i+1,...await accountProbe(c)};}
  catch{return {account:i+1,status:'configuration-or-probe-failure'};}
 }));
 const successful=accounts.filter(a=>a.status==='ok');
 if(successful.length>=2){
  const shared=successful[0].games.filter(g=>g.minutes>0&&successful.every(a=>a.games.some(x=>x.appid===g.appid&&x.minutes>0)));
  shared.sort((a,b)=>Number(b.communityStats===true)-Number(a.communityStats===true)||b.minutes-a.minutes||a.appid-b.appid);
  if(shared.length){
   const id=shared[0].appid;
   await Promise.all(successful.map(async a=>{
    if(!a.samples.some(s=>s.appid===id)){
     const c=configsWithClients[a.account-1],start=Date.now();
     a.samples.push(await sampleTitle(c,id));
     a.requests=c.client.calls;a.elapsedMs+=Date.now()-start;
    }
   }));
  }
 }
 return {status:successful.length===accounts.length?'ok':'partial',accounts,merged:mergeAccounts(accounts)};
}

function safeStatus(a){
 if(a.status!=='ok')return {account:a.account,status:a.status};
 const samples=a.samples;
 const any=fn=>samples.some(fn)?'observed':'not-observed';
 return {account:a.account,status:'ok',playtimeField:a.coverage.minutes>0?'observed':'not-observed',
  lastPlayedField:a.coverage.lastPlayed>0?'observed':'not-observed',deckField:a.coverage.deckField>0?'observed':'not-observed',
  recentEndpoint:a.coverage.recentCount!==null?'ok':'unavailable',
  achievementDefinitions:any(s=>s.achievements.total!==null),
  personalCompletion:any(s=>s.achievements.unlocked!==null),
  unlockTimestamps:any(s=>s.achievements.unlockDates>0),
  rarity:any(s=>s.achievements.rarityCoverage>0),
  chineseNames:any(s=>s.achievements.chineseNames>0),
  chineseDescriptions:any(s=>s.achievements.chineseDescriptions>0),
  storeScore:any(s=>s.store.score!==null),artwork:any(s=>!!s.store.header)};
}

async function main(){
 const mode=process.argv[2];
 if(mode==='--public'){
  console.log('STEAM_PUBLIC_PROBE '+JSON.stringify(await publicProbe()));
  return;
 }
 if(mode!=='--account')throw Error('Use --public or --account.');
 const {STEAM_WEB_API_KEY:key,STEAM_ID64:steamid,STEAM_WEB_API_KEY_2:key2,STEAM_ID64_2:steamid2,APP_PASSWORD:password}=process.env;
 if(!password||password.length<8)throw Error('Missing APP_PASSWORD.');
 const result=await multiAccountProbe([{key,steamid},{key:key2,steamid:steamid2}]);
 console.log('STEAM_ACCOUNT_STATUS '+JSON.stringify({accounts:result.accounts.map(safeStatus),status:result.status}));
 if(result.status!=='ok')process.exitCode=1;
 const {encryptVault}=await import('../src/crypto.ts');
 const encrypted=await encryptVault(result,password,1);
 const output=process.argv[3]||'steam-lab-report.json';
 await writeFile(output,JSON.stringify(encrypted),{mode:0o600});
 console.log('Steam account probe completed; encrypted report written. No account data emitted.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(()=>{console.error('Steam lab failed; check credentials, visibility and endpoint access. Raw errors omitted.');process.exitCode=1;});
}
