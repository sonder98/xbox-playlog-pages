export function dragScrollLeft(origin,startX,currentX,maxScrollLeft){
  return Math.max(0,Math.min(maxScrollLeft,origin+startX-currentX));
}

export function swipeDirection(startX,endX){
  const delta=endX-startX;
  return delta<0?'next-from-right':delta>0?'previous-from-left':'none';
}

export function snapIndex(scrollLeft,velocity,step,count,projectionMs=180){
  if(!Number.isFinite(step)||step<=0||count<=0)return 0;
  return Math.max(0,Math.min(count-1,Math.round((scrollLeft+velocity*projectionMs)/step)));
}

/** Gallery path: outward-facing side walls, smaller/lower flank cards.
 * Distance is signed card index minus continuous scroll position, not swipe direction.
 * No discrete anchor or per-card turn animation: all cards follow this same path.
 */
export function shelfPose(distance,width){
  const side=Math.sign(distance),dist=Math.abs(distance),near=Math.min(dist,1);
  const turn=near*near*(3-2*near);
  return {
    x:side*width*(near*.92+Math.max(0,dist-1)*.34),
    y:width*992/672*.06*turn,
    yaw:side*48*turn,
    scale:1-.26*turn,
    perspective:width*8.5
  };
}
export function shelfTransform(distance,width,offset=0,thin=false){
  const p=shelfPose(distance,width);
  return {
    transform:'translate(-50%,-50%) translate('+(p.x+offset)+'px,'+p.y+'px) perspective('+p.perspective+'px) rotateY('+p.yaw+'deg) scale('+p.scale+')',
    edge:'translateX('+(-Math.tan(p.yaw*Math.PI/180)*width*(thin?.009:.12))+'px)'
  };
}

/** A fixed studio reflection crosses the label as its surface turns.
 * Signed yaw controls position; the envelope vanishes on both resting poses.
 * No time-based animation or per-card raster regeneration. */
export function shelfGloss(distance,width){
  const yaw=shelfPose(distance,width).yaw;
  const t=Math.min(1,Math.abs(yaw)/48);
  return {position:50+yaw/48*115,opacity:Math.pow(Math.sin(Math.PI*t),2)*.48,angle:112+yaw*.32};
}
