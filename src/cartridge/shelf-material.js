import {referenceResin,FRONT_MARKS,rgb,srgbToLinear,linearToSrgb} from './reference-resin.js';
const referenceTiles=new Map();
function referenceTile(gen,theme){
 const key=gen+':'+theme;if(referenceTiles.has(key))return referenceTiles.get(key);
 const p=referenceResin(gen,theme),base=rgb(p.base).map(srgbToLinear);
 const size=192,grid=64,values=new Float32Array(grid*grid);let seed=18371;
 for(let i=0;i<values.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;values[i]=seed/4294967296;}
 const tile=document.createElement('canvas');tile.width=tile.height=size;
 const c=tile.getContext('2d'),im=c.createImageData(size,size);
 const at=(x,y)=>values[(y%grid)*grid+x%grid],mix=(a,b,t)=>a+(b-a)*t;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const gx=x/3,gy=y/3,i=Math.floor(gx),j=Math.floor(gy);let u=gx-i,v=gy-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
  const n=mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v);
  const gain=1+(n-.5)*p.contrast*2.2,off=(y*size+x)*4;
  for(let k=0;k<3;k++)im.data[off+k]=Math.round(linearToSrgb(base[k]*gain)*255);
  im.data[off+3]=255;
 }
 c.putImageData(im,0,0);referenceTiles.set(key,tile);return tile;
}

export function shellProfile(gen,theme='dark'){return referenceResin(gen,theme);}
export function shelfSide(gen,theme='dark'){return referenceResin(gen,theme).side;}
export function paintShelfShell(ctx,gen,theme="dark"){
 const p=referenceResin(gen,theme);
 const outer=new Path2D();outer.roundRect(4,4,664,984,76);
 const shell=new Path2D();shell.addPath(outer);shell.roundRect(48,71,576,804,27);
 ctx.save();
 // Reconstruct only the resin outside the printed label, including whole-card
 // source art. Use the production silhouette, not the old baked bright rim.
 ctx.clip(shell,'evenodd');
 ctx.fillStyle=p.base;ctx.fillRect(0,0,672,992);
 const pattern=ctx.createPattern(referenceTile(gen,theme),"repeat");
 if(pattern){ctx.fillStyle=pattern;ctx.fillRect(0,0,672,992);}
 const shading=ctx.createLinearGradient(0,0,0,992);shading.addColorStop(0,"rgba(255,255,255,.012)");shading.addColorStop(1,"rgba(0,0,0,.028)");ctx.fillStyle=shading;ctx.fillRect(0,0,672,992);
 // Match the front model geometry; the existing exterior clip keeps the
 // slot behind the sticker, not painted over the artwork.
 const {slot,arrow}=FRONT_MARKS;
 ctx.fillStyle=p.slot;
 ctx.beginPath();ctx.roundRect(slot.x,slot.y,slot.width,slot.height,slot.radius);ctx.fill();
 ctx.fillStyle=p.arrow;
 ctx.beginPath();ctx.moveTo(arrow.left,arrow.top);ctx.lineTo(arrow.right,arrow.top);ctx.lineTo(arrow.tipX,arrow.tipY);ctx.closePath();ctx.fill();
 ctx.restore();
 // Preserve the label seam. No outer outline or shadow ring.
 ctx.save();ctx.strokeStyle=p.seam??(gen===2?'#9b1028':'#181719');ctx.lineWidth=4;
 ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.stroke();
 // Remove any old whole-card artwork that extends beyond the molded silhouette.
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle='#fff';ctx.fill(outer);ctx.restore();
}
