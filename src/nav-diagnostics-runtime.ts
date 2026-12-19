import {setNavDiagnosticSink,type NavEvent} from './nav-diagnostics';
import {archiveOwnerProof} from './vault';
import {DiagnosticQueue,clearDiagnosticStorage,MAX_BATCH,type Entry,type Batch} from './nav-diagnostics-buffer';
import {diagnosticHeartbeatDue,diagnosticRenderKey} from './nav-diagnostics-policy';
declare const __PLAYLOG_BUILD_ID__:string;
const BUDGET_KEY='playlog-nav-diagnostics-budget-v1',endpoint=import.meta.env.VITE_NAV_DIAGNOSTICS_URL;
const sampled=new Set<NavEvent>(['scroll','touch-move','pointer-move','native-move','show','wheel']);
const clamp=(v:number)=>Number.isFinite(v)?Math.max(-10000000,Math.min(10000000,Math.round(v*100)/100)):0;
export function startNavDiagnostics(){
 if(!window.matchMedia('(max-width:700px)').matches)return ()=>{};
 const session=crypto.randomUUID(),ring:Entry[]=[],pending:Entry[]=[],last=new Map<string,number>();
 const queue=new DiagnosticQueue(localStorage);
 let stopped=false,busy=false,probe=0,lateProbe=0,wakeTimer=0,seq=0,ringDrops=0,rejected=0,nativeCount=0,showCount=0,scrollCount=0,lastNative=0,lastHeartbeat=performance.now(),lastFlush=0,lastUpload=0,activeKey:string|undefined,uploaded=0,failures=0,lastActivity=Date.now(),lastRenderKey='',lastRenderAt=0;
 queue.load(Date.now(),session);queue.trim(Date.now());
 function add(kind:NavEvent,values:number[]=[]){
  if(stopped)return;
  if(kind==='show')showCount++;
  const now=Date.now();
  if(kind==='show'||kind==='scroll'||kind.startsWith('touch-')||kind.startsWith('pointer-')||kind.startsWith('native-')||kind.startsWith('refresh-')||kind==='route')lastActivity=now;
  // Keep the first accepted movement as well as the first rejected sample.
  const sampleKey=kind==='touch-move'||kind==='pointer-move'?kind+':'+values[2]:kind==='show'?kind+':'+values[0]:kind;
  if(sampled.has(kind)&&now-(last.get(sampleKey)||0)<250)return;
  if(kind==='render'&&values[0]>=0){
   const key=diagnosticRenderKey(values);
   if(key===lastRenderKey&&now-lastRenderAt<5000)return;
   lastRenderKey=key;lastRenderAt=now;
  }
  last.set(sampleKey,now);
  ring.push([now,kind,...values.map(clamp),++seq]);
  if(ring.length>2400){const n=ring.length-2400;ring.splice(0,n);ringDrops+=n;}
  if(kind==='commit'||kind==='show'||kind==='native-end'||kind==='refresh-end'||kind==='page-show'||(kind==='visibility'&&values[0]))scheduleProbe();
 }
 let lastLayer='';
 function render(){
  const el=document.querySelector<HTMLElement>('.mobile-nav'),vv=window.visualViewport;
  if(!el){add('render',[-1]);return;}
  const css=getComputedStyle(el),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  const hit=x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&el.contains(document.elementFromPoint(x,y));
  if(css.opacity==='1'&&el.classList.contains('is-visible')){
   let mask=0,covered=0,flags=0,depth=0;
   for(let i=0;i<4;i++){
    const top=document.elementFromPoint(r.left+r.width*(i+.5)/4,y);
    if(el.contains(top))mask|=1<<i;
    else if(top?.closest('[aria-modal="true"]'))covered|=1<<i;
   }
   for(let p=el.parentElement;p;p=p.parentElement){
    const style=getComputedStyle(p);
    depth++;
    if(style.transform!=='none'||style.filter!=='none'||style.perspective!=='none')flags|=1;
    if(Number(style.opacity)<1||style.visibility!=='visible')flags|=2;
    if(style.overflowY==='hidden'||style.overflowY==='clip')flags|=4;
    if(style.isolation==='isolate'||style.contain!=='none')flags|=8;
   }
   const layer=[mask,covered,flags,depth,Number(css.zIndex)||0,+(el.parentElement===document.body)];
   if(layer.join()!==lastLayer){lastLayer=layer.join();add('render',[-5,...layer]);}
  }else lastLayer='';
  add('render',[+el.classList.contains('is-visible'),Number(css.opacity),+(css.pointerEvents!=='none'),+(css.display!=='none'&&css.visibility!=='hidden'),r.top,r.bottom,r.height,innerHeight,vv?.height??innerHeight,vv?.offsetTop??0,+hit,+!!document.querySelector('[aria-modal="true"]'),window.scrollY,innerWidth,css.transform==='none'?0:new DOMMatrixReadOnly(css.transform).m42]);
 }
 function scheduleProbe(){
  if(!probe)probe=window.setTimeout(()=>{probe=0;render();},350);
  if(!lateProbe)lateProbe=window.setTimeout(()=>{lateProbe=0;render();},950);
 }
 function batch(events:Entry[]):Batch{return {schema:2,session,version:__PLAYLOG_BUILD_ID__,events};}
 function checkpoint(seal=false){
  if(!ring.length&&!pending.length)return;
  pending.push(...ring.splice(0));
  while(pending.length>=MAX_BATCH||(seal&&pending.length))queue.add(batch(pending.splice(0,MAX_BATCH)));
  queue.checkpoint(session,pending.length?batch(pending.slice()):null);
  queue.trim(Date.now(),activeKey);
 }
 function heartbeat(force=false){
  const now=performance.now();
  if(!force&&!diagnosticHeartbeatDue(document.visibilityState==='visible',Date.now()-lastActivity,now-lastHeartbeat))return;
  const nav=document.querySelector('.mobile-nav');
  add('heartbeat',[now-lastHeartbeat,+(document.visibilityState==='visible'),+!!nav,+!!nav?.classList.contains('is-visible'),nativeCount,showCount,scrollCount,lastNative?Date.now()-lastNative:-1,ring.length+pending.length,queue.items.size,ringDrops,queue.dropped,rejected,queue.storageErrors,lastUpload]);
  lastHeartbeat=now;
  checkpoint();
 }
 function report(status:number,size:number){
  lastUpload=status;
  if(status===200)uploaded++;else failures++;
  add('upload',[status,size,queue.items.size,uploaded,failures]);
 }
 async function flush(background=false){
  if(stopped)return;
  checkpoint(true);
  if(busy||Date.now()-lastFlush<5000)return;
  if(!endpoint){lastUpload=-4;return;}
  if(!navigator.onLine){lastUpload=-1;return;}
  queue.load(Date.now(),session);queue.trim(Date.now());
  if(!queue.items.size)return;
  busy=true;lastFlush=Date.now();
  try{
   let proof:string;
   try{proof=await archiveOwnerProof();}catch{report(-5,0);return;}
   for(let i=0;i<(background?1:8)&&!stopped;i++){
    const item=queue.next();if(!item)break;
    activeKey=item.key;
    const payload=JSON.stringify({...item.batch,ownerProof:proof}),bytes=new TextEncoder().encode(payload).byteLength,day=new Date().toISOString().slice(0,10);
    let used=0,requests=0;
    try{const budget=JSON.parse(localStorage.getItem(BUDGET_KEY)||'null');if(budget?.day===day){used=Number(budget.bytes)||0;requests=Number(budget.requests)||0;}}catch{}
    if(used+bytes>1024*1024||requests>=450){lastUpload=-2;break;}
    try{localStorage.setItem(BUDGET_KEY,JSON.stringify({day,bytes:used+bytes,requests:requests+1}));}catch{}
    let response:Response;
    try{
     const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),10000);
     try{response=await fetch(endpoint+'/api/nav-diagnostics',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:payload,cache:'no-store',keepalive:background,signal:controller.signal});}
     finally{clearTimeout(timeout);}
    }catch{report(-3,item.batch.events.length);break;}
    if(stopped)break;
    if(response.ok){queue.remove(item);report(200,item.batch.events.length);}
    else if(response.status===400||response.status===413){queue.remove(item);rejected+=item.batch.events.length;report(response.status,item.batch.events.length);}
    else{report(response.status,item.batch.events.length);break;}
   }
  }finally{activeKey=undefined;busy=false;checkpoint();}
 }
 function wake(){if(!wakeTimer)wakeTimer=window.setTimeout(()=>{wakeTimer=0;void flush();},1000);}
 const native=(e:TouchEvent)=>{
  nativeCount++;lastNative=Date.now();
  const names={'touchstart':'native-start','touchmove':'native-move','touchend':'native-end','touchcancel':'native-cancel'} as const;
  const kind=names[e.type as keyof typeof names],t=e.touches[0]||e.changedTouches[0];
  add(kind,[e.touches.length,+e.defaultPrevented,window.scrollY,t?Math.round(t.clientY):0]);
 };
 const nativeScroll=()=>{scrollCount++;lastActivity=Date.now();};
 const visibility=()=>{
  add('visibility',[+(document.visibilityState==='visible')]);heartbeat(true);
  if(document.visibilityState==='hidden')void flush(true);else wake();
 };
 const pageHide=()=>{add('page-hide');heartbeat(true);void flush(true);};
 const pageShow=(e:PageTransitionEvent)=>{add('page-show',[+e.persisted]);heartbeat(true);wake();};
 const transition=(event:TransitionEvent)=>{
  const el=event.target;
  if(event.propertyName!=='transform'||!(el instanceof HTMLElement)||!el.classList.contains('mobile-nav'))return;
  add('render',[-2,event.type==='transitionrun'?1:event.type==='transitionend'?2:3,+el.classList.contains('is-visible'),Math.round(event.elapsedTime*1000),+document.hidden]);
 };
 const transitions=['transitionrun','transitionend','transitioncancel'] as const;
 for(const type of transitions)document.addEventListener(type,transition as EventListener);
 setNavDiagnosticSink(add);
 add('boot',[innerWidth,innerHeight,+matchMedia('(display-mode: standalone)').matches,+Boolean((navigator as Navigator&{standalone?:boolean}).standalone),window.scrollY]);
 render();heartbeat(true);
 const events=['touchstart','touchmove','touchend','touchcancel'] as const;
 for(const event of events)document.addEventListener(event,native,{capture:true,passive:true});
 document.addEventListener('scroll',nativeScroll,{capture:true,passive:true});
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',pageHide);window.addEventListener('pageshow',pageShow);window.addEventListener('online',wake);
 const timer=window.setInterval(()=>void flush(),60000),pulse=window.setInterval(()=>heartbeat(),5000);
 if(queue.items.size)wake();
 return ()=>{
  for(const type of transitions)document.removeEventListener(type,transition as EventListener);
  add('page-hide');checkpoint(true);
  stopped=true;setNavDiagnosticSink(null);clearInterval(timer);clearInterval(pulse);clearTimeout(probe);clearTimeout(lateProbe);clearTimeout(wakeTimer);
  for(const event of events)document.removeEventListener(event,native,true);
  document.removeEventListener('scroll',nativeScroll,true);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pageHide);window.removeEventListener('pageshow',pageShow);window.removeEventListener('online',wake);
 };
}
export function clearNavDiagnostics(){clearDiagnosticStorage(localStorage);}
