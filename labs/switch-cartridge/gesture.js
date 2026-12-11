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
