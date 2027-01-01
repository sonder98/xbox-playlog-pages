type Tile={x:number;y:number;side:number};
type Pattern={width:number;height:number;tiles:Tile[]};
const cache=new Map<number,Pattern[]>();

function patterns(count:number){
 const saved=cache.get(count);
 if(saved)return saved;
 const result:Pattern[]=[];
 if(count===11){
  const tiles=[[0,0,8],[8,0,6],[14,0,5],[14,5,5],[8,6,4],[12,6,2],[0,8,2],[2,8,2],[4,8,2],[6,8,2],[12,8,2]];
  result.push({width:19,height:10,tiles:tiles.map(([x,y,side])=>({x,y,side}))});
 }
 for(let width=3;width<=11;width++)for(let height=Math.ceil(width/2.6);height<=Math.ceil(width/1.7);height++){
  if(width*height<count)continue;
  const heights=Array<number>(width).fill(0),placed:Tile[]=[],seen=new Set<string>();
  let budget=1600;
  function fill(left:number){
   if(--budget<0||left<count-placed.length)return;
   if(placed.length===count){
    if(left)return;
    const tiles=placed.slice().sort((a,b)=>b.side-a.side),key=tiles.map(t=>t.side).join(',');
    if(!seen.has(key)){seen.add(key);result.push({width,height,tiles});}
    return;
   }
   const y=Math.min(...heights),x=heights.indexOf(y);
   let side=0;
   while(heights[x+side]===y&&y+side<height)side++;
   for(;side>0&&budget>0;side--){
    heights.fill(y+side,x,x+side);
    placed.push({x,y,side});fill(left-side*side);placed.pop();
    heights.fill(y,x,x+side);
   }
  }
  fill(width*height);
 }
 cache.set(count,result);
 return result;
}

export function coverLayout(minutes:number[]):Pattern{
 const count=minutes.length,total=minutes.reduce((a,b)=>a+b,0);
 if(count===1)return {width:2,height:1,tiles:[{x:.5,y:0,side:1}]};
 if(count===3&&total>0&&minutes[0]*100>=55*total){
  return {width:4,height:2,tiles:[{x:.5,y:0,side:2},{x:2.5,y:0,side:1},{x:2.5,y:1,side:1}]};
 }
 if(count===3)return {width:3,height:1.2,tiles:minutes.map((_,x)=>({x,y:.1,side:1}))};
 if(count===2)return {width:count,height:1,tiles:minutes.map((_,x)=>({x,y:0,side:1}))};
 if(count===4)return {width:5,height:2,tiles:[{x:0,y:0,side:2},{x:2,y:0,side:2},{x:4,y:0,side:1},{x:4,y:1,side:1}]};
 const lines=Math.max(2,Math.round(Math.sqrt(count/2.25)));
 const columns=Math.ceil(count/lines);
 const width=Math.max(columns,2*lines),height=Math.max(lines,width/2.5);
 const fallback=minutes.map((_,i)=>{
  const row=Math.floor(i/columns),size=Math.min(columns,count-row*columns);
  return {x:i%columns+(width-size)/2,y:row+(height-lines)/2,side:1};
 });
 let best:Pattern={width,height,tiles:fallback};
 let cost=Infinity;
 if(count>=4&&count<=24&&total>0)for(const candidate of patterns(count)){
  const {width,height,tiles}=candidate;
  const error=tiles.reduce((sum,t,i)=>sum+(t.side/Math.sqrt(width*height)-Math.sqrt(minutes[i]/total))**2,0);
  const ratio=width/height;
  if(ratio<2||ratio>2.5)continue;
  const score=error+.18*(ratio-2.25)**2;
  if(score<cost){cost=score;best=candidate;}
 }
 return best;
}

export function periodMinutes(days:Record<string,Record<string,number>>|undefined,start:string,end:string){
 const totals=new Map<string,number>();
 for(const [day,entries] of Object.entries(days??{})){
  if(day<start||day>end||day<'2026-11-01')continue;
  for(const [id,value] of Object.entries(entries))if(Number.isFinite(value)&&value>0)totals.set(id,(totals.get(id)??0)+value);
 }
 return totals;
}
