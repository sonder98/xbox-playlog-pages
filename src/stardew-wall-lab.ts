import type {Achievement} from './data.ts';
import {createAchievementWallLayout,rankWallAchievements,type AchievementWallLayout} from './achievement-wall.ts';

export type LabMode='current'|'bands'|'adaptive';
const ratio=16/9;
const known=(a:Achievement)=>typeof a.rarity==='number'&&Number.isFinite(a.rarity)&&a.rarity>=0&&a.rarity<=100;
const meaningful=(a:number,b:number)=>b-a>=15||(b-a>=.5&&b>=5*Math.max(.01,a));

export function labMetrics(layout:AchievementWallLayout){
 const ranked=[...layout.tiles].filter(t=>known(t.achievement)).sort((a,b)=>a.achievement.rarity!-b.achievement.rarity!);
 const counts=[0,0,0,0,0,0];
 let area=0,inversions=0,merged=0,pairs=0;
 for(const t of layout.tiles){counts[t.size]++;area+=t.size*t.size;}
 for(let i=0;i<ranked.length;i++)for(let j=i+1;j<ranked.length;j++){
  const a=ranked[i],b=ranked[j],r=a.achievement.rarity!,s=b.achievement.rarity!;
  if(r<s&&a.size<b.size)inversions++;
  if(meaningful(r,s)){pairs++;if(a.size===b.size)merged++;}
 }
 return {counts:counts.slice(1),area,empty:layout.cols*layout.rows-area,inversions,merged,pairs};
}

function adaptiveSizes(awards:readonly Achievement[]){
 const rank=rankWallAchievements(awards).filter(known);
 const r=rank.map(a=>a.rarity!);
 const n=r.length;
 let best=Infinity,cut2=0,cut3=0;
 const allowed=(i:number)=>i===0||i===n||r[i-1]!==r[i];
 const min2=r.filter(v=>v<=1).length,max2=r.filter(v=>v<15).length;
 // Each pair contributes to the loss of a shared tier, irrespective of unlock state or rank.
 const loss=Array.from({length:n+1},()=>Array(n+1).fill(0) as number[]);
 for(let end=1;end<=n;end++){
  let added=0;
  for(let start=end-1;start>=0;start--){
   if(meaningful(r[start],r[end-1]))added++;
   loss[start][end]=loss[start][end-1]+added;
  }
 }
 for(let i=0;i<=max2;i++)if(allowed(i))for(let j=Math.max(i,min2);j<=max2;j++)if(allowed(j)){
  const area=awards.length+5*i+3*j;
  const used=Number(i>0)+Number(j>i)+Number(awards.length>j);
  const score=(loss[0][i]+loss[i][j]+loss[j][n])/Math.max(1,n*(n-1)/2)*5
   +Math.max(0,area/Math.max(1,awards.length)-1.9)*.45+(area/Math.max(1,awards.length))*.075
   +(3-used)*.045;
  if(score<best){best=score;cut3=i;cut2=j;}
 }
 return new Map(rank.map((a,i)=>[a.id,i<cut3?3:i<cut2?2:1]));
}

function pack(awards:readonly Achievement[],sizes:Map<string,number>,seed:string):AchievementWallLayout{
 if(!awards.length)return {cols:1,rows:1,tiles:[]};
 const ranked=rankWallAchievements(awards);
 const large=ranked.filter(a=>(sizes.get(a.id)||1)>1);
 const small=ranked.filter(a=>(sizes.get(a.id)||1)===1);
 const area=ranked.reduce((sum,a)=>sum+(sizes.get(a.id)||1)**2,0);
 let best:AchievementWallLayout|null=null,score=Infinity;
 let hash=2166136261;
 for(const c of seed)hash=Math.imul(hash^c.charCodeAt(0),16777619);
 for(let cols=6;cols<=10;cols++)for(let extra=0;extra<=3;extra++){
  const rows=Math.ceil(area/cols)+extra;
  const cost=(cols*rows-area)*2+Math.abs(cols-7)*.8+Math.abs(rows/(cols*ratio)-1)*1.5;
  if(cost>=score)continue;
  for(let attempt=0;attempt<10;attempt++){
   let value=(hash+cols*1009+rows*101+attempt)>>>0;
   const random=()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
   const cells=new Uint8Array(cols*rows),tiles:AchievementWallLayout['tiles']=[];
   let failed=false;
   for(const achievement of large){
    const size=sizes.get(achievement.id)!;
    let location:{x:number;y:number}|null=null,quality=-Infinity;
    for(let y=0;y+size<=rows;y++)for(let x=0;x+size<=cols;x++){
     let open=true;
     for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++)if(cells[(y+dy)*cols+x+dx])open=false;
     if(!open)continue;
     const distance=tiles.length?Math.min(...tiles.map(t=>Math.hypot((x+size/2-t.x-t.size/2)/cols,(y+size/2-t.y-t.size/2)/rows))):0;
     const q=distance*.85+random()*.65;
     if(q>quality){quality=q;location={x,y};}
    }
    if(!location){failed=true;break;}
    const {x,y}=location;
    for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++)cells[(y+dy)*cols+x+dx]=1;
    tiles.push({achievement,x,y,size});
   }
   if(failed)continue;
   const rest=[...small];
   for(let i=rest.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]];}
   let cursor=0;
   for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)if(!cells[y*cols+x]&&cursor<rest.length)tiles.push({achievement:rest[cursor++],x,y,size:1});
   if(cursor!==rest.length)continue;
   best={cols,rows,tiles};score=cost;break;
  }
 }
 if(best)return best;
 // Guaranteed fallback preserves the selected sizes, even if a taller wall is needed.
 const cols=9,tiles:AchievementWallLayout['tiles']=[];
 let y=0,x=0,height=0;
 for(const achievement of ranked){
  const size=sizes.get(achievement.id)||1;
  if(x+size>cols){y+=height;x=0;height=0;}
  tiles.push({achievement,x,y,size});x+=size;height=Math.max(height,size);
 }
 return {cols,rows:y+height,tiles};
}

export function stardewLabLayout(awards:readonly Achievement[],mode:LabMode,seed:string):AchievementWallLayout{
 if(mode==='current')return createAchievementWallLayout(awards,ratio,seed,awards);
 const sizes=mode==='adaptive'?adaptiveSizes(awards):new Map(awards.map(a=>[a.id,!known(a)?1:a.rarity!<=1?3:a.rarity!<15?2:1]));
 return pack(awards,sizes,seed);
}
