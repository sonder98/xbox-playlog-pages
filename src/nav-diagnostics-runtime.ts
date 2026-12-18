import {setNavDiagnosticSink,type NavEvent} from './nav-diagnostics';
import {archiveOwnerProof} from './vault';
declare const __PLAYLOG_BUILD_ID__:string;
type Entry=[number,NavEvent,...number[]];
type Batch={session:string;version:string;events:Entry[]};
const KEY='playlog-nav-diagnostics-outbox-v1',BUDGET_KEY='playlog-nav-diagnostics-budget-v1',MAX_AGE=7*86400000,endpoint=import.meta.env.VITE_NAV_DIAGNOSTICS_URL;
const sampled=new Set<NavEvent>(['scroll','touch-move','pointer-move','native-move','show','wheel']);
export function startNavDiagnostics(){
 if(!window.matchMedia('(max-width:700px)').matches)return ()=>{};
 const session=crypto.randomUUID(),ring:Entry[]=[],last=new Map<NavEvent,number>();
 let outbox:Batch[]=[],stopped=false,busy=false,probe=0,lateProbe=0;
 try{const data=JSON.parse(localStorage.getItem(KEY)||'[]') as Batch[];if(Array.isArray(data))outbox=data.filter(b=>b?.events?.length&&b.events[0][0]>=Date.now()-MAX_AGE).slice(-12);}catch{}
 function add(kind:NavEvent,values:number[]=[]){
  if(stopped)return;
  const now=Date.now();
  if(sampled.has(kind)&&now-(last.get(kind)||0)<250)return;
  last.set(kind,now);
  ring.push([now,kind,...values.map(v=>Number.isFinite(v)?Math.max(-10000000,Math.min(10000000,Math.round(v*100)/100)):0)]);
  if(ring.length>400)ring.splice(0,ring.length-400);
  if(kind==='commit'||kind==='show'||kind==='native-end'||kind==='refresh-end'||kind==='page-show')scheduleProbe();
 }
 function render(){
  const el=document.querySelector<HTMLElement>('.mobile-nav'),vv=window.visualViewport;
  if(!el){add('render',[-1]);return;}
  const css=getComputedStyle(el),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  const hit=x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&el.contains(document.elementFromPoint(x,y));
  add('render',[+el.classList.contains('is-visible'),Number(css.opacity),+(css.pointerEvents!=='none'),+(css.display!=='none'&&css.visibility!=='hidden'),r.top,r.bottom,r.height,innerHeight,vv?.height??innerHeight,vv?.offsetTop??0,+hit,+!!document.querySelector('[aria-modal="true"]'),window.scrollY,innerWidth]);
 }
 function scheduleProbe(){
  if(!probe)probe=window.setTimeout(()=>{probe=0;render();},350);
  if(!lateProbe)lateProbe=window.setTimeout(()=>{lateProbe=0;render();},950);
 }
 function persist(){
  try{localStorage.setItem(KEY,JSON.stringify(outbox));}catch{}
 }
 function collect(){
  while(ring.length){outbox.push({session,version:__PLAYLOG_BUILD_ID__,events:ring.splice(0,180)});}
  outbox=outbox.filter(b=>b.events[0][0]>=Date.now()-MAX_AGE).slice(-12);
  persist();
 }
 async function flush(){
  if(stopped||busy)return;
  collect();
  if(!endpoint||!outbox.length||!navigator.onLine)return;
  busy=true;
  try{
   const batch=outbox[0],proof=await archiveOwnerProof();
   if(stopped)return;
   const payload=JSON.stringify({...batch,ownerProof:proof}),bytes=new TextEncoder().encode(payload).byteLength,day=new Date().toISOString().slice(0,10);
   let used=0;
   try{const budget=JSON.parse(localStorage.getItem(BUDGET_KEY)||'null');if(budget?.day===day)used=Number(budget.bytes)||0;}catch{}
   if(used+bytes>1024*1024)return;
   try{localStorage.setItem(BUDGET_KEY,JSON.stringify({day,bytes:used+bytes}));}catch{}
   const response=await fetch(endpoint+'/api/nav-diagnostics',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:payload,cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(response.ok&&!stopped){outbox=outbox.filter(b=>b!==batch);persist();}
   else if(response.status===400||response.status===413){outbox=outbox.filter(b=>b!==batch);persist();}
  }catch{}finally{busy=false;}
 }
 const native=(e:TouchEvent)=>{
  const names={'touchstart':'native-start','touchmove':'native-move','touchend':'native-end','touchcancel':'native-cancel'} as const;
  const kind=names[e.type as keyof typeof names],t=e.touches[0]||e.changedTouches[0];
  add(kind,[e.touches.length,+e.defaultPrevented,window.scrollY,t?Math.round(t.clientY):0]);
 };
 const visibility=()=>{add('visibility',[+(document.visibilityState==='visible')]);if(document.visibilityState==='hidden')collect();};
 const pageHide=()=>{add('page-hide');collect();};
 const pageShow=(e:PageTransitionEvent)=>add('page-show',[+e.persisted]);
 setNavDiagnosticSink(add);
 add('boot',[innerWidth,innerHeight,+matchMedia('(display-mode: standalone)').matches,+Boolean((navigator as Navigator&{standalone?:boolean}).standalone),window.scrollY]);
 render();
 const events=['touchstart','touchmove','touchend','touchcancel'] as const;
 for(const event of events)document.addEventListener(event,native,{capture:true,passive:true});
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',pageHide);window.addEventListener('pageshow',pageShow);
 const timer=window.setInterval(()=>void flush(),60000);
 return ()=>{
  stopped=true;setNavDiagnosticSink(null);clearInterval(timer);clearTimeout(probe);clearTimeout(lateProbe);
  for(const event of events)document.removeEventListener(event,native,true);
  document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pageHide);window.removeEventListener('pageshow',pageShow);
  ring.length=0;
 };
}
export function clearNavDiagnostics(){try{localStorage.removeItem(KEY);}catch{}}
