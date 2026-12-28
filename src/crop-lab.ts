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
  const pixels=ctx.getImageData(0,0,N,N).data;return {pixels,size:measureArt(pixels)};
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

type Pixels=Uint8ClampedArray;
type Finding={size:number;method:string;heat?:Uint8Array;unique:number};
const radius=(x:number,y:number)=>Math.max(Math.abs(x-47.5),Math.abs(y-47.5));
function distance(a:Pixels,b:Pixels,outer:boolean){
 let sum=0,n=0;
 for(let y=2;y<N;y+=5)for(let x=2;x<N;x+=5){
  const r=radius(x,y);
  if(outer?r<39:r>23)continue;
  const i=4*(y*N+x);
  for(let k=i;k<i+3;k++)sum+=Math.abs(a[k]-b[k]);
  n+=3;
 }
 return sum/n;
}

// Check all four sides of a centered frame, or four arcs of a medallion.
function outline(p:Pixels){
 const gray=new Float32Array(N*N);
 for(let i=0;i<gray.length;i++)gray[i]=.299*p[4*i]+.587*p[4*i+1]+.114*p[4*i+2];
 const at=(x:number,y:number)=>gray[Math.round(y+47.5)*N+Math.round(x+47.5)];
 let best=0,score=0;
 for(let r=14;r<=35;r++)for(const circle of [false,true]){
  let weakest=1,total=0,polarity=0;
  for(let side=0;side<4;side++){
   let up=0,down=0;
   for(let j=-12;j<=12;j++){
    const t=j/16,angle=side*Math.PI/2+t;
    const sample=(d:number)=>circle?at(d*Math.cos(angle),d*Math.sin(angle)):
     side===0?at(d,t*r):side===1?at(-d,t*r):side===2?at(t*r,d):at(t*r,-d);
    const delta=sample(r+1)-sample(r-1);
    if(delta>24)up++;
    if(delta< -24)down++;
   }
   const hits=Math.max(up,down);polarity+=Math.sign(up-down);
   weakest=Math.min(weakest,hits/25);total+=hits;
  }
  const strength=weakest+total/100;
  if(Math.abs(polarity)===4&&weakest>=.68&&total>=80&&strength>=score-.025){best=r;score=Math.max(score,strength)}
 }
 return best;
}

export function analyzeGroup(images:Map<string,Pixels>){
 const findings=new Map<string,Finding>();
 type Cluster={sample:Pixels;ids:string[];distinct:Pixels[]};
 const groups:Cluster[]=[];
 for(const [id,p] of images){
  let g=groups.find(g=>distance(p,g.sample,true)<10);
  if(!g){
   if(groups.length>=32)continue;
   g={sample:p,ids:[],distinct:[]};groups.push(g);
  }
  g.ids.push(id);
  if(g.distinct.length<24&&!g.distinct.some(a=>distance(a,p,false)<3))g.distinct.push(p);
 }
 const shared:number[]=[];
 const frames=new Map<string,number>();
 for(const g of groups){
  const unique=g.distinct.length;
  const heat=new Uint8Array(N*N);
  const rings=new Uint16Array(48);
  let outside=0,inside=0;
  for(let i=0;i<heat.length&&unique>=2;i++){
   let delta=0;
   for(let k=i*4;k<i*4+3;k++){
    let lo=255,hi=0;
    for(const p of g.distinct){lo=Math.min(lo,p[k]);hi=Math.max(hi,p[k])}
    delta=Math.max(delta,hi-lo);
   }
   heat[i]=delta;
   if(delta<32)continue;
   const r=Math.floor(radius(i%N,Math.floor(i/N)));
   rings[r]++;
   if(r>=38)outside++;
   if(r<26)inside++;
  }
  let extent=0;
  for(let r=0;r<48;r++)if(rings[r]>=Math.max(8,8*(r+1)*.09))extent=r+1;
  const stable=unique>=2&&outside<70&&inside>100&&extent>=10&&extent<=34;
  const edges=g.ids.map(id=>{
   const edge=outline(images.get(id)!);
   frames.set(id,edge);return edge;
  }).filter(Boolean).sort((a,b)=>a-b);
  const edge=edges[Math.floor(edges.length/2)]||0;
  const framed=!!edge&&edge<=extent+9&&edges.filter(e=>Math.abs(e-edge)<=3).length>=.65*g.ids.length;
  const bound=Math.max(extent+1,framed?edge+2:0);
  const valid=stable&&(framed||extent>=16)&&bound<=37;
  if(valid)shared.push(bound);
  for(const id of g.ids){
   const local=frames.get(id)||0;
   const usable=valid&&(!framed||!local||local<=bound+3);
   findings.set(id,{size:usable?Math.max(bound,framed?local+1:0)/48:1,method:usable?(framed?'背景差分 + 轮廓':'重复背景差分'):'保留原图',heat:unique>=2?heat:undefined,unique});
  }
 }
 // A singleton color variant must independently match a repeated frame.
 const votes=[...frames.values()].filter(Boolean).sort((a,b)=>a-b);
 const typical=votes[Math.floor(votes.length/2)];
 if(images.size>=3&&votes.filter(v=>Math.abs(v-typical)<=2).length>=.7*images.size){
  for(const [id,f] of findings){
   const edge=frames.get(id)||0;
   if(f.unique===1&&Math.abs(edge-typical)<=2&&(!shared.length||shared.some(v=>Math.abs(v-edge)<=5))){
    f.size=(Math.max(edge,typical)+2)/48;f.method='共用轮廓';
   }
  }
 }
 return findings;
}
