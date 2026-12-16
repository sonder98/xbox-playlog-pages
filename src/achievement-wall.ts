import type {Achievement,Game} from './data.ts';
import {completion} from './completion.ts';

export type AchievementWallTile={achievement:Achievement;x:number;y:number;size:number};
export type AchievementWallLayout={cols:number;rows:number;tiles:AchievementWallTile[]};
export type AchievementWallHonor=
 |{state:'incomplete';achievement:Achievement|null;date:string|null}
 |{state:'complete';label:string;date:string|null;spanDays:number|null}
 |{state:'platinum';date:string|null;spanDays:number|null};

const rarity=(achievement:Achievement):number|null=>
 typeof achievement.rarity==='number'&&Number.isFinite(achievement.rarity)&&achievement.rarity>=0&&achievement.rarity<=100
  ?achievement.rarity:null;

export function rankWallAchievements(achievements:readonly Achievement[]):Achievement[]{
 return [...achievements].sort((a,b)=>
  (rarity(a)??101)-(rarity(b)??101)||Number(b.unlocked)-Number(a.unlocked)||a.id.localeCompare(b.id));
}

export function achievementWallRarityScores(achievements:readonly Achievement[]):Map<string,number>{
 const known=rankWallAchievements(achievements).filter(a=>rarity(a)!==null);
 const scores=new Map<string,number>(),confidence=known.length/(known.length+4);
 let start=0;
 while(start<known.length){
  let end=start+1;
  while(end<known.length&&rarity(known[end])===rarity(known[start]))end++;
  const middleRank=(start+end-1)/2;
  const percentile=known.length===1 ? .5 : 1-middleRank/(known.length-1);
  const score=Math.round((.5+(percentile-.5)*confidence)*1e6)/1e6;
  for(let i=start;i<end;i++)scores.set(known[i].id,score);
  start=end;
 }
 return scores;
}

function seedHash(value:string):number{
 let hash=2166136261;
 for(const character of value)hash=Math.imul(hash^character.charCodeAt(0),16777619);
 return hash>>>0;
}

function randomGenerator(seed:number):()=>number{
 let value=seed;
 return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}

const MIN_WALL_RARITY_BOUNDARY_GAP=.3;
const WALL_AREA_SLOPES=[.075,.2,.35,.525] as const;
const WALL_AREA_EXCESS_PENALTY=.75;
const WALL_TIER_DIVERSITY_BONUS=.08;

function meaningfulRarityPairWeight(lower:number,upper:number):number{
 const gap=upper-lower;
 if(gap<15&&!(gap>=.5&&upper>=5*Math.max(.01,lower)))return 0;
 return Math.min(5,Math.max(1,Math.log2(Math.max(1,upper/Math.max(.01,lower)))));
}

export function adaptiveAchievementWallSizes(referenceAchievements:readonly Achievement[]):Map<string,number>{
 const ranked=rankWallAchievements(referenceAchievements).filter(a=>rarity(a)!==null);
 const knownCount=ranked.length,totalCount=referenceAchievements.length;
 const sizes=new Map<string,number>();
 if(!knownCount)return sizes;
 const values=ranked.map(a=>rarity(a)!);
 const boundaries=[0];
 for(let i=1;i<knownCount;i++)if(values[i]-values[i-1]>=MIN_WALL_RARITY_BOUNDARY_GAP)boundaries.push(i);
 boundaries.push(knownCount);
 const maxSize=Math.min(5,Math.max(2,Math.floor(Math.sqrt(Math.max(1,totalCount))/3)+1));
 const maxBands=Math.min(maxSize,boundaries.length-1);
 const loss=Array.from({length:knownCount+1},()=>Array(knownCount+1).fill(0) as number[]);
 for(let end=1;end<=knownCount;end++){
  let added=0;
  for(let start=end-1;start>=0;start--){
   added+=meaningfulRarityPairWeight(values[start],values[end-1]);
   loss[start][end]=loss[start][end-1]+added;
  }
 }
 const pairWeight=loss[0][knownCount];
 const pairDenominator=Math.max(1,pairWeight);
 const areaDenominator=Math.max(1,totalCount);
 let bestScore=Infinity,bestSizes:number[]|null=null;
 for(let bandCount=1;bandCount<=maxBands;bandCount++)for(const areaSlope of WALL_AREA_SLOPES){
  let previous=new Float64Array(knownCount+1);
  previous.fill(Infinity);
  previous[0]=0;
  const parents=Array.from({length:bandCount+1},()=>{
   const parent=new Int32Array(knownCount+1);
   parent.fill(-1);
   return parent;
  });
  for(let band=1;band<=bandCount;band++){
   const size=bandCount-band+1;
   const current=new Float64Array(knownCount+1);
   current.fill(Infinity);
   for(let endIndex=1;endIndex<boundaries.length;endIndex++){
    const end=boundaries[endIndex];
    for(let startIndex=0;startIndex<endIndex;startIndex++){
     const start=boundaries[startIndex];
     if(!Number.isFinite(previous[start]))continue;
     const segmentCount=end-start;
     const score=previous[start]+loss[start][end]*5/pairDenominator+
      areaSlope*(segmentCount*size*size)/areaDenominator;
     if(score<current[end]){
      current[end]=score;
      parents[band][end]=start;
     }
    }
   }
   previous=current;
  }
  if(!Number.isFinite(previous[knownCount]))continue;
  const cuts:number[]=[];
  let end=knownCount;
  for(let band=bandCount;band>=1;band--){
   const start=parents[band][end];
   if(start<0){cuts.length=0;break;}
   cuts.unshift(end);
   end=start;
  }
  if(end!==0||cuts.length!==bandCount)continue;
  let cursor=0,area=totalCount-knownCount,pairLoss=0;
  const candidateSizes=Array<number>(knownCount).fill(1);
  for(let band=0;band<cuts.length;band++){
   const next=cuts[band],size=bandCount-band,count=next-cursor;
   area+=count*size*size;
   pairLoss+=loss[cursor][next];
   for(let i=cursor;i<next;i++)candidateSizes[i]=size;
   cursor=next;
  }
  const areaRatio=area/areaDenominator;
  const score=pairLoss/pairDenominator*5+
   Math.max(0,areaRatio-1.9)*WALL_AREA_EXCESS_PENALTY+
   areaRatio*.075+(maxSize-bandCount)*WALL_TIER_DIVERSITY_BONUS;
  if(score<bestScore){
   bestScore=score;
   bestSizes=candidateSizes;
  }
 }
 const assigned=bestSizes||Array<number>(knownCount).fill(1);
 ranked.forEach((achievement,index)=>sizes.set(achievement.id,assigned[index]??1));
 return sizes;
}

function packAchievementWall(
 achievements:readonly Achievement[],
 sizes:Map<string,number>,
 ratio:number,
 seed:string
):AchievementWallLayout{
 if(!achievements.length)return {cols:1,rows:1,tiles:[]};
 const ranked=rankWallAchievements(achievements);
 if(ranked.length===1){
  const achievement=ranked[0],size=sizes.get(achievement.id)||1;
  return {cols:size,rows:size,tiles:[{achievement,x:0,y:0,size}]};
 }
 const large=ranked.filter(a=>(sizes.get(a.id)||1)>1);
 const small=ranked.filter(a=>(sizes.get(a.id)||1)===1);
 const area=ranked.reduce((sum,a)=>sum+(sizes.get(a.id)||1)**2,0);
 const maxTileSize=Math.max(1,...ranked.map(a=>sizes.get(a.id)||1));
 const preferredCols=Math.max(2,7*Math.sqrt(area/114)*Math.sqrt((16/9)/ratio));
 const minCols=Math.min(32,Math.max(maxTileSize,2,Math.floor(preferredCols*.72)));
 const maxCols=Math.min(32,Math.max(minCols,Math.ceil(preferredCols*1.38)));
 const candidates:Array<{cols:number;rows:number;cost:number}>=[];
 for(let cols=minCols;cols<=maxCols;cols++)for(let extra=0;extra<=3;extra++){
  const rows=Math.ceil(area/cols)+extra;
  const empty=cols*rows-area;
  const cost=empty*2+Math.abs(cols-preferredCols)*.8+
   Math.abs(rows/(cols*ratio)-1)*1.5;
  candidates.push({cols,rows,cost});
 }
 candidates.sort((a,b)=>a.cost-b.cost||a.cols-b.cols||a.rows-b.rows);
 function pack(config:{cols:number;rows:number},round:number,spread:boolean):AchievementWallLayout|null{
  const {cols,rows}=config;
  const random=randomGenerator(seedHash(seed+':'+cols+':'+rows+':'+round));
  const cells=new Uint8Array(cols*rows);
  const placed:Array<{x:number;y:number;size:number}>=[];
  const tiles:AchievementWallTile[]=[];
  let fieldSize=0;
  const nearest=new Float64Array(cols*rows);
  function updateDistances(tile:{x:number;y:number;size:number}){
   for(let y=0;y+fieldSize<=rows;y++){
    const dy=(y+fieldSize/2-tile.y-tile.size/2)/rows;
    for(let x=0;x+fieldSize<=cols;x++){
     const dx=(x+fieldSize/2-tile.x-tile.size/2)/cols;
     const index=y*cols+x;
     nearest[index]=Math.min(nearest[index],dx*dx+dy*dy);
    }
   }
  }
  for(const achievement of large){
   const size=sizes.get(achievement.id)||1;
   if(spread&&fieldSize!==size){
    fieldSize=size;
    nearest.fill(Infinity);
    for(const tile of placed)updateDistances(tile);
   }
   let best:{x:number;y:number}|null=null,quality=-Infinity;
   search:for(let y=0;y+size<=rows;y++)for(let x=0;x+size<=cols;x++){
    let open=true;
    occupied:for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++){
     if(cells[(y+dy)*cols+x+dx]){open=false;break occupied;}
    }
    if(!open)continue;
    if(!spread){best={x,y};break search;}
    const distance=placed.length?Math.sqrt(nearest[y*cols+x]):0;
    const value=distance*.85+random()*.65;
    if(value>quality){quality=value;best={x,y};}
   }
   if(!best)return null;
   for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++)cells[(best.y+dy)*cols+best.x+dx]=1;
   const tile={x:best.x,y:best.y,size};
   placed.push(tile);
   if(spread)updateDistances(tile);
   tiles.push({achievement,...tile});
  }
  const rest=[...small];
  for(let i=rest.length-1;i>0;i--){
   const j=Math.floor(random()*(i+1));
   [rest[i],rest[j]]=[rest[j],rest[i]];
  }
  let cursor=0;
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(!cells[y*cols+x]&&cursor<rest.length){
   tiles.push({achievement:rest[cursor++],x,y,size:1});
  }
  if(cursor!==rest.length||tiles.length!==ranked.length)return null;
  return {cols,rows,tiles};
 }
 const largeWall=large.length>40;
 for(const candidate of candidates.slice(0,largeWall?4:12))for(let round=0;round<(largeWall?2:6);round++){
  const layout=pack(candidate,round,true);
  if(layout)return layout;
 }
 for(const candidate of candidates){
  const layout=pack(candidate,0,false);
  if(layout)return layout;
 }
 const cols=Math.min(32,Math.max(maxTileSize,Math.round(preferredCols)));
 const tiles:AchievementWallTile[]=[];
 let x=0,y=0,rowHeight=0;
 for(const achievement of ranked){
  const size=sizes.get(achievement.id)||1;
  if(x+size>cols){y+=rowHeight;x=0;rowHeight=0;}
  tiles.push({achievement,x,y,size});
  x+=size;
  rowHeight=Math.max(rowHeight,size);
 }
 return {cols,rows:y+rowHeight,tiles};
}

/** Relative rarity is measured against the complete game; production walls use square cells on both platforms. */
export function createAchievementWallLayout(
 achievements:readonly Achievement[],ratio:number,seed:string,referenceAchievements:readonly Achievement[]=achievements
):AchievementWallLayout{
 if(!achievements.length)return {cols:1,rows:1,tiles:[]};
 const artRatio=Number.isFinite(ratio)&&ratio>0?ratio:1;
 const reference=referenceAchievements.length?referenceAchievements:achievements;
 const sizes=adaptiveAchievementWallSizes(reference);
 return packAchievementWall(achievements,sizes,artRatio,seed);
}

export function verifyAchievementWallLayout(layout:AchievementWallLayout,expectedIds?:readonly string[]):boolean{
 if(!Number.isSafeInteger(layout.cols)||!Number.isSafeInteger(layout.rows)||layout.cols<1||layout.rows<1)return false;
 const cells=new Uint8Array(layout.cols*layout.rows),ids=new Set<string>();
 for(const tile of layout.tiles){
  if(!tile.achievement||ids.has(tile.achievement.id)||!Number.isSafeInteger(tile.x)||!Number.isSafeInteger(tile.y)||
   !Number.isSafeInteger(tile.size)||tile.size<1||tile.x<0||tile.y<0||
   tile.x+tile.size>layout.cols||tile.y+tile.size>layout.rows)return false;
  ids.add(tile.achievement.id);
  for(let y=tile.y;y<tile.y+tile.size;y++)for(let x=tile.x;x<tile.x+tile.size;x++){
   const index=y*layout.cols+x;
   if(cells[index])return false;
   cells[index]=1;
  }
 }
 if(expectedIds){
  const expected=new Set(expectedIds);
  if(expected.size!==expectedIds.length||expected.size!==ids.size||expectedIds.some(id=>!ids.has(id)))return false;
 }
 return ids.size===layout.tiles.length;
}

function shanghaiDateParts(timestamp:number){
 return new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'
 }).formatToParts(new Date(timestamp));
}

function shanghaiDate(timestamp:number):string{
 const parts=shanghaiDateParts(timestamp);
 const part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(value=>value.type===type)?.value||'';
 return part('year')+'.'+part('month')+'.'+part('day');
}

function shanghaiDayNumber(timestamp:number):number{
 const parts=shanghaiDateParts(timestamp);
 const part=(type:Intl.DateTimeFormatPartTypes)=>Number(parts.find(value=>value.type===type)?.value||0);
 return Date.UTC(part('year'),part('month')-1,part('day'))/86400000;
}

function achievementDate(value:string|null|undefined):string|null{
 if(!value||!Number.isFinite(Date.parse(value)))return null;
 return shanghaiDate(Date.parse(value));
}

function completionDate(achievements:readonly Achievement[]):string|null{
 if(!achievements.length||achievements.some(a=>!a.unlockedAt||!Number.isFinite(Date.parse(a.unlockedAt))))return null;
 const latest=achievements.reduce((value,a)=>Math.max(value,Date.parse(a.unlockedAt!)),0);
 return shanghaiDate(latest);
}

function achievementSpanDays(achievements:readonly Achievement[]):number|null{
 if(!achievements.length||achievements.some(a=>!a.unlockedAt||!Number.isFinite(Date.parse(a.unlockedAt))))return null;
 const days=achievements.map(a=>shanghaiDayNumber(Date.parse(a.unlockedAt!)));
 return Math.max(1,Math.max(...days)-Math.min(...days));
}

export function achievementWallHonor(game:Game):AchievementWallHonor{
 const achievements=game.achievements||[];
 const unlocked=achievements.filter(a=>a.unlocked);
 const isPlayStation=game.id.startsWith('playstation:');
 const state=completion(game);
 const baseIds=state.base?.achievementIds;
 const baseUnlocked=baseIds?unlocked.filter(a=>baseIds.includes(a.id)):unlocked;

 if(isPlayStation){
  if(state.full&&state.apexVisual){
   return {state:'complete',label:'全奖杯已达成',date:completionDate(unlocked),spanDays:achievementSpanDays(unlocked)};
  }
  const platinum=baseUnlocked.find(a=>a.trophyType==='platinum')||unlocked.find(a=>a.trophyType==='platinum');
  if(platinum){
   const awards=state.base?baseUnlocked:unlocked;
   return {state:'platinum',date:completionDate([platinum]),spanDays:achievementSpanDays(awards)};
  }
  if(state.mythic){
   const hasDlc=!!game.groups?.some(group=>group.kind==='dlc'&&group.total>0);
   const awards=state.base?baseUnlocked:unlocked;
   return {state:'complete',label:hasDlc?'本体奖杯已达成':'全奖杯已达成',date:completionDate(awards),spanDays:achievementSpanDays(awards)};
  }
  if(state.full){
   return {state:'complete',label:'全奖杯已达成',date:completionDate(unlocked),spanDays:achievementSpanDays(unlocked)};
  }
 }else if(state.mythic){
  const awards=state.apexVisual?unlocked:baseIds
   ?baseUnlocked
   :unlocked;
  return {state:'complete',label:state.apexVisual?'全成就已达成':'Mythic已达成',date:completionDate(awards),spanDays:achievementSpanDays(awards)};
 }

 if(state.full){
  return {state:'complete',label:isPlayStation?'全奖杯已达成':'全成就已达成',date:completionDate(unlocked),spanDays:achievementSpanDays(unlocked)};
 }
 const ranked=rankWallAchievements(unlocked);
 const rare=ranked.find(a=>rarity(a)!==null)||ranked[0]||null;
 return {state:'incomplete',achievement:rare,date:achievementDate(rare?.unlockedAt)};
}
