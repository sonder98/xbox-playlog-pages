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

function pack(awards:readonly Achievement[],sizes:Map<string,number>):AchievementWallLayout{
 if(!awards.length)return {cols:1,rows:1,tiles:[]};
 const ranked=rankWallAchievements(awards);
 const large=ranked.filter(a=>(sizes.get(a.id)||1)>1);
 const small=ranked.filter(a=>(sizes.get(a.id)||1)===1);
 let best:AchievementWallLayout|null=null,score=Infinity;
 for(let cols=6;cols<=10;cols++){
  const rows:Array<boolean[]>=[],tiles:AchievementWallLayout['tiles']=[];
  const put=(achievement:Achievement,size:number)=>{
   for(let y=0;;y++){
    while(rows.length<y+size)rows.push(Array(cols).fill(false));
    for(let x=0;x+size<=cols;x++){
     let ok=true;
     for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++)if(rows[y+dy][x+dx])ok=false;
     if(!ok)continue;
     for(let dy=0;dy<size;dy++)for(let dx=0;dx<size;dx++)rows[y+dy][x+dx]=true;
     tiles.push({achievement,x,y,size});return;
    }
   }
  };
  // Keep large tiles' sizes fixed. A layout may leave unused cells, never resize a rare tile to fill them.
  for(const a of large)put(a,sizes.get(a.id)!);
  for(const a of small)put(a,1);
  const height=Math.max(...tiles.map(t=>t.y+t.size));
  const empty=cols*height-tiles.reduce((s,t)=>s+t.size*t.size,0);
  const cost=empty*2+Math.abs(cols-7)*.8+Math.abs(height/(cols*ratio)-1)*1.5;
  if(cost<score){score=cost;best={cols,rows:height,tiles};}
 }
 return best!;
}

export function stardewLabLayout(awards:readonly Achievement[],mode:LabMode,seed:string):AchievementWallLayout{
 if(mode==='current')return createAchievementWallLayout(awards,ratio,seed,awards);
 const sizes=mode==='adaptive'?adaptiveSizes(awards):new Map(awards.map(a=>[a.id,!known(a)?1:a.rarity!<=1?3:a.rarity!<15?2:1]));
 return pack(awards,sizes);
}
