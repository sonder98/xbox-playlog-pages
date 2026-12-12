// Decode the shared geometries before inspection; no GPU context is allocated.
export function warmInspectionModel(generation,base){
 return import('./vendor/viewer.js').then(m=>m.preloadCartridgeModel(generation,name=>base+name+'.glb')).catch(()=>null);
}
export function scheduleInspectionWarmup(base){
 let cancelled=false,id;
 const warm=async()=>{
  if(cancelled||document.visibilityState==='hidden'||navigator.connection?.saveData)return;
  await warmInspectionModel(1,base);
  if(!cancelled&&document.visibilityState!=='hidden')await warmInspectionModel(2,base);
 };
 const timer=setTimeout(()=>{
  if(cancelled)return;
  if(typeof requestIdleCallback==='function')id=requestIdleCallback(()=>void warm(),{timeout:2500});
  else void warm();
 },1200);
 return ()=>{cancelled=true;clearTimeout(timer);if(id!==undefined)cancelIdleCallback(id);};
}
