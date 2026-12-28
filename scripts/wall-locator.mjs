// Coordinates are in the full 16:9 frame, not the centered wall square.
export const W=168,H=94;
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
function bounds(hist,ratio){
 const peak=Math.max(...hist);
 const active=hist.map((n,i)=>n>=Math.max(2,peak*ratio)?i:-1).filter(i=>i>=0);
 if(!active.length)return null;
 return [active[0],active.at(-1)+1];
}

// A medallion can have a fixed metal rim well outside the changing artwork.
// Measure coherent radial edges on each quadrant across the sample.
function rim(pictures,x,y,inner){
 const max=Math.floor(Math.min(x,y,W-x,H-y,inner*2.1,H*.49))-1;
 const scores=[];
 for(let r=Math.max(8,Math.floor(inner*.86));r<=max;r++){
  const strengths=[];
  for(const p of pictures){
   let hits=0;
   const sectors=new Uint8Array(8);
   for(let j=0;j<64;j++){
    const angle=j*Math.PI/32;
    const pos=d=>3*(Math.floor(y+d*Math.sin(angle))*W+Math.floor(x+d*Math.cos(angle)));
    const a=pos(r-1),b=pos(r+1);
    const delta=Math.max(...[0,1,2].map(k=>Math.abs(p[a+k]-p[b+k])));
    if(delta>23){hits++;sectors[j>>3]++}
   }
   strengths.push(Math.min(...sectors)>=3?hits/64:0);
  }
  scores.push([r,median(strengths)]);
 }
 const peak=Math.max(...scores.map(s=>s[1]));
 return scores.filter(([,s])=>s>=Math.max(.72,peak*.81)).at(-1)?.[0]||0;
}

// Use the largest family of matching backdrops when add-ons use different art.
export function locate(pictures){
 if(pictures.length<4)return null;
 const direct=compare(pictures);
 if(direct)return direct;
 const matching=(a,b)=>{
  let close=0,n=0;
  for(let i=0;i<W*H*3;i+=51){
   if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])<44)close++;
   n++;
  }
  return close>.62*n;
 };
 const family=pictures.map(p=>pictures.filter(q=>matching(p,q))).sort((a,b)=>b.length-a.length)[0];
 return family.length>=pictures.length*.55&&family.length<pictures.length?compare(family):null;
}
function compare(pictures){
 if(pictures.length<4)return null;
 const xhist=new Float32Array(W),yhist=new Float32Array(H);
 const heat=new Uint8Array(W*H);
 let changed=0;
 for(let i=0;i<heat.length;i++){
  let strength=0;
  for(let k=0;k<3;k++){
   const values=pictures.map(p=>p[i*3+k]).sort((a,b)=>a-b);
   const cut=Math.floor(values.length*.12);
   strength=Math.max(strength,values[values.length-1-cut]-values[cut]);
  }
  heat[i]=strength;
  if(strength<33)continue;
  const weight=Math.min(1,(strength-25)/55);
  xhist[i%W]+=weight;yhist[Math.floor(i/W)]+=weight;changed++;
 }
 if(changed>H*H*.32){
  const bx=bounds(xhist,.13),by=bounds(yhist,.13);
  if(bx&&by&&Math.abs(bx[0]+bx[1]-W)<12&&Math.abs(by[0]+by[1]-H)<12&&Math.max(bx[1]-bx[0],by[1]-by[0])>H*.63)return null;
 }
 for(const ratio of [.13,.26,.42]){
  const result=region(ratio);
  if(result)return result;
 }
 return null;
 function region(ratio){
 const bx=bounds(xhist,ratio),by=bounds(yhist,ratio);
 if(!bx||!by||changed<48)return null;
 const [l,r]=bx,[t,b]=by,w=r-l,h=b-t;
 const x=(l+r)/2,y=(t+b)/2,span=Math.max(w,h);
 if(span>H*.95||span<10||Math.min(w,h)<span*.53)return null;
 let outside=0;
 for(let i=0;i<heat.length;i++)if(heat[i]>=33&&
  (Math.abs(i%W+.5-x)>span/2+3||Math.abs(Math.floor(i/W)+.5-y)>span/2+3))outside++;
 if(outside>Math.max(40,changed*(ratio===.13 ? .12 : .23)))return null;
 let candidate=rim(pictures,x,y,span/2);
 if(Math.abs(x-W/2)>12&&Math.abs(y-H/2)<6&&span>25){
  for(const dx of [-2,0,2])for(const dy of [-2,0,2]){
   candidate=Math.max(candidate,rim(pictures.slice(0,8),x+dx,y+dy,span/2));
  }
 }
 const ring=candidate>span/2+1?candidate:0;
 const offset=Math.hypot(x-W/2,y-H/2);
 const safety=offset>7&&span>=28?Math.ceil(span*.18):2;
 const subject=Math.max(span+safety,ring?ring*2+2:0);
 const side=Math.min(H,Math.ceil(subject/.88));
 const left=clamp(Math.round(x-side/2),0,W-side),top=clamp(Math.round(y-side/2),0,H-side);
 if(left>l||top>t||left+side<r||top+side<b)return null;
 if(side>H*.76&&offset<7)return null;
 return {left,top,side,ring,heat};
 }
}
