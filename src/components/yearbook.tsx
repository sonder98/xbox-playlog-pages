import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {BookOpen,X} from 'lucide-react';
import {archiveOwnerProof} from '../vault';
import {nintendoOwnerProofDigest} from '../nintendo-auth-session';
import type {Game} from '../data';
import type {DailyPlaytimeLedger} from '../playtime-ledger';
import './yearbook.css';

type Library={games:Game[];ledger?:DailyPlaytimeLedger|null};

const asset=import.meta.env.BASE_URL+'yearbook/2026-v61-';
const cacheKey=asset+'encrypted';

async function download(signal:AbortSignal){
 const chunks=await Promise.all(Array.from({length:6},async (_,i)=>{
  const response=await fetch(asset+i+'.bin',{signal});
  if(!response.ok)throw Error('Download failed');
  return response.arrayBuffer();
 }));
 return new Blob(chunks).arrayBuffer();
}

// The sandbox has an opaque origin. Only send viewer controls, never archive data.
const controls=`<style>
.snap56 .mast .brand,.snap56 .mast .folio{font-size:3.45cqw!important}
.snap56 footer{font-size:3cqw!important}
</style>
<script>
(()=>{
 const send=action=>parent.postMessage('yearbook:'+action,'*');
 document.querySelectorAll('.toolbar a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{
  e.preventDefault();
  document.getElementById(a.hash.slice(1))?.scrollIntoView();
 }));
 const topDialog=()=>document.querySelector('dialog[open]');
 new MutationObserver(()=>send(topDialog()?'layer':'base')).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 addEventListener('message',e=>{
  if(e.source===parent&&e.data==='yearbook:dismiss')topDialog()?.close();
 });
 let start=null;
 addEventListener('touchstart',e=>{
  start=null;
  if(e.touches.length!==1||visualViewport?.scale>1.01||document.querySelector('#posterDialog[open]'))return;
  for(let el=e.target;el&&el!==document.body;el=el.parentElement){
   if(el.scrollWidth>el.clientWidth+1&&/auto|scroll/.test(getComputedStyle(el).overflowX))return;
  }
  const t=e.touches[0];
  start={x:t.clientX,y:t.clientY,dialog:document.querySelector('dialog[open]')};
 },{passive:true,capture:true});
 addEventListener('touchcancel',()=>{start=null},{passive:true,capture:true});
 addEventListener('touchmove',e=>{
  if(!start)return;
  const t=e.touches[0];
  if(e.touches.length!==1||Math.abs(t.clientY-start.y)>Math.max(16,Math.abs(t.clientX-start.x)*0.65))start=null;
 },{passive:true,capture:true});
 addEventListener('touchend',e=>{
  const from=start;
  start=null;
  if(!from||e.touches.length||visualViewport?.scale>1.01)return;
  const t=e.changedTouches[0],dx=Math.abs(from.x-t.clientX);
  if(dx<Math.max(46,Math.min(86,innerWidth*0.13))||dx<1.6*Math.abs(from.y-t.clientY))return;
  if(from.dialog!==document.querySelector('dialog[open]'))return;
  if(from.dialog)from.dialog.close();else send('close');
 },{passive:true,capture:true});
 let last=0;
 addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'&&Date.now()-last>350){last=Date.now();send('show')}
 });
 addEventListener('click',e=>{
  if(!e.target.closest('dialog,button,a,[role="button"]'))send('show');
 });
 addEventListener('scroll',()=>send('hide'),{passive:true});
 addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]'))send('close');
 });
})();
</script>`;

async function loadReport(signal:AbortSignal,library:Library){
 const proof=await archiveOwnerProof();
 const digest=await nintendoOwnerProofDigest(proof);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('GameTime/yearbook/2026/v61/d254b7f1b03640db:'+digest));
 const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
 let cache:Cache|undefined;
 let saved:ArrayBuffer|undefined;
 try{
  cache=await caches.open('gametime-yearbook');
  saved=await (await cache.match(cacheKey))?.arrayBuffer();
 }catch{/* Storage may be disabled. */}
 const decrypt=(data:ArrayBuffer)=>crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12));
 let compressed:ArrayBuffer|undefined;
 if(saved){
  try{compressed=await decrypt(saved);}catch{await cache?.delete(cacheKey).catch(()=>{});}
 }
 if(!compressed){
  const data=await download(signal);
  compressed=await decrypt(data);
  void cache?.put(cacheKey,new Response(data)).then(()=>cache?.delete(import.meta.env.BASE_URL+'yearbook/2026-v60-encrypted')).catch(()=>{});
 }
 const album=import("./yearbook-album");
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
 const report=await new Response(stream).blob();
 if(await archiveOwnerProof()!==proof)throw Error('Archive changed');
 // The v61 archive ends with the legacy renderer, immediately after the encrypted photo data.
 const tail=report.slice(-8192);
 const offset=new TextDecoder('latin1').decode(await tail.arrayBuffer()).lastIndexOf('<script>');
 if(offset<0)throw Error('Missing album renderer');
 return new Blob([report.slice(0,report.size-tail.size+offset),(await album).default(library.games,library.ledger),controls,'</body></html>'],{type:'text/html;charset=utf-8'});
}

function Yearbook({open,close,...library}:{open:boolean;close:()=>void}&Library){
 const snapshot=useRef(library);
 const frame=useRef<HTMLIFrameElement>(null);
 const exit=useRef<HTMLButtonElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const layer=useRef(false);
 const closing=useRef(false);
 const requestClose=useCallback(()=>{
  if(!history.state?.gtYearbook){close();return;}
  if(!closing.current)history.back();
  closing.current=true;
 },[close]);
 const [url,setUrl]=useState('');
 const [failed,setFailed]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  if(!open)return;
  const node=dialog.current!;
  const button=exit.current!;
  let timer=0;
  const opened=performance.now();
  function hide(){if(performance.now()-opened>=250)button.classList.add('is-hidden');}
  function show(){
   clearTimeout(timer);
   button.classList.remove('is-hidden');
   if(url)timer=window.setTimeout(hide,2200);
  }
  function message(e:MessageEvent){
   if(!frame.current||e.source!==frame.current.contentWindow)return;
   if(e.data==='yearbook:layer')layer.current=true;
   if(e.data==='yearbook:base')layer.current=false;
   if(e.data==='yearbook:show')show();
   if(e.data==='yearbook:hide')hide();
   if(e.data==='yearbook:close')requestClose();
  }
  function back(){
   if(history.state?.gtYearbook)return;
   closing.current=false;
   if(layer.current&&frame.current){
    history.pushState({...history.state,gtYearbook:true},'');
    layer.current=false;
    frame.current.contentWindow?.postMessage('yearbook:dismiss','*');
   }else close();
  }
  window.addEventListener('popstate',back);
  window.addEventListener('message',message);
  show();
  if(!node.open)node.showModal();
  node.focus({preventScroll:true});
  const previous=document.documentElement.style.overflow;
  document.documentElement.style.overflow='hidden';
  return ()=>{
   clearTimeout(timer);
   window.removeEventListener('popstate',back);
   window.removeEventListener('message',message);
   document.documentElement.style.overflow=previous;
   node.close();
  };
 },[open,close,requestClose,url]);
 useEffect(()=>{
  let current='';
  const controller=new AbortController();
  setFailed(false);
  loadReport(controller.signal,snapshot.current).then(blob=>{
   if(!controller.signal.aborted){current=URL.createObjectURL(blob);setUrl(current);}
  }).catch(()=>{if(!controller.signal.aborted){controller.abort();setFailed(true);}});
  return ()=>{controller.abort();if(current)URL.revokeObjectURL(current);};
 },[attempt]);
 return createPortal(<dialog tabIndex={-1} ref={dialog} className="gt-report" aria-label="2026 年终总结" onCancel={e=>{e.preventDefault();requestClose();}}>
  <button ref={exit} type="button" className="gt-back" aria-label="关闭年终总结" onClick={requestClose}><X size={17}/></button>
  {url?<iframe ref={frame} title="GameTime 2026 年终总结" sandbox="allow-scripts allow-modals" src={url}/>:<div role="status">
   {failed?<>年终总结加载失败<button type="button" onClick={()=>retry(n=>n+1)}>重试</button></>:'正在打开 2026 年终总结…'}
  </div>}
 </dialog>,document.body);
}

export function YearbookButton({active,...library}:{active:boolean}&Library){
 const [open,setOpen]=useState(false);
 const [mounted,setMounted]=useState(false);
 const close=useCallback(()=>setOpen(false),[]);
 function showReport(){
  setMounted(true);
  setOpen(true);
 }
 function launch(){
  history.replaceState({...history.state,scrollY:window.scrollY},'');
  history.pushState({...history.state,gtYearbook:true},'');
  showReport();
 }
 useEffect(()=>{
  function forward(){if(history.state?.gtYearbook)showReport();}
  window.addEventListener('popstate',forward);
  return ()=>window.removeEventListener('popstate',forward);
 },[]);
 useEffect(()=>{
  if(!mounted||open)return;
  const timer=window.setTimeout(()=>setMounted(false),180000);
  return ()=>clearTimeout(timer);
 },[open,mounted]);
 return <><button type="button" className={'gt-book'+(active?' is-active':'')} title="2026 年终总结" aria-label="打开年终总结" aria-description="2026 年" aria-haspopup="dialog" onClick={launch}><BookOpen size={17} aria-hidden="true"/></button>
 {mounted&&<Yearbook {...library} open={open} close={close}/>}</>;
}
