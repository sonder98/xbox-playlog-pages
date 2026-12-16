import type {Achievement} from './data.ts';
import {rankWallAchievements,verifyAchievementWallLayout,type AchievementWallLayout,type AchievementWallTile} from './achievement-wall.ts';

const density=38;
const known=(a:Achievement)=>typeof a.rarity==='number'&&Number.isFinite(a.rarity)&&a.rarity>=0&&a.rarity<=100;
const gapWeight=(a:number,b:number)=>b-a>=15||(b-a>=.5&&b>=5*Math.max(.01,a))?Math.min(5,Math.max(1,Math.log2(b/Math.max(.01,a)))):0;
function random(seed:string){
 let h=2166136261;for(const c of seed)h=Math.imul(h^c.charCodeAt(0),16777619);
 return ()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296;};
}
function shuffle<T>(items:T[],rng:()=>number):T[]{
 for(let i=items.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[items[i],items[j]]=[items[j],items[i]];}
 return items;
}
function uniform(awards:Achievement[],seed:string):AchievementWallLayout{
 const n=awards.length;
 if(!n)return {cols:1,rows:1,tiles:[]};
 if(n===1)return {cols:1,rows:1,tiles:[{achievement:awards[0],x:0,y:0,size:1}]};
 const target=Math.max(.45,n/density);
 let groups:number[]=[],cost=Infinity;
 for(let rows=1;rows<=Math.min(n,Math.ceil(n/3));rows++){
  const counts=Array.from({length:rows},(_,i)=>Math.floor(n/rows)+Number(i<n%rows));
  if(n>=8&&(Math.min(...counts)<3||Math.max(...counts)>12))continue;
  const h=counts.reduce((sum,c)=>sum+1/c,0);
  const score=Math.abs(Math.log(h/target))+.5*Math.log(Math.max(...counts)/Math.min(...counts));
  if(score<cost){cost=score;groups=counts;}
 }
 const cols=Math.max(...groups),tiles:AchievementWallTile[]=[];
 const rng=random(seed);
 let i=0;
 const lines=groups.sort((a,b)=>a-b).map(count=>{
  const line={span:cols/count,awards:shuffle(awards.slice(i,i+count),rng)};
  i+=count;return line;
 });
 let y=0;
 for(const {span,awards:line} of shuffle(lines,rng)){
  line.forEach((achievement,x)=>tiles.push({achievement,x:x*span,y,size:1,span}));
  y+=span;
 }
 return {cols,rows:y,tiles};
}

const layoutCache=new WeakMap<readonly Achievement[],Map<string,AchievementWallLayout>>();
export function constrainedWallLayout(achievements:readonly Achievement[],seed:string,reference:readonly Achievement[]=achievements):AchievementWallLayout{
 let entries=layoutCache.get(reference);
 if(!entries){entries=new Map();layoutCache.set(reference,entries);}
 const key=seed+'|'+achievements.map(a=>a.id).join('|');
 const cached=entries.get(key);
 if(cached)return cached;
 const referenceSizes=reference!==achievements?new Map(constrainedWallLayout(reference,seed.replace(/:(base|dlc)$/,':all'),reference).tiles.map(t=>[t.achievement.id,t.size])):null;
 const layout=calculateConstrainedWallLayout(achievements,seed,referenceSizes);
 entries.set(key,layout);
 return layout;
}
function calculateConstrainedWallLayout(achievements:readonly Achievement[],seed:string,referenceSizes:Map<string,number>|null):AchievementWallLayout{
 const ranked=rankWallAchievements(achievements),n=ranked.length;
 if(n<8)return uniform(ranked,seed);
 const k=ranked.filter(known).length;
 const losses=Array.from({length:k+1},()=>new Float64Array(k+1));
 for(let end=1;end<=k;end++){
  let sum=0;
  for(let start=end-1;start>=0;start--){
   sum+=gapWeight(ranked[start].rarity!,ranked[end-1].rarity!);
   losses[start][end]=losses[start][end-1]+sum;
  }
 }
 const total=losses[0][k];
 if(!total)return uniform(ranked,seed);
 const target=Math.max(.45,n/density);
 type Candidate={cols:number;rows:number;b:number;c:number;cost:number;strict:boolean};
 const candidates:Candidate[]=[];
 const boundary=(i:number)=>i===0||i===k||i<k&&ranked[i].rarity!-ranked[i-1].rarity!>=.3;
 for(let cols=5;cols<=12;cols++){
  for(let rows=Math.max(2,Math.ceil(cols*target*.78));rows<=Math.floor(cols*target*1.22);rows++){
   const extra=cols*rows-n;
   if(extra<=0)continue;
   for(let c=0;c<=Math.min(Math.floor(extra/8),Math.max(1,Math.ceil(n*.14)));c++){
    if((extra-8*c)%3)continue;
    const b=(extra-8*c)/3,large=b+c;
    if(large>Math.min(k,Math.ceil(n*.58))||n-large<Math.ceil(n*.3)||!large||b<0)continue;
    if(c&&(!b||3/cols>.4)||b&&2/cols>.4)continue;
    const strict=boundary(c)&&boundary(large);
    const loss=losses[0][c]+losses[c][large]+losses[large][k];
    const referenceLoss=referenceSizes?ranked.reduce((sum,a,i)=>sum+Math.abs((i<c?3:i<large?2:1)-(referenceSizes.get(a.id)||1)),0)/n:0;
    const cost=loss/total*5+Math.abs(Math.log(rows/cols/target))*2+
     (b*3+c*8)/n*.09+(c?0:.10)+Math.abs(cols-9)*.025+(strict?0:1)+referenceLoss*2;
    candidates.push({cols,rows,b,c,cost,strict});
   }
  }
 }
 candidates.sort((a,b)=>a.cost-b.cost||a.cols-b.cols||a.rows-b.rows);
 const budget=n>200?16:48;
 const options=[...candidates.filter(c=>c.strict).slice(0,budget),...candidates.filter(c=>!c.strict).slice(0,Math.min(12,budget))];
 for(const {cols,rows,b,c} of options){
  for(let attempt=0;attempt<4;attempt++){
   const rng=random(seed+':'+cols+':'+rows+':'+attempt);
   const masks=new Uint16Array(rows),tiles:AchievementWallTile[]=[];
   let cursor=0;
   function place(size:number,count:number){
    if(!count)return true;
    const shape=(1<<size)-1;
    const positions:{x:number;y:number;distance:number}[]=[];
    const offsetX=attempt%2,offsetY=Math.floor(attempt/2);
    for(let y=offsetY;y+size<=rows;y+=size)for(let x=offsetX;x+size<=cols;x+=size){
     const mask=shape<<x;
     if(Array.from({length:size},(_,i)=>masks[y+i]).every(row=>!(row&mask)))positions.push({x,y,distance:1});
    }
    if(positions.length<count)return false;
    shuffle(positions,rng);
    for(let i=0;i<count;i++){
     let best=0;
     if(i&&count<=65){
      for(let j=1;j<positions.length;j++)if(positions[j].distance>positions[best].distance)best=j;
     }
     const {x,y}=positions.splice(best,1)[0];
     if(count<=65)for(const p of positions)p.distance=Math.min(p.distance,((p.x-x)/cols)**2+((p.y-y)/rows)**2);
     const mask=shape<<x;
     for(let k=y;k<y+size;k++)masks[k]|=mask;
     tiles.push({achievement:ranked[cursor++],x,y,size});
    }
    return true;
   }
   if(!place(3,c)||!place(2,b))continue;
   const rest=shuffle(ranked.slice(cursor),rng);
   let i=0;
   for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(!(masks[y]&(1<<x)))tiles.push({achievement:rest[i++],x,y,size:1});
   if(i!==rest.length)continue;
   return {cols,rows,tiles:tiles.sort((a,b)=>a.y-b.y||a.x-b.x)};
  }
 }
 return uniform(ranked,seed);
}

export function wallReadability(layout:AchievementWallLayout){
 const sides=layout.tiles.map(t=>(t.span??t.size)/layout.cols);
 const min=sides.length?Math.min(...sides):0,max=sides.length?Math.max(...sides):0;
 const occupied=layout.tiles.reduce((sum,t)=>sum+(t.span??t.size)**2,0),n=layout.tiles.length;
 const ranked=layout.tiles.filter(t=>known(t.achievement)).sort((a,b)=>a.achievement.rarity!-b.achievement.rarity!);
 let inverted=0,merged=0,pairs=0;
 for(let i=0;i<ranked.length;i++)for(let j=i+1;j<ranked.length;j++){
  const a=ranked[i],b=ranked[j],ra=a.achievement.rarity!,rb=b.achievement.rarity!;
  if(!gapWeight(ra,rb))continue;
  pairs++;
  const sa=a.span??a.size,sb=b.span??b.size;
  if(sa<sb-1e-6)inverted++;
  if(sa<sb*1.2-1e-6)merged++;
 }
 const mixed=[.2,.4,.6,.8].filter(f=>new Set(layout.tiles.filter(t=>t.y<=layout.rows*f&&t.y+(t.span??t.size)>layout.rows*f).map(t=>(t.span??t.size).toFixed(4))).size>1).length;
 const tiers=new Set(sides.map(s=>s.toFixed(4))).size;
 const fill=n?occupied/(layout.cols*layout.rows):1;
 const readable=n<8||min>=1/12-1e-6&&max<=.4+1e-6;
 const valid=verifyAchievementWallLayout(layout);
 return {min,max,fill,density:layout.rows/layout.cols,densityError:Math.abs(layout.rows/layout.cols/Math.max(.45,n/density)-1),inverted,merged,pairs,mixed,tiers,readable,valid};
}
