import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {BookOpen,ChevronLeft} from 'lucide-react';
import {archiveOwnerProof} from '../vault';
import {nintendoOwnerProofDigest} from '../nintendo-auth-session';
import './yearbook.css';

async function loadReport(signal:AbortSignal){
 const proof=await archiveOwnerProof();
 const digest=await nintendoOwnerProofDigest(proof);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('GameTime/yearbook/2026/v60/53aa8022b22d4a16:'+digest));
 const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
 const chunks=await Promise.all(Array.from({length:6},async (_,i)=>{
  const response=await fetch(import.meta.env.BASE_URL+'yearbook/2026-v60-'+i+'.bin',{signal});
  if(!response.ok)throw Error('Download failed');
  return response.arrayBuffer();
 }));
 const data=await new Blob(chunks).arrayBuffer();
 const compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12));
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
 const report=await new Response(stream).blob();
 if(await archiveOwnerProof()!==proof)throw Error('Archive changed');
 return report.slice(0,report.size,'text/html;charset=utf-8');
}

function Yearbook({close}:{close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [url,setUrl]=useState('');
 const [failed,setFailed]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  const node=dialog.current!;
  node.showModal();
  const previous=document.documentElement.style.overflow;
  document.documentElement.style.overflow='hidden';
  return ()=>{document.documentElement.style.overflow=previous;node.close();};
 },[]);
 useEffect(()=>{
  let current='';
  const controller=new AbortController();
  setFailed(false);
  loadReport(controller.signal).then(blob=>{
   if(!controller.signal.aborted){current=URL.createObjectURL(blob);setUrl(current);}
  }).catch(()=>{if(!controller.signal.aborted){controller.abort();setFailed(true);}});
  return ()=>{controller.abort();if(current)URL.revokeObjectURL(current);};
 },[attempt]);
 return createPortal(<dialog ref={dialog} className="gt-report" aria-label="2026 年终总结" onCancel={close}>
  <button type="button" className="gt-back" onClick={close}><ChevronLeft size={18}/>返回热力图</button>
  {url?<iframe title="GameTime 2026 年终总结" sandbox="allow-scripts allow-modals" src={url}/>:<div role="status">
   {failed?<>年终总结加载失败<button type="button" onClick={()=>retry(n=>n+1)}>重试</button></>:'正在打开 2026 年终总结…'}
  </div>}
 </dialog>,document.body);
}

export function YearbookButton({active}:{active:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={'gt-book'+(active?' is-active':'')} title="2026 年终总结" aria-label="打开年终总结" aria-description="2026 年" aria-haspopup="dialog" onClick={()=>setOpen(true)}><BookOpen size={17} aria-hidden="true"/></button>
 {open&&<Yearbook close={()=>setOpen(false)}/>}</>;
}
