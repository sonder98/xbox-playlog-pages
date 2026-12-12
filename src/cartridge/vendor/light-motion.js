// Motion-only envelope: actual pose delta, not pointer-down state.
export const FADE_MS=320;
export function newMotion(yaw=0,pitch=0){return {yaw,pitch,time:null,lastMove:null,peak:0,value:0};}
export function updateMotion(s,time,yaw,pitch){
 const dt=s.time===null?16:Math.max(1,Math.min(50,time-s.time));
 const dy=Math.atan2(Math.sin(yaw-s.yaw),Math.cos(yaw-s.yaw)),dp=pitch-s.pitch;
 const distance=Math.hypot(dy,dp);
 s.yaw=yaw;s.pitch=pitch;s.time=time;
 if(distance>.0002){
  const target=.86+.14*Math.min(1,distance/dt*1000/1.4);
  s.value+=(target-s.value)*(1-Math.exp(-dt/14));
  s.peak=s.value;s.lastMove=time;
 }else if(s.lastMove!==null){
  const t=Math.max(0,Math.min(1,(time-s.lastMove)/FADE_MS));
  s.value=s.peak*(1-t)**2;
  if(t===1){s.lastMove=null;s.value=0;s.peak=0;}
 }else s.value=0;
 return s.value;
}
