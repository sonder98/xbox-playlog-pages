const N=96;
export function measureArt(p:Uint8ClampedArray){
 const edge:number[]=[];
 for(let i=0;i<N;i++)edge.push(i,N*(N-1)+i,N*i,N*i+N-1);
 const mid=[0,1,2].map(c=>edge.map(i=>p[i*4+c]*p[i*4+3]/255).sort((a,b)=>a-b)[2*N]);
 const near=(i:number)=>mid.every((v,c)=>Math.abs(p[i*4+c]*p[i*4+3]/255-v)<=15);
 if(edge.filter(near).length<edge.length*.96)return 1;
 const seen=new Uint8Array(N*N),queue:number[]=[];
 function add(i:number){if(!seen[i]&&near(i)){seen[i]=1;queue.push(i)}}
 edge.forEach(add);
 for(let j=0;j<queue.length;j++){
  const i=queue[j];
  if(i%N)add(i-1);
  if(i%N<N-1)add(i+1);
  if(i>=N)add(i-N);
  if(i<N*(N-1))add(i+N);
 }
 let x=N,y=N,r=0,b=0;
 for(let i=0;i<seen.length;i++)if(!seen[i]){
  const u=i%N,v=Math.floor(i/N);
  x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u+1);b=Math.max(b,v+1);
 }
 const margin=Math.min(x,y,N-r,N-b);
 if(margin<8||margin>37||Math.max(Math.abs(x+r-N),Math.abs(y+b-N))>14)return 1;
 return 1-2*margin/N;
}

export function readArt(img:HTMLImageElement){
 const c=document.createElement('canvas');
 c.width=c.height=N;
 const ctx=c.getContext('2d');
 if(!ctx)return null;
 const w=img.naturalWidth,h=img.naturalHeight,n=Math.min(w,h);
 try{
  ctx.drawImage(img,(w-n)/2,(h-n)/2,n,n,0,0,N,N);
  return measureArt(ctx.getImageData(0,0,N,N).data);
 }catch{return null}
}
export function template(values:(number|null)[]){
 const sizes=values.filter((v):v is number=>v!==null&&v<1).sort((a,b)=>a-b);
 const median=sizes[Math.floor(sizes.length/2)];
 return sizes.length>=3&&sizes.filter(v=>Math.abs(v-median)<=.10).length>=values.length*.8?median:null;
}
export function zoom(size:number|null,group:number|null,target:number){
 return size&&group&&size<1?Math.max(1,Math.min(2.3,target/group,.94/size)):1;
}
