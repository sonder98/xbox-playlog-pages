import {shellProfile} from './shelf-material.js';
import {faceElement,prepareInspectionFace} from './vendor/card-face.js';
import {warmInspectionModel} from './preload.js';
import {shelfTransform,shelfGloss,dragScrollLeft,snapIndex} from './gesture.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),flat=k=>k==='unknown'||k.startsWith('digital'),gen=k=>k.endsWith('2')?2:1;
const mask='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 672 992"><rect x="4" y="4" width="664" height="984" rx="76" fill="white"/></svg>');
function spec(row){return {release:{id:row.id,gen:gen(row.kind),name:row.name,english:row.name,regional:{},variants:{},original:row.artwork[0]||'',alternates:row.artwork.slice(1),whole:false},code:row.code||' ',region:row.region||'',fan:false,crop:false,language:'en',base:'',glossMask:mask,displayKind:row.kind,quickArtwork:row.quickArtwork||row.artwork};}
export function mountCartridgeShelf(host,initialRows,initialId,onSelect,modelBase){
 let rows=initialRows,shown=Math.max(0,rows.findIndex(r=>r.id===initialId)),width=0,step=0,frame=0,lastPosition=NaN,anchorKey=-1,depthKey='',settleTimer=0,preloadTimer=0,mode=false,version=0,viewer=null,dead=false,pointer=null,skipClick=false;
 const faces=new Map(),abort=new AbortController(),signal=abort.signal;
 let prepared=null,idleWarm=0;
 const rowKey=row=>JSON.stringify(spec(row));
 const viewerOptions={animateReset:true,mouseDragOnly:true,enableWear:false,motionGloss:true,modelURL:name=>modelBase+name+'.glb'};
 function cancelWarmTimer(){clearTimeout(preloadTimer);if(idleWarm){cancelIdleCallback(idleWarm);idleWarm=0;}}
 function discardWarm(){if(!prepared)return;prepared=null;delete host.dataset.inspectionWarm;viewer?.close();}
 const listen=(el,type,fn,options={})=>el.addEventListener(type,fn,{...options,signal});
 const el=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
 const stack=el('div','cs-stack'),track=el('div','cs-track'),rail=el('div','cs-rail'),model=el('div','cs-model'),flatModel=el('div','cs-flat-model'),status=el('div','cs-status'),exit=el('button','cs-exit');
 stack.setAttribute('aria-hidden','true');stack.append(track);rail.tabIndex=0;rail.setAttribute('role','group');rail.setAttribute('aria-label','左右滑动切换游戏，点击中央卡带检视');model.tabIndex=flatModel.tabIndex=0;model.setAttribute('aria-label','旋转实体卡带');flatModel.setAttribute('aria-label','旋转数字展示卡');status.setAttribute('role','status');exit.type='button';exit.textContent='退出';exit.setAttribute('aria-label','退出360度检视');
 model.hidden=flatModel.hidden=status.hidden=exit.hidden=true;host.dataset.mode='shelf';host.replaceChildren(stack,rail,model,flatModel,status,exit);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');listen(reduced,'change',()=>{lastPosition=NaN;render();});
 function tiles(){rail.replaceChildren(...rows.map((r,i)=>{const t=el('button','cs-tile');t.type='button';t.dataset.index=i;t.tabIndex=-1;t.setAttribute('aria-label','检视 '+r.name);return t;}));}
 function kind(face,row){face.dataset.cartridgeKind=row.kind;face.classList.toggle('cs-flat-card',flat(row.kind));face.style.setProperty('--cs-shell',row.kind==='physical2'?'#951829':'#302f32');for(const theme of ['light','dark']){const p=shellProfile(gen(row.kind),theme);face.style.setProperty('--cs-shell-'+theme,p.side);face.style.setProperty('--cs-front-'+theme,p.base);}}
 function disposeFace(face){const image=face.querySelector('vault-face');image.shelfFace=false;image.releaseRaster();face.remove();}
 function warm(position){const mid=Math.round(position);
  for(const i of [mid,mid-1,mid+1,mid-2,mid+2,mid-3,mid+3].filter(i=>i>=0&&i<rows.length)){if(faces.has(i))continue;
   const face=el('span','cs-face'),edge=el('i','cs-edge'),image=faceElement(spec(rows[i]));image.shelfFace=true;image.reflect=true;image.shelfMaxPixels=matchMedia('(max-width: 700px)').matches?480:720;face.edge=edge;face.dataset.index=i;face.append(edge,image);kind(face,rows[i]);track.append(face);faces.set(i,face);void image.draw();
  }
  for(const [i,face] of faces)if(Math.abs(i-mid)>4){disposeFace(face);faces.delete(i);}
 }
 function paint(position){if(!width||mode||dead||position===lastPosition)return;lastPosition=position;
  const anchor=Math.floor(position),offset=(position-anchor)*width*.34,mid=Math.round(position);if(mid!==anchorKey){anchorKey=mid;warm(position);depthKey='';}
  track.style.transform='translate3d('+(-offset)+'px,0,0)';const key=Math.floor(position*2)+':'+(Number.isInteger(position*2)?'tie':'between');
  if(key!==depthKey){depthKey=key;[...faces.keys()].sort((a,b)=>Math.abs(a-position)-Math.abs(b-position)||a-b).forEach((i,j)=>{const face=faces.get(i),depth=String(rows.length-j);if(face.style.zIndex!==depth)face.style.zIndex=depth;});}
  for(const [i,face] of faces){const d=i-position,near=Math.abs(d)<1,poseKey=near?'near':anchor+':'+width;if(!near&&face.poseKey===poseKey)continue;const thin=face.classList.contains('cs-flat-card'),p=near?shelfTransform(d,width,offset,thin):shelfTransform(i-anchor,width,0,thin);face.edge.style.transform=p.edge;face.style.transform=p.transform;face.poseKey=poseKey;const gloss=shelfGloss(d,width);face.style.setProperty('--cs-gloss-x',gloss.position.toFixed(2)+'%');face.style.setProperty('--cs-gloss-opacity',reduced.matches?'0':gloss.opacity.toFixed(3));face.style.setProperty('--cs-gloss-angle',gloss.angle.toFixed(2)+'deg');}
 }
 const position=()=>step?clamp(rail.scrollLeft/step,0,Math.max(0,rows.length-1)):shown,index=()=>Math.round(position());
 function warmModel(){
  cancelWarmTimer();
  const row=rows[shown];if(dead||mode||!row)return;
  const key=rowKey(row);
  if(prepared?.key===key)return;
  discardWarm();
  if(flat(row.kind))return;
  // Only the settled physical card may allocate a single hidden viewer.
  // No GPU work on the homepage, during a drag, or on constrained devices.
  preloadTimer=setTimeout(()=>{
   if(dead||mode||rowKey(rows[shown])!==key)return;
   void warmInspectionModel(gen(row.kind),modelBase);
   if(document.hidden||navigator.connection?.saveData||(navigator.deviceMemory&&navigator.deviceMemory<=2))return;
   const prepare=async()=>{
    if(dead||mode||document.hidden||pointer||rowKey(rows[shown])!==key)return;
    const initial=faces.get(shown)?.querySelector('vault-face')?.inspectionFace();
    if(!initial)return;
    const task={key,promise:null};prepared=task;host.dataset.inspectionWarm='pending';
    task.promise=(async()=>{
     const {Viewer}=await import('./vendor/viewer.js');
     if(dead||prepared!==task)return false;
     if(!viewer)viewer=new Viewer(model,viewerOptions);
     const artwork=prepareInspectionFace(spec(row)).catch(()=>null);
     await viewer.show({id:row.id,generation:gen(row.kind),code:row.code||'',wear:0},artwork,false,initial);
     if(dead||prepared!==task||!viewer.texture)return false;
     await viewer.preparePrograms();
     return !dead&&prepared===task&&!!viewer.texture;
    })().catch(()=>false).then(ok=>{
     if(prepared===task){host.dataset.inspectionWarm=ok?'ready':'failed';}
     return ok;
    });
   };
   if(typeof requestIdleCallback==='function')idleWarm=requestIdleCallback(()=>{idleWarm=0;void prepare();});
   else void prepare();
  },450);
 }
 function commit(){clearTimeout(settleTimer);if(dead||mode||pointer?.moved||!rows.length)return;const i=index();if(i!==shown){shown=i;onSelect(rows[i].id);}warmModel();}
 function schedule(){cancelWarmTimer();clearTimeout(settleTimer);settleTimer=setTimeout(commit,140);}
 function render(){if(!frame&&step&&!mode)frame=requestAnimationFrame(()=>{frame=0;paint(position());});}
 function go(i,animate=true){if(!step||!rows.length)return;i=clamp(i,0,rows.length-1);rail.scrollTo({left:i*step,behavior:animate&&!reduced.matches?'smooth':'instant'});if(animate)schedule();else{lastPosition=NaN;paint(i);}}
 function measure(){if(dead)return;const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;const next=Math.min(w*(w<600?.50:.38),h*.49,292);if(next===width)return;width=next;step=Math.max(1,Math.round(width*.82));anchorKey=-1;depthKey='';lastPosition=NaN;rail.style.setProperty('--cs-step',step+'px');stack.style.setProperty('--cs-face',width+'px');warm(shown);for(const face of faces.values()){face.poseKey='';void face.querySelector('vault-face').draw();}if(!mode)go(shown,false);}
 const observer=new ResizeObserver(measure);observer.observe(host);
 // Theme changes redraw only the already-mounted physical face rasters. Artwork
 // stays cached, and the shelf pose and 360-degree viewer are left alone.
 const themeObserver=new MutationObserver(()=>{if(dead)return;viewer?.updateReferenceResin();for(const face of faces.values())if(!face.classList.contains('cs-flat-card'))void face.querySelector('vault-face').draw();});
 themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 function hit(x,y){return [...faces.keys()].sort((a,b)=>Math.abs(a-position())-Math.abs(b-position())).find(i=>{const r=faces.get(i).getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;});}
 listen(rail,'scroll',()=>{render();schedule();},{passive:true});listen(rail,'scrollend',()=>{render();commit();},{passive:true});
 listen(rail,'click',e=>{if(skipClick){skipClick=false;return;}const i=e.detail===0?Number(e.target.closest('.cs-tile')?.dataset.index):hit(e.clientX,e.clientY);if(!Number.isInteger(i))return;if(i===index()){if(i!==shown){shown=i;onSelect(rows[i].id);}void enter();}else go(i);});
 listen(rail,'pointerdown',e=>{if(!e.isPrimary||e.pointerType!=='mouse'||e.button!==0||mode)return;clearTimeout(settleTimer);cancelWarmTimer();skipClick=false;pointer={id:e.pointerId,x:e.clientX,y:e.clientY,origin:rail.scrollLeft,previous:rail.scrollLeft,time:e.timeStamp,speed:0,moved:false};});
 listen(rail,'pointermove',e=>{const p=pointer;if(!p||p.id!==e.pointerId)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;if(!p.moved){if(Math.hypot(dx,dy)<5)return;if(Math.abs(dx)<=Math.abs(dy)){pointer=null;return;}p.moved=true;rail.classList.add('dragging');rail.setPointerCapture(e.pointerId);}const next=dragScrollLeft(p.origin,p.x,e.clientX,(rows.length-1)*step),dt=Math.max(1,e.timeStamp-p.time);p.speed=.65*p.speed+.35*(next-p.previous)/dt;rail.scrollLeft=next;p.previous=next;p.time=e.timeStamp;});
 function end(e){const p=pointer;if(!p||p.id!==e.pointerId)return;pointer=null;rail.classList.remove('dragging');if(p.moved){skipClick=true;go(snapIndex(rail.scrollLeft,e.timeStamp-p.time>100?0:p.speed,step,rows.length));setTimeout(()=>skipClick=false,350);}}
 for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(rail,event,end);
 listen(rail,'keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(index()+(e.key==='ArrowRight'?1:-1));}else if(e.key==='Enter'||e.key===' '){e.preventDefault();void enter();}});
 function setMode(active){mode=active;host.dataset.mode=active?'model':'shelf';stack.hidden=rail.hidden=active;exit.hidden=!active;if(active)exit.focus({preventScroll:true});else rail.focus({preventScroll:true});}
 async function enter(){if(mode||dead||!rows.length)return;commit();const row=rows[shown];clearTimeout(settleTimer);cancelWarmTimer();
  const initial=faces.get(shown)?.querySelector('vault-face')?.inspectionFace();
  const started=performance.now(),task=prepared?.key===rowKey(row)?prepared:null;
  // Reuse the prepared viewer's existing raster promise, rather than requesting
  // the same high-resolution face again on the prepared path.
  let artwork=flat(row.kind)||!task?prepareInspectionFace(spec(row)).catch(()=>null):null;
  delete model.dataset.renderedAt;
  setMode(true);const token=++version;status.hidden=false;status.textContent='正在加载…';
  try{if(flat(row.kind)){const canvas=initial||await artwork;if(dead||token!==version)return;if(!canvas)throw Error('Missing face');showFlat(canvas,row.kind);status.hidden=true;
    if(initial)void artwork.then(full=>{if(!dead&&token===version&&full&&!full.missingArtwork)flatModel.querySelector('.cs-flat-front')?.replaceChildren(full);});
    return;}
   const ready=task?await task.promise:false;
   if(dead||token!==version)return;
   if(!ready){artwork??=prepareInspectionFace(spec(row)).catch(()=>null);discardWarm();if(!viewer){const {Viewer}=await import('./vendor/viewer.js');if(dead||token!==version)return;viewer=new Viewer(model,viewerOptions);}}
   prepared=null;delete host.dataset.inspectionWarm;
   model.hidden=false;
   if(ready){viewer.resize();viewer.render();}
   else await viewer.show({id:row.id,generation:gen(row.kind),code:row.code||'',wear:0},artwork,false,initial);
   if(token===version&&!dead){host.dataset.inspectionPath=ready?'prepared':'direct';host.dataset.inspectionMs=String(Math.round(performance.now()-started));status.hidden=true;}
  }catch{if(token===version&&!dead){status.hidden=false;status.textContent='模型加载失败，请退出后重试';}}
 }
 function showFlat(canvas,kind){flatModel.hidden=false;flatModel.replaceChildren();const card=el('div','cs-flat-model-card'),front=el('div','cs-flat-front'),back=el('div','cs-flat-back');front.append(canvas);back.textContent=kind==='unknown'?'EDITION UNKNOWN':'DIGITAL DOWNLOAD';card.append(front,back);for(const side of ['left','right','top','bottom']){const wall=el('i','cs-flat-wall '+side);wall.setAttribute('aria-hidden','true');card.append(wall);}flatModel.append(card);
  let yaw=0,pitch=0,start=null;const render=()=>{card.style.transform='rotateX('+pitch+'deg) rotateY('+yaw+'deg)';};
  flatModel.onpointerdown=e=>{if(!e.isPrimary)return;start={x:e.clientX,y:e.clientY};flatModel.setPointerCapture(e.pointerId);};flatModel.onpointermove=e=>{if(!start)return;yaw+=(e.clientX-start.x)*.7;pitch=clamp(pitch-(e.clientY-start.y)*.4,-70,70);start={x:e.clientX,y:e.clientY};render();};flatModel.onpointerup=flatModel.onpointercancel=flatModel.onlostpointercapture=()=>{start=null;};flatModel.ondblclick=()=>{yaw=pitch=0;render();};flatModel.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();yaw+=e.key==='ArrowLeft'?-30:30;render();}if(e.key==='Enter'){yaw=pitch=0;render();}};
 }
 function leave(){if(!mode)return;version++;discardWarm();viewer?.close();model.hidden=flatModel.hidden=status.hidden=true;flatModel.replaceChildren();setMode(false);go(shown,false);}
 listen(exit,'click',leave);listen(document,'keydown',e=>{if(mode&&e.key==='Escape'){e.preventDefault();e.stopPropagation();leave();}},{capture:true});
 tiles();measure();warmModel();
 return {update(next,id){if(dead)return;const old=rows,changed=next.length!==rows.length||next.some((r,i)=>r.id!==rows[i]?.id);rows=next;const target=Math.max(0,rows.findIndex(r=>r.id===id));
   if(changed){if(mode)leave();for(const face of faces.values())disposeFace(face);faces.clear();tiles();shown=target;anchorKey=-1;depthKey='';lastPosition=NaN;warm(shown);go(shown,false);warmModel();return;}
   let dirty=false;for(const [i,face] of faces){const r=rows[i],p=old[i];if(r.kind!==p.kind||r.name!==p.name||r.code!==p.code||r.region!==p.region||r.artwork.join('|')!==p.artwork.join('|')||(r.quickArtwork||[]).join('|')!==(p.quickArtwork||[]).join('|')){if(mode&&i===shown)leave();kind(face,r);const img=face.querySelector('vault-face');img.setFace(spec(r));void img.draw();face.poseKey='';dirty=true;}}
   if(target!==shown){if(mode)leave();shown=target;go(shown,false);warmModel();}else if(dirty){lastPosition=NaN;paint(position());warmModel();}
  },destroy(){dead=true;version++;clearTimeout(settleTimer);cancelWarmTimer();prepared=null;if(frame)cancelAnimationFrame(frame);observer.disconnect();themeObserver.disconnect();abort.abort();viewer?.destroy();for(const face of faces.values())disposeFace(face);faces.clear();host.replaceChildren();}};
}
