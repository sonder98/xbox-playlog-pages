export const ODYSSEY_RADIUS=123;
export function odysseyPoint(degrees:number,radius=ODYSSEY_RADIUS){
 const theta=(degrees-90)*Math.PI/180;
 return {x:160+radius*Math.cos(theta),y:160+radius*Math.sin(theta)};
}
export function odysseyArc(start:number,end:number,radius=ODYSSEY_RADIUS){
 const a=odysseyPoint(start,radius),b=odysseyPoint(end,radius);
 return 'M '+a.x+' '+a.y+' A '+radius+' '+radius+' 0 '+(end-start>180?1:0)+' 1 '+b.x+' '+b.y;
}
export function odysseySegments<T extends {minutes:number}>(rows:readonly T[]){
 const positive=rows.filter(row=>Number.isFinite(row.minutes)&&row.minutes>0),total=positive.reduce((sum,row)=>sum+row.minutes,0);
 if(!total)return [];
 const gap=3.5+2*Math.asin(4.5/ODYSSEY_RADIUS)*180/Math.PI;
 const sweep=360-gap*positive.length;
 let cursor=gap/2;
 return positive.map(row=>{const start=cursor,end=start+sweep*row.minutes/total;cursor=end+gap;return {row,start,end,mid:(start+end)/2};});
}
