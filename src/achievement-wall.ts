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

const MIN_RARITY_GAP_FOR_SIZE_STEP=15;

function achievementWallAssignedSizes(promotedCount:number,counts:readonly number[]):number[]{
 const sizes:number[]=[];
 for(let size=5;size>=2;size--)for(let count=0;count<(counts[size]||0);count++)sizes.push(size);
 while(sizes.length<promotedCount)sizes.push(1);
 return sizes;
}

function hasDistinctRaritySizeSteps(promoted:readonly Achievement[],sizes:readonly number[]):boolean{
 for(let i=1;i<promoted.length;i++){
  const current=rarity(promoted[i]);
  for(let j=0;j<i;j++){
   const previous=rarity(promoted[j]);
   if(previous!==null&&current!==null&&current-previous>=MIN_RARITY_GAP_FOR_SIZE_STEP&&sizes[j]>=2&&sizes[i]>=sizes[j])return false;
  }
 }
 return true;
}

function achievementWallSizeTargets(promoted:readonly Achievement[],maxSize:number):number[]{
 const target=Array(6).fill(0) as number[];
 if(maxSize>=5&&promoted.length>=10){
  target[5]=2;target[4]=2;target[3]=2;target[2]=promoted.length-6;
 }else if(maxSize>=4&&promoted.length>=8){
  target[4]=2;target[3]=2;target[2]=promoted.length-4;
 }else if(maxSize>=3&&promoted.length>=5){
  target[3]=2;target[2]=promoted.length-2;
 }else{
  target[2]=promoted.length;
 }
 const sizes=achievementWallAssignedSizes(promoted.length,target);
 for(let i=1;i<sizes.length;i++){
  const current=rarity(promoted[i]);
  sizes[i]=Math.min(sizes[i],sizes[i-1]);
  for(let j=0;j<i;j++){
   const previous=rarity(promoted[j]);
   if(previous===null||current===null||current-previous<MIN_RARITY_GAP_FOR_SIZE_STEP||sizes[i]<sizes[j])continue;
   if(sizes[j]<maxSize){
    const nextSize=sizes[j]+1;
    for(let k=0;k<=j;k++)sizes[k]=Math.max(sizes[k],nextSize);
   }else if(sizes[i]>1){
    sizes[i]=Math.min(sizes[i],sizes[j]-1);
   }
  }
 }
 target.fill(0);
 for(const size of sizes)if(size>=2)target[size]++;
 return target;
}

/** Relative rarity is measured against the complete game; Xbox artwork occupies 16:9 cells and PS artwork square cells. */
export function createAchievementWallLayout(
 achievements:readonly Achievement[],ratio:number,seed:string,referenceAchievements:readonly Achievement[]=achievements
):AchievementWallLayout{
 const n=achievements.length,rank=rankWallAchievements(achievements);
 if(!n)return {cols:1,rows:1,tiles:[]};
 const artRatio=Number.isFinite(ratio)&&ratio>0?ratio:1;
 const relative=achievementWallRarityScores(referenceAchievements);
 const relativeFor=(achievement:Achievement)=>relative.get(achievement.id)??.5;
 const visualPriority=(achievement:Achievement)=>rarity(achievement)===null?-1:relativeFor(achievement);
 const priorityRank=[...rank].sort((a,b)=>
  visualPriority(b)-visualPriority(a)||relativeFor(b)-relativeFor(a)||
  Number(b.unlocked)-Number(a.unlocked)||a.id.localeCompare(b.id));
 const knownCount=rank.filter(a=>rarity(a)!==null).length;
 const targetHeight=Math.min(1.16,Math.max(.72,.62+n/260));
 const boost=1.35+.55*Math.exp(-n/65);
 const preferredCols=Math.max(2,Math.sqrt(n*boost/(artRatio*targetHeight)));
 const maxCols=Math.min(n+3,Math.max(4,Math.ceil(preferredCols*1.38)),32);
 const minCols=Math.max(1,Math.floor(preferredCols*.72));
 const limit=Math.min(knownCount,Math.ceil(n*.25),Math.round(5+n*.025));
 const promoted=priorityRank.filter(a=>rarity(a)!==null).slice(0,limit);
 const promotedIds=new Set(promoted.map(a=>a.id));
 const layoutRank=[...promoted,...priorityRank.filter(a=>!promotedIds.has(a.id))];
 const candidates:Array<{cols:number;rows:number;counts:number[];score:number}>=[];
 for(let cols=minCols;cols<=maxCols;cols++){
  const maxSize=Math.min(5,Math.floor(cols/2),Math.max(2,Math.floor(Math.sqrt(n)/3)+1));
  const target=achievementWallSizeTargets(promoted,maxSize);
  const minRows=Math.max(1,Math.ceil(n/cols));
  const maxRows=Math.max(minRows,Math.min(Math.ceil(n*2.8/cols),Math.ceil(cols*artRatio*1.7)+3));
  function push(rows:number,counts:number[]){
   const promotedCount=counts.reduce((sum,value)=>sum+value,0);
   const minimumPromotedCount=target.reduce((sum,value)=>sum+value,0);
   if(promotedCount<minimumPromotedCount||promotedCount>n||promotedCount>Math.max(1,Math.ceil(n*.27))||promotedCount>knownCount)return;
   if(!hasDistinctRaritySizeSteps(priorityRank.slice(0,promotedCount),achievementWallAssignedSizes(promotedCount,counts)))return;
   const visual=rows/(cols*artRatio);
   let error=0;
   let missingTiers=0;
   for(let size=2;size<=5;size++){
    error+=Math.abs(counts[size]-target[size])*(size===2?1:1.4);
    if(target[size]>0&&counts[size]===0)missingTiers++;
   }
   const score=Math.abs(Math.log(visual/targetHeight))*3+
    error/Math.max(2,limit)*1.4+
    missingTiers*1.2+
    Math.abs(cols*rows/n-boost)*.8+
    Math.abs(cols-preferredCols)/Math.max(2,preferredCols)*.28;
   candidates.push({cols,rows,counts:counts.slice(),score});
  }
  for(let rows=minRows;rows<=maxRows;rows++){
   const extra=cols*rows-n,counts=Array(6).fill(0) as number[];
   function choose(size:number,left:number,used:number){
    if(size===2){
     if(left%3===0&&left>=0&&maxSize>=2){counts[2]=left/3;push(rows,counts);}
     else if(left===0){counts[2]=0;push(rows,counts);}
     return;
    }
    const bound=size>maxSize||size>rows?0:Math.min(
     Math.floor(left/(size*size-1)),
     Math.max(0,target[size]+(size===3||size===2?3:1))
    );
    for(let count=0;count<=bound;count++){
     if(used+count>Math.ceil(n*.27))break;
     counts[size]=count;
     choose(size-1,left-count*(size*size-1),used+count);
    }
    counts[size]=0;
   }
   choose(5,extra,0);
  }
 }
 candidates.sort((a,b)=>a.score-b.score||a.cols-b.cols||a.rows-b.rows);
 function pack(config:{cols:number;rows:number;counts:number[]},round:number):AchievementWallLayout|null{
  const cols=config.cols,rows=config.rows;
  const random=randomGenerator(seedHash(seed+':'+cols+':'+rows+':'+round));
  const cells=new Uint8Array(cols*rows);
  const large:Array<{x:number;y:number;size:number;achievement:Achievement}>=[];
  const remaining=[...layoutRank];
  const canPlace=(x:number,y:number,size:number)=>{
   for(let row=0;row<size;row++)for(let col=0;col<size;col++)
    if(cells[(y+row)*cols+x+col])return false;
   return true;
  };
  const place=(x:number,y:number,size:number)=>{
   for(let row=0;row<size;row++)for(let col=0;col<size;col++)cells[(y+row)*cols+x+col]=1;
  };
  for(let size=5;size>=2;size--)for(let count=0;count<config.counts[size];count++){
   const award=remaining.shift();
   if(!award)return null;
   let best:{x:number;y:number;size:number}|null=null,score=-Infinity;
   for(let y=0;y+size<=rows;y++)for(let x=0;x+size<=cols;x++)if(canPlace(x,y,size)){
    const distance=large.length?Math.min(...large.map(tile=>
     Math.hypot((x+size/2-tile.x-tile.size/2)/cols,(y+size/2-tile.y-tile.size/2)/rows)
    )):0;
    const value=random()*.65+distance*.85;
    if(value>score){score=value;best={x,y,size};}
   }
   if(!best)return null;
   place(best.x,best.y,size);
   large.push({...best,achievement:award});
  }
  const rest=remaining;
  for(let i=rest.length-1;i>0;i--){
   const j=Math.floor(random()*(i+1));
   [rest[i],rest[j]]=[rest[j],rest[i]];
  }
  const tiles:AchievementWallTile[]=large.map(tile=>({...tile}));
  let cursor=0;
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(!cells[y*cols+x]){
   tiles.push({x,y,size:1,achievement:rest[cursor++]});
  }
  if(cursor!==rest.length||tiles.length!==n)return null;
  return {cols,rows,tiles};
 }
 for(const candidate of candidates.slice(0,100))for(let round=0;round<6;round++){
  const layout=pack(candidate,round);
  if(layout)return layout;
 }
 let cols=1;
 for(let candidate=1;candidate<=n;candidate++){
  if(n%candidate===0&&Math.abs(candidate-preferredCols)<Math.abs(cols-preferredCols))cols=candidate;
 }
 return {cols,rows:n/cols,tiles:layoutRank.map((achievement,index)=>({
  achievement,x:index%cols,y:Math.floor(index/cols),size:1
 }))};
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
 if(!cells.every(value=>value===1))return false;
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
