export function diagnosticHeartbeatDue(visible:boolean,idleMs:number,elapsedMs:number){
 return visible&&elapsedMs>= (idleMs>=60000?29900:4900);
}
export function diagnosticRenderKey(values:number[]){
 // Preserve visibility, hit test, modal state and viewport changes. Ignore page scroll alone.
 return values.map((v,i)=>i===12?0:i>=4&&i<=9?Math.round(v):Math.round(v*100)/100).join('|');
}
