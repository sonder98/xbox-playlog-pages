import type {Achievement,Game} from './data.ts';
import {completion} from './completion.ts';

export type AchievementWallTile={achievement:Achievement;x:number;y:number;size:number;span?:number};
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

const wallSizeCache=new WeakMap<readonly Achievement[],Map<string,number>>();
const wallLayoutCache=new WeakMap<readonly Achievement[],WeakMap<readonly Achievement[],Map<string,AchievementWallLayout>>>();
const WALL_DENSITY=38;

// A bounded exact-fill search mixes square sizes across the wall rather than sorting rows by size.
function mixedSquareMosaic(ranked:readonly Achievement[],sizes:Map<string,number>,ratio:number,seed:string):AchievementWallLayout|null{
 const n=ranked.length,nominal=ranked.map(a=>sizes.get(a.id)||1);
 const min=nominal[n-1],max=nominal[0];
 if(n<8||min!==1||max===1)return null;
 const area=nominal.reduce((a,b)=>a+b*b,0),target=Math.max(.45,n/WALL_DENSITY)*ratio;
 const counts=Array.from({length:max+1},(_,s)=>nominal.filter(x=>x===s).length);
 const cuts=Array.from({length:max+1},(_,s)=>nominal.filter(x=>x>=s).length);
 const preferred=Math.sqrt(area/target),options:{cols:number;rows:number;counts:number[];score:number}[]=[];
 const budget=Math.min(5,Math.max(2,Math.ceil(n*.045)));
 for(let cols=Math.max(max,Math.floor(preferred)-3);cols<=Math.min(32,Math.ceil(preferred)+3);cols++){
  for(let rows=Math.max(max,Math.ceil(cols*target*.851));rows<=Math.floor(cols*target*1.149);rows++){
   const extra=cols*rows-n;
   if(extra<0||Math.abs(cols*rows/area-1)>.2)continue;
   const c=Array(max+1).fill(0);
   function search(s:number,left:number,used:number){
    if(s===2){
     if(left<0||left%3!==0)return;
     c[2]=left/3;c[1]=n-used-c[2];
     if(c[1]<1||c[2]<0)return;
     let boundary=0,delta=0;
     for(let k=max;k>=2;k--){
      boundary+=c[k];
      const diff=Math.abs(boundary-cuts[k]);
      if(diff>budget||(!c[k]&&counts[k]>0))return;
      delta+=diff;
      if(counts[k]&&diff>Math.max(1,Math.ceil(counts[k]*.25)))return;
     }
     const score=delta/Math.max(1,n)*6+Math.abs(Math.log(rows/cols/target))*5+
      Math.abs(Math.log(cols*rows/area))*.4;
     options.push({cols,rows,counts:c.slice(),score});
     return;
    }
    const weight=s*s-1,original=counts[s];
    for(let k=Math.max(original?1:0,original-budget);k<=Math.min(n-used,original+budget,Math.floor(left/weight));k++){
     c[s]=k;search(s-1,left-k*weight,used+k);
    }
   }
   search(max,extra,0);
  }
 }
 options.sort((a,b)=>a.score-b.score||a.cols-b.cols||a.rows-b.rows);
 for(const option of options.slice(0,n>100?8:24)){
  const {cols,rows,counts}=option;
  const actual:number[]=[];
  for(let s=max;s>=1;s--)for(let i=0;i<counts[s];i++)actual.push(s);
  let valid=true;
  for(let i=0;i<n&&valid;i++){
   if(actual[i]===nominal[i])continue;
   const a=rarity(ranked[i]);if(a===null)continue;
   for(let j=0;j<n;j++){
    if(i===j||actual[i]!==actual[j]||nominal[i]===nominal[j])continue;
    const b=rarity(ranked[j]);if(b===null)continue;
    const lo=Math.min(a,b),hi=Math.max(a,b);
    if(hi-lo>=15&&hi>=5*Math.max(.01,lo)){valid=false;break;}
   }
  }
  if(!valid)continue;
  for(let round=0;round<(n>100?2:3);round++){
   const rng=randomGenerator(seedHash(seed+':mixed:'+cols+':'+rows+':'+round));
   const masks=new Uint32Array(rows),tiles:AchievementWallTile[]=[];
   const nearest=new Float64Array(cols*rows);
   let fieldSide=0,cursor=0,failed=false;
   function update(t:AchievementWallTile){
    const span=t.span??t.size;
    for(let y=0;y+fieldSide<=rows;y++){
     const dy=(y+fieldSide/2-t.y-span/2)/rows;
     for(let x=0;x+fieldSide<=cols;x++){
      const dx=(x+fieldSide/2-t.x-span/2)/cols,k=y*cols+x;
      nearest[k]=Math.min(nearest[k],dx*dx+dy*dy);
     }
    }
   }
   for(;cursor<n&&actual[cursor]>1;cursor++){
    const side=actual[cursor],shape=(2**side-1)>>>0;
    if(fieldSide!==side){fieldSide=side;nearest.fill(1);for(const t of tiles)update(t);}
    let bx=-1,by=-1,best=-Infinity;
    for(let y=0;y+side<=rows;y++)for(let x=0;x+side<=cols;x++){
     const mask=(shape<<x)>>>0;
     let open=true;
     for(let k=0;k<side;k++)if(masks[y+k]&mask){open=false;break;}
     if(!open)continue;
     const cy=(y+side/2)/rows;
     const score=Math.sqrt(nearest[y*cols+x])*(round===0?1.5:round===1?.5:.2)+rng()*.7+
      (round===2?(1-cy)*.9:0);
     if(score>best){best=score;bx=x;by=y;}
    }
    if(bx<0){failed=true;break;}
    const mask=(shape<<bx)>>>0;
    for(let k=0;k<side;k++)masks[by+k]|=mask;
    const tile={achievement:ranked[cursor],x:bx,y:by,size:nominal[cursor],span:side};
    tiles.push(tile);update(tile);
   }
   if(failed)continue;
   const remaining=ranked.slice(cursor);
   for(let i=remaining.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[remaining[i],remaining[j]]=[remaining[j],remaining[i]];}
   let k=0;
   for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(!(masks[y]&(1<<x))){
    const achievement=remaining[k++];
    tiles.push({achievement,x,y,size:sizes.get(achievement.id)||1,span:1});
   }
   if(k!==remaining.length)continue;
   const big=tiles.filter(t=>(t.span??t.size)>1);
   if(big.length>=4){
    const ys=big.map(t=>(t.y+(t.span??t.size)/2)/rows);
    if(Math.max(...ys)-Math.min(...ys)<.38)continue;
   }
   return {cols,rows,tiles:tiles.sort((a,b)=>a.y-b.y||a.x-b.x)};
  }
 }
 return null;
}

// Exchange equal-area square regions. All coordinates remain covered, with no changes to tile sizes.
function scatterSquareRegions(layout:AchievementWallLayout,seed:string):AchievementWallLayout{
 const tiles=layout.tiles.map(t=>({...t}));
 const span=(t:AchievementWallTile)=>t.span??t.size;
 const key=(x:number,y:number)=>Math.round(x*1e6)+':'+Math.round(y*1e6);
 const rng=randomGenerator(seedHash(seed+':scatter'));
 let changes=0;
 const smallest=Math.min(...tiles.map(span));
 const candidates=tiles.filter(t=>span(t)>smallest+1e-6).sort((a,b)=>span(b)-span(a));
 const moved=new Set<AchievementWallTile>();
 for(const large of candidates){
  if(changes>=Math.min(12,Math.ceil(tiles.length/6)))break;
  if(moved.has(large))continue;
  const side=span(large),index=new Map(tiles.map(t=>[key(t.x,t.y),t]));
  let chosen:AchievementWallTile[]|null=null,score=0;
  for(const small of tiles){
   const unit=span(small),count=Math.round(side/unit);
   if(count<2||count>4||Math.abs(count*unit-side)>1e-6||moved.has(small))continue;
   const block:AchievementWallTile[]=[];
   for(let y=0;y<count;y++)for(let x=0;x<count;x++){
    const t=index.get(key(small.x+x*unit,small.y+y*unit));
    if(t&&Math.abs(span(t)-unit)<1e-6&&!moved.has(t))block.push(t);
   }
   if(block.length!==count*count)continue;
   const distance=Math.abs(small.y-large.y)/layout.rows;
   if(distance<.18)continue;
   const quality=distance+rng()*.25;
   if(quality>score){score=quality;chosen=block;}
  }
  if(!chosen)continue;
  const x=chosen[0].x,y=chosen[0].y,dx=large.x-x,dy=large.y-y;
  for(const t of chosen){t.x=Math.max(0,t.x+dx);t.y=Math.max(0,t.y+dy);moved.add(t);}
  large.x=x;large.y=y;moved.add(large);changes++;
 }
 return changes?{...layout,tiles:tiles.sort((a,b)=>a.y-b.y||a.x-b.x)}:layout;
}

function interleaveWallRows<T extends {span:number}>(rows:T[],seed:string):T[]{
 const rng=randomGenerator(seedHash(seed+':rows'));
 const groups=new Map<number,T[]>();
 for(const row of rows){const group=groups.get(row.span)||[];group.push(row);groups.set(row.span,group);}
 const queues=[...groups.values()].map(items=>({items,total:items.length,offset:rng()}));
 const result:T[]=[];
 let last:number|undefined;
 while(result.length<rows.length){
  const available=queues.filter(q=>q.items.length),other=available.filter(q=>q.items[0].span!==last);
  const choices=other.length?other:available;
  choices.sort((a,b)=>b.items.length/b.total-a.items.length/a.total||b.offset-a.offset);
  const row=choices[0].items.shift()!;result.push(row);last=row.span;
 }
 return result;
}

function mosaicRows<T extends {span:number;awards:Achievement[]}>(lines:T[],cols:number,sizes:Map<string,number>,seed:string):AchievementWallLayout{
 function build(rows:T[]):AchievementWallLayout{
  let y=0;
  const tiles:AchievementWallTile[]=[];
  for(const {awards,span} of rows){
   awards.forEach((achievement,x)=>tiles.push({achievement,x:x*span,y,size:sizes.get(achievement.id)||1,span}));
   y+=span;
  }
  return {cols,rows:y,tiles};
 }
 const original=build(lines);
 const scattered=scatterSquareRegions(original,seed);
 if(scattered!==original)return scattered;
 return scatterSquareRegions(build(interleaveWallRows(lines,seed)),seed);
}

function packAchievementWall(achievements:readonly Achievement[],sizes:Map<string,number>,ratio:number,seed:string):AchievementWallLayout{
 const ranked=rankWallAchievements(achievements);
 if(!ranked.length)return {cols:1,rows:1,tiles:[]};
 const nominal=(a:Achievement)=>sizes.get(a.id)||1;
 if(ranked.length===1){
  const achievement=ranked[0],size=nominal(achievement);
  return {cols:size,rows:size,tiles:[{achievement,x:0,y:0,size}]};
 }
 const mosaic=mixedSquareMosaic(ranked,sizes,ratio,seed);
 if(mosaic)return mosaic;
 const area=ranked.reduce((sum,a)=>sum+nominal(a)**2,0);
 const minSize=Math.min(...ranked.map(nominal)),maxSize=Math.max(...ranked.map(nominal));
 const large=ranked.filter(a=>nominal(a)>minSize);
 const small=ranked.filter(a=>nominal(a)===minSize);
 const unit=ranked.every(a=>nominal(a)%minSize===0)?minSize:1;
 const big=unit===minSize?large:ranked.filter(a=>nominal(a)>1);
 const rest=unit===minSize?small:ranked.filter(a=>nominal(a)===1);
 const bigArea=big.reduce((sum,a)=>sum+(nominal(a)/unit)**2,0);
 const cellArea=area/(unit*unit);
 const targetHeight=Math.max(.45,ranked.length/WALL_DENSITY);
 const targetCols=Math.sqrt(cellArea/(ratio*targetHeight));
 const minCols=Math.max(2,Math.ceil(maxSize/unit));
 const preferred=Math.max(minCols,Math.min(32,Math.round(targetCols)));
 const columns=Array.from({length:Math.max(0,32-minCols+1)},(_,i)=>i+minCols)
  .sort((a,b)=>Math.abs(a-preferred)-Math.abs(b-preferred)||a-b);
 const random=randomGenerator(seedHash(seed));
 const shuffled=[...rest];
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
 type Placement={achievement:Achievement;x:number;y:number;side:number};
 function place(cols:number,limit:number,spread:boolean):{tiles:Placement[];masks:Uint32Array;bottom:number}|null{
  const masks=new Uint32Array(limit);
  const tiles:Placement[]=[];
  let bottom=0;
  const rng=randomGenerator(seedHash(seed+':'+cols+':'+limit));
  const distance=new Float64Array(cols*limit);
  let fieldSide=0;
  function update(p:Placement){
   for(let y=0;y+fieldSide<=limit;y++){
    const dy=(y+fieldSide/2-p.y-p.side/2)/limit;
    for(let x=0;x+fieldSide<=cols;x++){
     const dx=(x+fieldSide/2-p.x-p.side/2)/cols,i=y*cols+x;
     distance[i]=Math.min(distance[i],dx*dx+dy*dy);
    }
   }
  }
  for(const achievement of big){
   const side=nominal(achievement)/unit,shape=(2**side-1)>>>0;
   if(spread&&fieldSide!==side){
    fieldSide=side;distance.fill(Infinity);
    for(const tile of tiles)update(tile);
   }
   let bestX=-1,bestY=-1,quality=-Infinity;
   search:for(let y=0;y+side<=limit;y++)for(let x=0;x+side<=cols;x++){
    const mask=(shape<<x)>>>0;
    let open=true;
    for(let dy=0;dy<side;dy++)if((masks[y+dy]&mask)!==0){open=false;break;}
    if(!open)continue;
    if(!spread){bestX=x;bestY=y;break search;}
    const score=(tiles.length?Math.sqrt(distance[y*cols+x]):0)*.85+rng()*.65;
    if(score>quality){quality=score;bestX=x;bestY=y;}
   }
   if(bestX<0)return null;
   const mask=(shape<<bestX)>>>0;
   for(let dy=0;dy<side;dy++)masks[bestY+dy]|=mask;
   const tile={achievement,x:bestX,y:bestY,side};tiles.push(tile);
   if(spread)update(tile);
   bottom=Math.max(bottom,bestY+side);
  }
  return {tiles,masks,bottom};
 }
 type Candidate={cols:number;top:number;counts:number[];rows:number;score:number;compact:NonNullable<ReturnType<typeof place>>};
 let best:Candidate|null=null;
 for(const cols of columns){
  const limit=Math.floor(cellArea/cols);
  if(limit<Math.ceil(maxSize/unit)&&big.length)continue;
  const compact=place(cols,limit,false);
  if(!compact)continue;
  for(let top=compact.bottom;top<=limit;top++){
   const holes=top*cols-bigArea,left=rest.length-holes;
   if(left<0)break;
   if(left===0){
    if(top===0)continue;
    const score=Math.abs(Math.log(top/(cols*ratio*targetHeight)))*6;
    if(!best||score<best.score)best={cols,top,counts:[],rows:top,score,compact};
    continue;
   }
   const desiredRows=Math.max(1,Math.round(left/cols));
   for(let countRows=Math.max(1,desiredRows-1);countRows<=Math.min(left,desiredRows+1);countRows++){
    const counts=Array.from({length:countRows},(_,i)=>Math.floor(left/countRows)+Number(i<left%countRows));
    const spans=counts.map(count=>cols/count);
    if(big.length&&Math.max(...spans)>Math.min(...big.map(a=>nominal(a)/unit))-.001)continue;
    const rows=top+spans.reduce((sum,span)=>sum+span,0);
    const distortion=spans.reduce((sum,span,i)=>sum+counts[i]*Math.abs(Math.log(span)),0)/ranked.length;
    const worst=Math.max(...spans.map(span=>Math.abs(Math.log(span))));
    const score=Math.abs(Math.log(rows/(cols*ratio*targetHeight)))*6+distortion*2+worst*.8+
     (big.length?left/ranked.length*.22:0);
    if(!best||score<best.score)best={cols,top,counts,rows,score,compact};
   }
  }
  // The closest widths already cover the target density; broader widths are only needed if none work.
  if(best&&Math.abs(cols-preferred)>=3)break;
 }
 if(!best||Math.abs(best.rows/(best.cols*ratio*targetHeight)-1)>.07){
  type Band={tier:number;awards:Achievement[]};
  type BandRows={band:Band;counts:number[]};
  type State={height:number;loss:number;last:number;groups:BandRows[]};
  const bands:Band[]=[];
  for(const award of ranked){
   const tier=nominal(award),last=bands[bands.length-1];
   if(last&&last.tier===tier)last.awards.push(award);else bands.push({tier,awards:[award]});
  }
  const target=ratio*targetHeight,scale=Math.sqrt(target/area);
  let states:State[]=[{height:0,loss:0,last:0,groups:[]}];
  let usedArea=0;
  for(const band of bands){
   const n=band.awards.length;
   usedArea+=n*band.tier**2;
   const next:State[]=[];
   for(let k=Math.ceil(n/32);k<=Math.min(n,Math.ceil(Math.sqrt(n*target))+3);k++){
    const counts=Array.from({length:k},(_,i)=>Math.floor(n/k)+Number(i>=k-n%k));
    const height=counts.reduce((h,c)=>h+1/c,0);
    const loss=counts.reduce((v,c)=>v+c*Math.log(1/(c*band.tier*scale))**2,0)/ranked.length;
    for(const state of states){
     if(state.last&&counts[0]<=state.last)continue;
     next.push({height:state.height+height,loss:state.loss+loss,last:counts[counts.length-1],groups:[...state.groups,{band,counts}]});
    }
   }
   const expected=target*usedArea/area;
   const score=(state:State)=>Math.abs(state.height-expected)*6/target+state.loss*2;
   next.sort((a,b)=>score(a)-score(b));
   states=next.slice(0,128);
  }
  const shelf=states.sort((a,b)=>Math.abs(a.height-target)-Math.abs(b.height-target)||a.loss-b.loss)[0];
  if(shelf&&(!best||Math.abs(shelf.height/target-1)<Math.abs(best.rows/(best.cols*target)-1))){
   const cols=Math.max(maxSize,Math.round(Math.sqrt(area/target)));
   const lines:{awards:Achievement[];span:number}[]=[];
   for(const {band,counts} of shelf.groups){
    let i=0;
    for(const count of counts){lines.push({awards:band.awards.slice(i,i+count),span:cols/count});i+=count;}
   }
   return mosaicRows(lines,cols,sizes,seed);
  }
 }
 if(best){
  const {cols,top,counts,rows,compact}=best;
  const placed=big.length&&big.length<=80&&top>0?place(cols,top,true)||compact:compact;
  const tiles:AchievementWallTile[]=placed.tiles.map(p=>({achievement:p.achievement,x:p.x*unit,y:p.y*unit,size:nominal(p.achievement)}));
  let cursor=0;
  for(let y=0;y<top;y++)for(let x=0;x<cols;x++){
   if(((placed.masks[y]||0)&(1<<x))!==0)continue;
   const achievement=shuffled[cursor++];
   tiles.push({achievement,x:x*unit,y:y*unit,size:nominal(achievement)});
  }
  let y=top*unit;
  for(const count of counts){
   const span=cols*unit/count;
   for(let x=0;x<count;x++){
    const achievement=shuffled[cursor++];
    tiles.push({achievement,x:x*span,y,size:nominal(achievement),span});
   }
   y+=span;
  }
  return scatterSquareRegions({cols:cols*unit,rows:rows*unit,tiles:tiles.sort((a,b)=>a.y-b.y||a.x-b.x)},seed);
 }
 // Exact-fill fallback for categories without enough smallest tiles to fill the integer mosaic.
 // Nondecreasing row counts keep the actual square sizes in rarity order.
 const cols=Math.max(maxSize,Math.round(Math.sqrt(area/(ratio*targetHeight))));
 const n=ranked.length,limit=Math.min(n,32);
 const dp=Array.from({length:n+1},()=>new Float64Array(limit+1).fill(Infinity));
 const prev=Array.from({length:n+1},()=>new Int16Array(limit+1));
 dp[0][0]=0;
 for(let i=0;i<n;i++)for(let before=0;before<=limit;before++){
  if(!Number.isFinite(dp[i][before]))continue;
  for(let count=Math.max(1,before);count<=Math.min(limit,n-i);count++){
   const span=cols/count;
   let cost=0;
   for(let j=i;j<i+count;j++)cost+=Math.log(span/nominal(ranked[j]))**2;
   const value=dp[i][before]+cost;
   if(value<dp[i+count][count]){dp[i+count][count]=value;prev[i+count][count]=before;}
  }
 }
 let count=1;
 for(let c=2;c<=limit;c++)if(dp[n][c]<dp[n][count])count=c;
 const groups:number[]=[];
 for(let i=n;i>0;){groups.unshift(count);const next=prev[i][count];i-=count;count=next;}
 let cursor=0;
 const lines:{awards:Achievement[];span:number}[]=[];
 for(const length of groups){lines.push({awards:ranked.slice(cursor,cursor+length),span:cols/length});cursor+=length;}
 return mosaicRows(lines,cols,sizes,seed);
}

export function achievementWallTileStyle(tile:AchievementWallTile,layout:AchievementWallLayout){
 const span=tile.span??tile.size;
 return {position:'absolute' as const,
  left:'calc('+(tile.x/layout.cols*100)+'% + 1px)',
  top:'calc('+(tile.y/layout.rows*100)+'% + 1px)',
  width:'calc('+(span/layout.cols*100)+'% - 2px)',
  height:'calc('+(span/layout.rows*100)+'% - 2px)'};
}

/** Relative rarity is measured against the complete game; production walls use square cells on both platforms. */
export function createAchievementWallLayout(
 achievements:readonly Achievement[],ratio:number,seed:string,referenceAchievements:readonly Achievement[]=achievements
):AchievementWallLayout{
 if(!achievements.length)return {cols:1,rows:1,tiles:[]};
 const artRatio=Number.isFinite(ratio)&&ratio>0?ratio:1;
 const reference=referenceAchievements.length?referenceAchievements:achievements;
 let references=wallLayoutCache.get(achievements);
 if(!references){references=new WeakMap();wallLayoutCache.set(achievements,references);}
 let layouts=references.get(reference);
 if(!layouts){layouts=new Map();references.set(reference,layouts);}
 const key=artRatio+':'+seed;
 const cached=layouts.get(key);
 if(cached)return cached;
 let sizes=wallSizeCache.get(reference);
 if(!sizes){sizes=adaptiveAchievementWallSizes(reference);wallSizeCache.set(reference,sizes);}
 const layout=packAchievementWall(achievements,sizes,artRatio,seed);
 layouts.set(key,layout);
 return layout;
}

export function verifyAchievementWallLayout(layout:AchievementWallLayout,expectedIds?:readonly string[]):boolean{
 if(!Number.isFinite(layout.cols)||!Number.isFinite(layout.rows)||layout.cols<=0||layout.rows<=0)return false;
 const ids=new Set<string>(),epsilon=1e-7;
 for(let i=0;i<layout.tiles.length;i++){
  const tile=layout.tiles[i],span=tile.span??tile.size;
  if(!tile.achievement||ids.has(tile.achievement.id)||![tile.x,tile.y,span].every(Number.isFinite)||
   !Number.isInteger(tile.size)||tile.size<1||span<=0||tile.x<0||tile.y<0||
   tile.x+span>layout.cols+epsilon||tile.y+span>layout.rows+epsilon)return false;
  ids.add(tile.achievement.id);
  for(let j=0;j<i;j++){
   const other=layout.tiles[j],side=other.span??other.size;
   if(Math.min(tile.x+span,other.x+side)-Math.max(tile.x,other.x)>epsilon&&
    Math.min(tile.y+span,other.y+side)-Math.max(tile.y,other.y)>epsilon)return false;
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
 const isPlayStation=game.id.startsWith('playstation:'),isSteam=game.id.startsWith('steam:');
 const state=completion(game);
 const baseIds=state.base?.achievementIds;
 const baseUnlocked=baseIds?unlocked.filter(a=>baseIds.includes(a.id)):unlocked;

 if(isSteam&&state.full){
  return {state:'complete',label:'Perfect Game',date:completionDate(unlocked),spanDays:achievementSpanDays(unlocked)};
 }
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
