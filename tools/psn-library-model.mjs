const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const shanghaiDay=value=>new Date(Date.parse(value)+8*3600_000).toISOString().slice(0,10);
const cleanName=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[®™©]/g,'').replace(/\s+trophy\s+set$/i,'').replace(/[^\p{L}\p{N}]+/gu,'');
const trophyPlatform=title=>String(title?.trophyTitlePlatform||'').toUpperCase();
const matchesPlatform=(title,category)=>category==='ps4_game'?/\bPS4\b/.test(trophyPlatform(title)): /\bPS5\b/.test(trophyPlatform(title));
const count=value=>Number.isSafeInteger(value)&&value>=0?value:0;
const safeIso=value=>validDate(value)?new Date(value).toISOString():null;
const groupKind=id=>id==='default'?'base':'dlc';
const trophyKey=(group,id)=>String(group||'default')+':'+String(id);
const idFor=titleId=>'playstation:title:'+titleId;
function clone(value){return value==null?value:structuredClone(value);}
function addDaily(activity,date,minutes){
 const existing=activity.find(item=>item.date===date);
 if(existing){existing.minutes=Math.round((existing.minutes+minutes)*10)/10;existing.approximate=true;}
 else activity.push({date,minutes:Math.round(minutes*10)/10,approximate:true});
}
function dailySample(game,previous,at,seconds,coverage){
 const activity=Array.isArray(previous?.dailyActivity)?clone(previous.dailyActivity).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Number.isFinite(x.minutes)&&x.minutes>=0):[];
 const old=previous?.playtimeSample;
 if(old&&validDate(old.at)&&Number.isFinite(old.highWaterSeconds)&&old.highWaterSeconds>=0){
  const date=shanghaiDay(old.at);coverage.add(date);
  const high=Math.max(old.highWaterSeconds,seconds),delta=Math.max(0,seconds-old.highWaterSeconds);
  if(delta>0)addDaily(activity,date,delta/60);
  else if(!activity.some(x=>x.date===date))addDaily(activity,date,0);
  return {dailyActivity:activity.sort((a,b)=>a.date.localeCompare(b.date)),playtimeSample:{at,seconds,highWaterSeconds:high}};
 }
 return {dailyActivity:activity.sort((a,b)=>a.date.localeCompare(b.date)),playtimeSample:{at,seconds,highWaterSeconds:seconds}};
}
function makeTrophyData(details){
 if(!details||!Array.isArray(details.definitions)||!details.definitions.length)return null;
 const earned=new Map((details.earned||[]).map(row=>[trophyKey(row.trophyGroupId,row.trophyId),row]));
 const earnedById=new Map((details.earned||[]).map(row=>[String(row.trophyId),row]));
 const groupRows=Array.isArray(details.groups)?details.groups:[];
 const groupNames=new Map(groupRows.map(row=>[String(row.trophyGroupId||'default'),String(row.trophyGroupName||row.trophyGroupId||'')]));
 const byGroup=new Map();
 for(const row of details.definitions){
  const groupId=String(row.trophyGroupId||'default');
  if(!byGroup.has(groupId))byGroup.set(groupId,[]);
  const status=earned.get(trophyKey(groupId,row.trophyId))||earned.get(trophyKey('default',row.trophyId))||earnedById.get(String(row.trophyId));
  const unlocked=status?.earned===true;
  const hidden=row.trophyHidden===true&&!unlocked;
  const id=String(row.trophyId);
  byGroup.get(groupId).push({
   id:details.npCommunicationId+':'+groupId+':'+id,
   name:hidden?'隐藏奖杯':String(row.trophyName||'未命名奖杯').slice(0,300),
   description:hidden?'':String(row.trophyDetail||'').slice(0,1200),
   image:typeof row.trophyIconUrl==='string'?row.trophyIconUrl:'',
   unlocked,
   unlockedAt:unlocked?safeIso(status?.earnedDateTime):null,
   rarity:null,
   points:0
  });
 }
 const groups=[];
 for(const [groupId,items] of byGroup){
  if(!items.length)continue;
  groups.push({id:details.npCommunicationId+':'+groupId,name:groupNames.get(groupId)|| (groupId==='default'?'本体奖杯':'追加内容'),kind:groupKind(groupId),achievementIds:items.map(x=>x.id),total:items.length,earned:items.filter(x=>x.unlocked).length});
 }
 const achievements=[...byGroup.values()].flat();
 if(groups.filter(g=>g.kind==='base').length!==1||groups.reduce((sum,g)=>sum+g.total,0)!==achievements.length)return null;
 return {achievements,groups,total:achievements.length,earned:achievements.filter(x=>x.unlocked).length,groupStatus:'verified',trophySetVersion:details.trophySetVersion,npCommunicationId:details.npCommunicationId};
}
function matchTrophyTitle(game,titles){
 const names=new Set([cleanName(game.name),cleanName(game.originalName)].filter(Boolean));
 const matches=titles.filter(title=>names.has(cleanName(title.trophyTitleName))&&matchesPlatform(title,game.category));
 return matches.length===1?{title:matches[0],ambiguous:false}:{title:null,ambiguous:matches.length>1};
}
export async function buildPlayStationLibrary({games,trophyTitles,previous=null,fetchedAt=new Date().toISOString(),fetchTitleDetails,mechanism='schedule'}){
 if(!Array.isArray(games)||!games.length)throw new Error('PSN 游戏列表为空，停止更新以保护已有数据。');
 const oldById=new Map((previous?.games||[]).map(game=>[game.titleId,game]));
 const trophyIndex=new Map((trophyTitles||[]).filter(x=>x&&!x.hiddenFlag).map(x=>[x.npCommunicationId,x]));
 const coverage=new Set(Array.isArray(previous?.coverageDates)?previous.coverageDates:[]);
 const detailCache=new Map(),output=[];
 let trophyDetailsFetched=0,ambiguousTrophyMatches=0,unmatchedTrophyGames=0;
 for(const source of games){
  const titleId=String(source.titleId||'');
  if(!titleId||!source.name)continue;
  const previousGame=oldById.get(titleId);
  const match=matchTrophyTitle(source,trophyTitles||[]);
  let trophyData=null,trophyMeta=null;
  if(match.ambiguous)ambiguousTrophyMatches++;
  if(match.title){
   const title=match.title,oldTrophy=previousGame?.trophy;
   const unchanged=oldTrophy?.npCommunicationId===title.npCommunicationId&&oldTrophy?.trophySetVersion===String(title.trophySetVersion||'')&&Array.isArray(previousGame?.achievements)&&previousGame.achievements.length>0;
   if(unchanged){trophyData={achievements:previousGame.achievements,groups:previousGame.groups,total:previousGame.total,earned:previousGame.earned,groupStatus:previousGame.groupStatus};trophyMeta=oldTrophy;}
   else if(typeof fetchTitleDetails==='function'){
    try{
     let details=detailCache.get(title.npCommunicationId);
     if(!details){details=await fetchTitleDetails(title);detailCache.set(title.npCommunicationId,details);trophyDetailsFetched++;}
     trophyData=makeTrophyData(details);trophyMeta={npCommunicationId:title.npCommunicationId,trophySetVersion:String(title.trophySetVersion||''),trophyTitleName:title.trophyTitleName||'',platform:title.trophyTitlePlatform||''};
    }catch(error){
     if(unchanged) trophyData={achievements:previousGame.achievements,groups:previousGame.groups,total:previousGame.total,earned:previousGame.earned,groupStatus:previousGame.groupStatus};
     else if(previousGame?.trophy?.npCommunicationId===title.npCommunicationId&&Array.isArray(previousGame.achievements)) {
      trophyData={achievements:previousGame.achievements,groups:previousGame.groups,total:previousGame.total,earned:previousGame.earned,groupStatus:previousGame.groupStatus};
      trophyMeta=previousGame.trophy;
     } else throw error;
    }
   }
  }else{
   unmatchedTrophyGames++;
   if(previousGame?.trophy&&Array.isArray(previousGame.achievements)&&previousGame.achievements.length){
    trophyData={achievements:previousGame.achievements,groups:previousGame.groups,total:previousGame.total,earned:previousGame.earned,groupStatus:previousGame.groupStatus};
    trophyMeta=previousGame.trophy;
   }
  }
  const at=new Date(fetchedAt).toISOString(),seconds=Math.max(0,count(source.seconds)),daily=dailySample(source,previousGame,at,seconds,coverage);
  const minutes=Math.round(seconds/60*10)/10;
  output.push({
   titleId,id:idFor(titleId),name:String(source.name).slice(0,300),originalName:String(source.originalName||source.name).slice(0,300),
   category:source.category,devices:[source.category==='ps5_native_game'?'PS5':'PS4'],
   minutes,seconds,playCount:count(source.playCount),
   firstPlayed:validDate(source.firstPlayedDateTime)?new Date(source.firstPlayedDateTime).toISOString():null,
   lastPlayed:validDate(source.lastPlayedDateTime)?new Date(source.lastPlayedDateTime).toISOString():null,
   imageUrl:source.localizedImageUrl||source.imageUrl||'',
   trophyTitleIconUrl:match.title?.trophyTitleIconUrl||previousGame?.trophyTitleIconUrl||'',
   conceptId:source.conceptId||null,conceptName:source.conceptName||null,
   conceptImages:Array.isArray(source.conceptImages)?source.conceptImages:[],
   dailyActivity:daily.dailyActivity,playtimeSample:daily.playtimeSample,
   ...(trophyData?{achievements:trophyData.achievements,groups:trophyData.groups,total:trophyData.total,earned:trophyData.earned,groupStatus:trophyData.groupStatus,trophy:trophyMeta}: {total:0,earned:0,groupStatus:'unavailable'}),
   ...(match.ambiguous?{trophyMatch:'ambiguous'}:{})
  });
 }
 if(!output.length)throw new Error('PSN 游戏记录无法规范化，停止发布。');
 const previousHistory=Array.isArray(previous?.syncHistory)?previous.syncHistory:[];
 const totalMinutes=output.reduce((sum,game)=>sum+game.minutes,0);
 const syncHistory=[{at:fetchedAt,games:output.length,minutes:Math.round(totalMinutes),mechanism},...previousHistory].slice(0,40);
 return {
  schemaVersion:1,platform:'PlayStation',fetchedAt,accountHash:previous?.accountHash||null,
  games:output.sort((a,b)=>String(b.lastPlayed||'').localeCompare(String(a.lastPlayed||''))||a.name.localeCompare(b.name)),
  coverageDates:[...coverage].filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort(),
  syncHistory,
  diagnostics:{trophyDetailsFetched,ambiguousTrophyMatches,unmatchedTrophyGames}
 };
}
