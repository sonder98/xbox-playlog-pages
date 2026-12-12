// Approved independent lab V6.4: C profile for both physical generations.
export const DARK_SHELF_SHELLS=Object.freeze({
 1:Object.freeze({colors:Object.freeze(['#282829','#222223','#1e1e1f']),side:'#1d1d1e',grain:true}),
 2:Object.freeze({colors:Object.freeze(['#b41a20','#b31a1f','#b2191e']),side:'#8b141a',grain:true,grainOpacity:.42,seam:'#51080d',slot:'#60060d',arrow:'#50070c'})
});
export function shellProfile(gen){return DARK_SHELF_SHELLS[gen===2?2:1];}
let grain;
function grainTile(){
 if(grain)return grain;
 const tile=document.createElement('canvas');tile.width=tile.height=96;
 const c=tile.getContext('2d'),pixels=c.createImageData(96,96);let state=18371;
 for(let i=0;i<pixels.data.length;i+=4){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  const v=state>>>24,white=v>=128;
  pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=white?255:0;
  pixels.data[i+3]=white?Math.round((v-128)/127*4):Math.round((128-v)/128*14);
 }
 c.putImageData(pixels,0,0);grain=tile;return tile;
}
export function shelfSide(gen){
 return shellProfile(gen).side;
}
export function paintDarkShelfShell(ctx,gen){
 const p=shellProfile(gen);
 const outer=new Path2D();outer.roundRect(4,4,664,984,76);
 const shell=new Path2D();shell.addPath(outer);shell.roundRect(48,71,576,804,27);
 ctx.save();
 // Reconstruct only the resin outside the printed label, including whole-card
 // source art. Use the production silhouette, not the old baked bright rim.
 ctx.clip(shell,'evenodd');
 const g=ctx.createLinearGradient(35,25,625,980);
 const colors=p.colors;
 [0,.45,1].forEach((t,i)=>g.addColorStop(t,colors[i]));
 ctx.fillStyle=g;ctx.fillRect(0,0,672,992);
 if(p.grain){
  const pattern=ctx.createPattern(grainTile(),'repeat');
  if(pattern){ctx.save();ctx.globalAlpha=p.grainOpacity??1;ctx.fillStyle=pattern;ctx.fillRect(0,0,672,992);ctx.restore();}
 }
 ctx.restore();
 // Preserve the label seam and molded notches. No outer outline or shadow ring.
 ctx.save();ctx.strokeStyle=p.seam??(gen===2?'#9b1028':'#181719');ctx.lineWidth=4;
 ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.stroke();
 const matchedRed=gen===2;
 ctx.fillStyle=p.slot??(gen===2?'#a60c27':'#1c1b1e');
 ctx.beginPath();ctx.roundRect(matchedRed?236:225,40,matchedRed?200:222,matchedRed?26:20,5);ctx.fill();
 ctx.fillStyle=p.arrow??(gen===2?'#a60c27':'#1c1b1e');
 ctx.beginPath();ctx.moveTo(275,908);ctx.lineTo(397,908);ctx.lineTo(336,953);ctx.closePath();ctx.fill();
 // Remove any old whole-card artwork that extends beyond the molded silhouette.
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle='#fff';ctx.fill(outer);ctx.restore();
}
