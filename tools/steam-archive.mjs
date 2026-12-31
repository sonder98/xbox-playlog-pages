import {appendSteamSync} from '../src/steam-history.ts';
import {createHash} from 'node:crypto';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {steamClient,ownedGames,summarizeAchievements} from './steam-lab.mjs';
import {cacheSteamArtwork} from './steam-artwork-cache.mjs';
import {fetchCommunityGroups} from './steam-community-sets.mjs';

const api='https://api.steampowered.com',stats='/ISteamUserStats/',player='/IPlayerService/';
const store='https://store.steampowered.com/api/appdetails';
const validId=v=>Number.isSafeInteger(v)&&v>0;
const id=v=>typeof v==='string'&&/^\d+$/.test(v)?Number(v):v;
const list=v=>Array.isArray(v)?v:null;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const own=(v,k)=>object(v)&&Object.hasOwn(v,k);
const string=v=>typeof v==='string'&&v.trim()?v:null;
const flag=v=>v===true||v===1||v==='1';
const validUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&/(^|\.)(steamstatic\.com|akamaihd\.net|steampowered\.com|steamusercontent\.com)$/.test(u.hostname)?u.href:null;}catch{return null;}};
const age=(at,days,now)=>typeof at==='string'&&now-Date.parse(at)<days*86400000&&now>=Date.parse(at);
const identity=s=>createHash('sha256').update('gametime-steam:'+s).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));

export async function readRetry(client,base,path,params){
 let r=await client.read(base,path,params);
 if(r.status==='network'||r.status==='http-429'||/^http-5\d\d$/.test(r.status)){
  await wait(1000);r=await client.read(base,path,params);
 }
 return r;
}

// Only explicit, complete API membership is accepted. Missing group fields never imply base game.
export function inspectGroups(schema){
 const g=schema?.body?.game, s=g?.availableGameStats, achievements=list(s?.achievements);
 const fieldKeys=xs=>[...new Set((xs??[]).flatMap(x=>object(x)?Object.keys(x):[]))].sort();
 const shape={game:object(g)?Object.keys(g).sort():[],stats:object(s)?Object.keys(s).sort():[],achievement:fieldKeys(achievements)};
 const unknown={status:'unverified',source:'GetSchemaForGame/v2',shape,groups:[],membership:{}};
 if(schema?.status!=='ok'||!achievements?.length)return unknown;
 // Steam's binary schema documents groupid and dlcappid; require a matching explicit
 // table and membership in the Web API before interpreting any of these fields.
 const raw=s.groups??g.groups??s.achievementSets??g.achievementSets;
 if(!object(raw)&&!Array.isArray(raw))return unknown;
 const groups=new Map([[0,{id:'0',name:'本体',kind:'base',dlcAppId:null,archived:false,achievementIds:[]}]]);
 for(const [key,v] of Object.entries(raw)){
  if(!object(v))return unknown;
  const gid=id(v.groupid??v.setid??v.id??(Array.isArray(raw)?null:key));
  if(!Number.isSafeInteger(gid)||gid<0||gid!==0&&groups.has(gid))return unknown;
  const dlc=id(v.dlcappid??v.dlcAppId??0);
  if(!Number.isSafeInteger(dlc)||dlc<0||gid===0&&dlc>0)return unknown;
  groups.set(gid,{id:String(gid),name:string(v.name)??string(v.name?.schinese)??string(v.name?.english)??(gid===0?'本体':'成就组 '+gid),kind:gid===0?'base':dlc>0?'dlc':'other',dlcAppId:dlc||null,archived:flag(v.archived),achievementIds:[]});
 }
 const membership={};
 for(const a of achievements){
  if(!string(a?.name)||own(membership,a.name)||!['groupid','setid','groupId','setId'].some(k=>own(a,k)))return unknown;
  const gid=id(a.groupid??a.setid??a.groupId??a.setId);
  if(!groups.has(gid))return unknown;
  Object.defineProperty(membership,a.name,{value:{groupId:String(gid),archived:flag(a.archived)},enumerable:true});
  groups.get(gid).achievementIds.push(a.name);
 }
 return {status:'explicit-membership',source:'GetSchemaForGame/v2',shape,groups:[...groups.values()].filter(g=>g.achievementIds.length),membership};
}

export function groupProgress(groups,items){
 if(groups?.status!=='explicit-membership')return [];
 const byId=new Map(items.map(a=>[a.id,a]));
 return groups.groups.map(g=>{
  const required=g.achievementIds.filter(k=>!groups.membership[k].archived&&!g.archived);
  const known=required.every(k=>typeof byId.get(k)?.unlocked==='boolean');
  const earned=known?required.filter(k=>byId.get(k).unlocked).length:null;
  return {...g,total:required.length,earned,currentlyComplete:required.length>0&&known?earned===required.length:null,officialCompleted:null,ownership:null};
 });
}

async function titleMetadata(client,key,appid,previous,now,communityFetcher){
 const at=new Date(now).toISOString();
 let schema=previous?.schema,global=previous?.global,shop=previous?.shop;
 if(!schema||schema.status!=='ok'||!age(previous?.schemaAt,7,now)){
  const fresh=await readRetry(client,api,stats+'GetSchemaForGame/v2/',{key,appid,l:'schinese'});
  if(fresh.status==='ok'&&object(fresh.body?.game)&&(!schema?.body?.game?.availableGameStats?.achievements?.length||Array.isArray(fresh.body.game.availableGameStats?.achievements)))schema=fresh;
  else if(!schema)schema=fresh;
  if(schema===fresh&&fresh.status==='ok')previous={...previous,schemaAt:at};
 }
 if(!global||global.status!=='ok'||!age(previous?.globalAt,1,now)){
  const fresh=await readRetry(client,api,stats+'GetGlobalAchievementPercentagesForApp/v2/',{gameid:appid});
  if(fresh.status==='ok'&&Array.isArray(fresh.body?.achievementpercentages?.achievements)||!global){
   global=fresh;previous={...previous,globalAt:at};
  }
 }
 if(!shop||shop.status!=='ok'||!age(previous?.shopAt,shop.score===null?1:7,now)){
  const r=await readRetry(client,store,'',{appids:appid,l:'schinese',cc:'US'}),d=r.body?.[String(appid)];
  if(r.status==='ok'&&d?.success===true&&object(d.data)){
   const x=d.data,m=x.metacritic?.score;
   shop={status:'ok',score:Number.isInteger(m)&&m>0&&m<=100?m:shop?.score??null,header:validUrl(x.header_image),capsule:validUrl(x.capsule_image),dlc:Array.isArray(x.dlc)?x.dlc.filter(validId):[]};
   previous={...previous,shopAt:at};
  }else if(!shop)shop={status:r.status==='ok'?'unavailable':r.status,score:null,header:null,capsule:null,dlc:[]};
 }
 let groups=inspectGroups(schema),groupsAt=previous?.groupsAt??null;
 const definitions=schema?.body?.game?.availableGameStats?.achievements;
 const expected=Array.isArray(definitions)?definitions.map(x=>x.name):[];
 if(groups.status==='unverified'&&expected.length){
  const prior=previous?.groups;
  const matches=prior?.status==='explicit-membership'&&Object.keys(prior.membership).length===expected.length&&expected.every(x=>Object.hasOwn(prior.membership,x));
  if(matches&&age(groupsAt,7,now))groups=prior;
  else{
   const fresh=await fetchCommunityGroups(appid,expected,communityFetcher);
   if(fresh.status==='explicit-membership'){groups=fresh;groupsAt=at;}
   else groups={...fresh,shape:groups.shape};
  }
 }
 return {schema,global,shop,schemaAt:previous?.schemaAt??null,globalAt:previous?.globalAt??null,shopAt:previous?.shopAt??null,groups,groupsAt};
}
function normalizedPersonal(meta,personal){
 const defs=meta.schema?.body?.game?.availableGameStats?.achievements;
 const empty=meta.schema?.status==='ok'&&object(meta.schema.body?.game)&&(!defs||Array.isArray(defs)&&defs.length===0);
 const a=summarizeAchievements(personal,meta.schema??{status:'unavailable'}, {status:'not-requested'},meta.global??{status:'unavailable'});
 if(empty&&personal.status==='ok'&&personal.body?.playerstats?.success===true&&personal.body.playerstats.achievements?.length===0){a.total=0;a.unlocked=0;}
 return {...a,groupStatus:meta.groups.status,groups:groupProgress(meta.groups,a.items)};
}
export function mergeArchive(accounts,metadata,previous=null){
 const titles=new Map();
 for(const account of accounts)for(const g of account.games??[]){
  const rows=titles.get(g.appid)??[];rows.push({...g,account:account.account});titles.set(g.appid,rows);
 }
 const sum=(rows,key)=>rows.every(x=>typeof x[key]==='number')?rows.reduce((n,x)=>n+x[key],0):null;
 const complete=accounts.every(a=>a.status==='ok');
 return [...titles].map(([appid,rows])=>{
  const known=rows.filter(x=>x.achievements?.total>0&&x.achievements.unlocked!==null&&!x.achievements.stale&&accounts.find(a=>a.account===x.account)?.status==='ok');
  known.sort((a,b)=>b.achievements.unlocked/b.achievements.total-a.achievements.unlocked/a.achievements.total||b.achievements.unlocked-a.achievements.unlocked||a.account-b.account);
  const selected=known[0]??rows.find(x=>x.achievements?.items?.length)??rows[0];
  const meta=metadata[appid];
  const full=known.some(x=>x.achievements.unlocked===x.achievements.total);
  const currentBase=rows.some(x=>!x.achievements?.stale&&accounts.find(a=>a.account===x.account)?.status==='ok'&&x.achievements?.groups?.some(g=>g.kind==='base'&&g.currentlyComplete===true));
  return {appid,name:rows.find(x=>x.name)?.name??String(appid),accounts:rows.map(x=>x.account),minutes:complete?sum(rows,'minutes'):null,deckMinutes:complete?sum(rows,'deckMinutes'):null,
   lastPlayed:rows.map(x=>x.lastPlayed).filter(Boolean).sort().at(-1)??null,score:meta?.shop?.score??null,
   header:meta?.shop?.header??null,capsule:meta?.shop?.capsule??null,
   libraryPortrait:'https://cdn.cloudflare.steamstatic.com/steam/apps/'+appid+'/library_600x900.jpg',
   completionAccount:selected.account,achievements:selected.achievements??null,allListedComplete:full?true:complete&&known.length===rows.length?false:null,
   baseCurrentlyComplete:currentBase?true:null,accountRecords:rows,nativeArtwork:previous?.games?.find(old=>old.appid===appid)?.nativeArtwork??null};
 });
}
function withRecentGames(owned,recent,previous=[]){
 const games=new Map(owned.map(game=>[game.appid,game]));
 const ownedIds=new Set(games.keys());
 // The recent endpoint is a sliding window. Retain only entries discovered through it.
 for(const game of previous){
  if(game.recentOnly&&!ownedIds.has(game.appid))games.set(game.appid,{...game,recentMinutes:null});
 }
 const rows=recent.status==='ok'?recent.body?.response?.games:null;
 if(Array.isArray(rows))for(const row of rows){
  if(!row||ownedIds.has(row.appid))continue;
  const game=ownedGames({status:'ok',body:{response:{game_count:1,games:[row]}}}).games?.[0];
  if(!game||!(game.minutes>0||game.recentMinutes>0))continue;
  const prior=games.get(game.appid)??previous.find(g=>g.appid===game.appid);
  games.set(game.appid,{...game,recentOnly:true,name:game.name??prior?.name??String(game.appid),
   minutes:game.minutes??prior?.minutes??null,lastPlayed:game.lastPlayed??prior?.lastPlayed??null,
   iconHash:game.iconHash??prior?.iconHash??null,deckMinutes:game.deckMinutes??prior?.deckMinutes??null});
 }
 return [...games.values()];
}
export async function collectArchive(configs,{previous=null,clientFactory=steamClient,communityFetcher=fetch,now=Date.now(),parallel=3}={}){
 if(!configs.length||configs.some(c=>!/^[a-f0-9]{32}$/i.test(c.key??'')||!/^\d{17}$/.test(c.steamid??''))||new Set(configs.map(c=>c.steamid)).size!==configs.length)throw Error('Invalid Steam account configuration.');
 const accounts=await Promise.all(configs.map(async(c,i)=>{
  const client=c.client??clientFactory(),account=i+1,accountHash=identity(c.steamid);
  const old=previous?.accounts?.find(a=>a.accountHash===accountHash);
  const r=ownedGames(await readRetry(client,api,player+'GetOwnedGames/v1/',{key:c.key,steamid:c.steamid,include_appinfo:1,include_played_free_games:1}));
  if(r.games===null)return {account,accountHash,status:r.status,games:old?.games??[],checkedAt:old?.checkedAt??null,client,config:c};
  if(old?.games?.length&&!r.games.length)return {account,accountHash,status:'unexpected-empty-library',games:old.games,checkedAt:old.checkedAt,client,config:c};
  const recent=await readRetry(client,api,player+'GetRecentlyPlayedGames/v1/',{key:c.key,steamid:c.steamid,count:0});
  return {account,accountHash,status:'ok',games:withRecentGames(r.games,recent,old?.games),checkedAt:new Date(now).toISOString(),recentCount:recent.status==='ok'&&Number.isInteger(recent.body?.response?.total_count)?recent.body.response.total_count:null,client,config:c};
 }));
 const metadata={...previous?.metadata};
 const jobs=[...new Set(accounts.filter(a=>a.status==='ok').flatMap(a=>a.games.map(g=>g.appid)))];
 let cursor=0;
 const count=Math.min(Math.max(1,parallel),4,jobs.length);
 await Promise.all(Array.from({length:count},async()=>{
  while(cursor<jobs.length){
   const appid=jobs[cursor++],owners=accounts.filter(a=>a.status==='ok'&&a.games.some(g=>g.appid===appid));
   const owner=owners[0];
   const meta=await titleMetadata(owner.client,owner.config.key,appid,metadata[appid],now,communityFetcher);
   metadata[appid]=meta;
   for(const a of owners){
    const g=a.games.find(x=>x.appid===appid);
    const old=previous?.accounts?.find(x=>x.accountHash===a.accountHash)?.games?.find(x=>x.appid===appid);
    const p=await readRetry(a.client,api,stats+'GetPlayerAchievements/v1/',{key:a.config.key,steamid:a.config.steamid,appid,l:'schinese'});
    const current=normalizedPersonal(meta,p);
    if(g.recentOnly){
     const increased=old?.minutes!=null&&g.minutes!=null&&g.minutes>old.minutes;
     const unlock=current.items?.map(item=>item.unlockedAt).filter(Boolean).sort().at(-1);
     if(increased||(!g.lastPlayed&&unlock)){
      g.lastPlayed=increased?new Date(now).toISOString():unlock;
     }
    }
    g.achievements=current.unlocked===null&&old?.achievements?.unlocked!==null&&old?.achievements?.unlocked!==undefined?{...old.achievements,stale:true,latestStatus:current.status}:current;
   }
  }
 }));
 const clean=accounts.map(({client,config,...a})=>({...a,requests:client.calls}));
 const games=mergeArchive(clean,metadata,previous);
 return {schemaVersion:1,platform:'Steam',checkedAt:new Date(now).toISOString(),complete:clean.every(a=>a.status==='ok'),accounts:clean,metadata,games,
  coverage:{titles:games.length,shared:games.filter(g=>g.accounts.length>1).length,knownCompletion:games.filter(g=>g.achievements?.unlocked!==null&&g.achievements?.unlocked!==undefined).length,groups:games.filter(g=>g.achievements?.groupStatus==='explicit-membership').length,score:games.filter(g=>g.score!==null).length,header:games.filter(g=>g.header).length}};
}
export async function publicGroupProbe(client=steamClient(),key){
 const ids=[427520,227300,292030,413150];
 const result=[];
 for(const appid of ids){
  const schema=key?await readRetry(client,api,stats+'GetSchemaForGame/v2/',{key,appid,l:'english'}):null;
  const groups=inspectGroups(schema);
  const definitions=schema?.body?.game?.availableGameStats?.achievements;
  const community=await fetchCommunityGroups(appid,Array.isArray(definitions)&&definitions.length?definitions.map(x=>x.name):null);
  const compact=x=>x.groups.map(g=>({id:g.id,kind:g.kind,count:g.achievementIds.length}));
  result.push({appid,http:schema?.status??'not-requested',status:groups.status,shape:groups.shape,groups:compact(groups),community:{http:community.http??null,status:community.status,groups:compact(community)}});
 }
 return result;
}
async function main(){
 const {APP_PASSWORD:password,STEAM_WEB_API_KEY:key,STEAM_ID64:steamid,STEAM_WEB_API_KEY_2:key2,STEAM_ID64_2:steamid2}=process.env;
 if(process.argv[2]==='--groups'){console.log('STEAM_PUBLIC_GROUP_SHAPE '+JSON.stringify(await publicGroupProbe(steamClient(),key)));return;}
 if(process.argv[2]!=='--collect'||!password||password.length<8||!process.argv[3])throw Error('Missing configuration.');
 const output=process.argv[3],{encryptVault,decryptVault}=await import('../src/crypto.ts');
 let previous=null;
 try{previous=await decryptVault(JSON.parse(await readFile(output,'utf8')),password);}catch(e){if(e.code!=='ENOENT')throw Error('Previous archive unreadable; preserved.');}
 if(previous&&(previous.schemaVersion!==1||previous.platform!=='Steam'))throw Error('Wrong archive format; preserved.');
 const report=await collectArchive([{key,steamid},{key:key2,steamid:steamid2}],{previous});
 if(!report.complete){console.error('STEAM_ARCHIVE_INCOMPLETE '+JSON.stringify(report.accounts.map(a=>({account:a.account,status:a.status}))));process.exitCode=1;return;}
 await mkdir(dirname(output),{recursive:true});
 const artwork=await cacheSteamArtwork(report,previous?.artwork?.cache);
 report.artwork=artwork;
 const {trackSteamDays}=await import('./steam-days.mjs');
 await trackSteamDays(report,previous,password);
 report.history=appendSteamSync(previous,report,process.env.STEAM_SYNC_MECHANISM,process.env.STEAM_SYNC_REQUEST_ID);
 console.log('STEAM_ARTWORK_COVERAGE '+JSON.stringify(artwork.coverage));
 const temp=output+'.tmp';
 await writeFile(temp,JSON.stringify(await encryptVault(report,password,2)),{mode:0o600});
 await rename(temp,output);
 const extras=report.games.filter(g=>g.accountRecords.some(row=>row.recentOnly));
 console.log('STEAM_RECENT_COVERAGE '+JSON.stringify({titles:extras.length,withMinutes:extras.filter(g=>g.minutes>0).length,withAchievements:extras.filter(g=>g.achievements?.total>0&&!g.achievements.stale).length}));
 console.log('STEAM_ARCHIVE_OK '+JSON.stringify({accounts:report.accounts.map(a=>({account:a.account,status:a.status})),archive:'encrypted',groupFields:report.coverage.groups>0?'observed':'not-observed'}));
 console.log('STEAM_PUBLIC_GROUP_SHAPE '+JSON.stringify(await publicGroupProbe(steamClient(),key)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Steam archive failed; existing archive preserved. Raw errors omitted.');process.exitCode=1;});
