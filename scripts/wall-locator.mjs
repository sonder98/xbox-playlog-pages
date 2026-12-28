// Coordinates are in the full 16:9 frame, not the centered wall square.
export const W=168,H=94;
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
function bounds(hist){
 const peak=Math.max(...hist);
 const active=hist.map((n,i)=>n>=Math.max(2,peak*.13)?i:-1).filter(i=>i>=0);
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
   for(let j=0;j<64;j++){
    const angle=j*Math.PI/32;
    const pos=d=>3*(Math.floor(y+d*Math.sin(angle))*W+Math.floor(x+d*Math.cos(angle)));
    const a=pos(r-1),b=pos(r+1);
    const delta=Math.max(...[0,1,2].map(k=>Math.abs(p[a+k]-p[b+k])));
    if(delta>23)hits++;
   }
   strengths.push(hits/64);
  }
  scores.push([r,median(strengths)]);
 }
 const peak=Math.max(...scores.map(s=>s[1]));
 return scores.filter(([,s])=>s>=Math.max(.59,peak*.74)).at(-1)?.[0]||0;
}

export function locate(pictures){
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
 const bx=bounds(xhist),by=bounds(yhist);
 if(!bx||!by||changed<48)return null;
 const [l,r]=bx,[t,b]=by,w=r-l,h=b-t;
 const x=(l+r)/2,y=(t+b)/2,span=Math.max(w,h);
 if(span>H*.95||span<10||Math.min(w,h)<span*.53)return null;
 let outside=0;
 for(let i=0;i<heat.length;i++)if(heat[i]>=33&&
  (Math.abs(i%W+.5-x)>span/2+3||Math.abs(Math.floor(i/W)+.5-y)>span/2+3))outside++;
 if(outside>Math.max(26,changed*.08))return null;
 const candidate=rim(pictures,x,y,span/2);
 const ring=candidate>span/2+1?candidate:0;
 const subject=Math.max(span+2,ring?ring*2+2:0);
 const side=Math.min(H,Math.ceil(subject/.88));
 const left=clamp(Math.round(x-side/2),0,W-side),top=clamp(Math.round(y-side/2),0,H-side);
 if(left>l||top>t||left+side<r||top+side<b)return null;
 if(side>H*.88&&Math.abs(x-W/2)<5)return null;
 return {left,top,side,ring,heat};
}
