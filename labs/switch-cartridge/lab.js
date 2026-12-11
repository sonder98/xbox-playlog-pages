import {faceElement,paintFace} from './vendor/card-face.js';
import {bindCardGloss} from './vendor/card-gloss.js';
import {getEdition,allowedKinds,kindLabel,normalizeKind} from './edition.js';
import {dragScrollLeft,swipeDirection,snapIndex,shelfTransform} from './gesture.js';
// NSVault mobile shelf geometry and reflection, adapted from app.js at the pinned revision.
// Native snap scrolling is the source of truth. Desktop mouse drag adds momentum.
const ROOT='https://raw.githubusercontent.com/GuLu-Mi/NSVault/926a4619c609652d25760079ba692b606cd2dfb9/';
const $=id=>document.getElementById(id);
// Demonstration choices only, not the user's ownership records.
const rows=[
 ['odyssey','Super Mario Odyssey','physical1','mario',57.5,'JPN'],
 ['animal','Animal Crossing: New Horizons','physical1','animal',122.0,'JPN'],
 ['breath','The Legend of Zelda: Breath of the Wild','physical1','botwus',148.4,'USA'],
 ['tears','The Legend of Zelda: Tears of the Kingdom','physical1','totk1',195.3,'JPN'],
 ['g-1ff19103a81488e3','Stardew Valley','digital1',null,150,''],
 ['kart','Mario Kart World','physical2','kart',35.4,'JPN'],
 ['kong','Donkey Kong Bananza','physical2','kong',32.0,'JPN'],
 ['g-31a5790fdcf643c7','Metroid Prime 4: Beyond','physical1','metroid',16.1,'JPN']
].map(([id,name,kind,hero,hours,region])=>({id,name,kind,hero,hours,region}));
const storageKey='playlog-cartridge-lab-v5-editions';
let choices={};try{const saved=JSON.parse(localStorage.getItem(storageKey)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))choices=saved;}catch{}
function edition(c){const choice=choices[c.id];const requested=normalizeKind(choice?.kind||c.kind);const kind=allowedKinds(c.id).includes(requested)?requested:'unknown';return getEdition(c.id,kind,choice?.region??c.region);}
const artURL=e=>e.cover?new URL('art/'+encodeURIComponent(e.cover)+'.jpg',location.href).href:'';
function heroURL(c){return c.hero?ROOT+'assets/overlay-'+c.hero+'.webp':artURL(edition(c));}
const mask='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 672 992"><rect x="4" y="4" width="664" height="984" rx="76" fill="white"/></svg>');
const spec=c=>{
 const e=edition(c),whole=!!e.asset;
 return {release:{id:c.id,gen:e.gen||1,name:c.name,english:c.name,regional:{},variants:{},original:whole?'assets/'+e.asset+'.webp':artURL(e),whole},code:e.code||'版本待确认',region:'',fan:false,crop:false,language:'en',base:whole?ROOT:'',glossMask:mask,displayKind:e.kind,format:e.format};
};
const rail=$('rail'),stack=$('stack'),track=$('track'),stage=$('stage');
const faces=new Map();
let depthKey='',lastPosition=NaN,settleTimer=0,measuredWidth=0;
let shown=3,width=0,step=0,frame=0,viewer=null,mode=false,version=0,pointer=null,skipClick=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function select(i,update=true){
 shown=clamp(Math.round(i),0,rows.length-1);const c=rows[shown];
 $('title').textContent=c.name;
 $('hours').textContent=c.hours.toFixed(1)+' 小时';$('range').textContent='示例游玩日期 2023.05.11 – 2026.12.05';
 $('fill').style.width=(c.hours/Math.max(...rows.map(x=>x.hours))*100)+'%';
 $('count').textContent=(shown+1)+' / '+rows.length+' · 示例卡带（非实际持有记录）';
 if(!$('hero').hidden){$('heroImg').src=heroURL(c);$('heroLabel').textContent=c.name;}
 if(update){$('calendar').replaceChildren(...Array.from({length:31},(_,j)=>{const day=document.createElement('span');day.className='day'+((j+shown*3)%7<2?' active':'');day.style.setProperty('--strength',(25+(j*13)%65)+'%');day.textContent=j+1;return day}));}
}
// Seven demo cards fit in a bounded warm raster cache. No DOM mount/unmount
// or fresh canvas allocation while a card travels along the gallery.
function applyFaceKind(face,c){
 const e=edition(c);face.classList.toggle('flat-card',e.flat);face.style.setProperty('--shell',e.kind==='physical2'?'#951829':'#302f32');
}
function mountFaces(){
 for(let i=0;i<rows.length;i++){
  if(faces.has(i))continue;
  const image=faceElement(spec(rows[i]));image.shelfFace=true;image.reflect=true;
  const face=document.createElement('span');face.className='face';face.dataset.index=i;
  applyFaceKind(face,rows[i]);
  face.edge=document.createElement('i');face.edge.className='face-edge';
  face.append(face.edge,image);track.append(face);faces.set(i,face);
 }
}
function paintStack(position){
 if(!width||mode||position===lastPosition)return;
 lastPosition=position;
 const anchor=Math.floor(position),fraction=position-anchor,offset=fraction*width*.34;
 // The flanks are linear beyond distance 1. Translate them together on the
 // compositor; only the two entering/leaving cards need a fresh 3D pose.
 track.style.transform='translate3d('+(-offset)+'px,0,0)';
 const key=Math.floor(position*2)+':'+(Number.isInteger(position*2)?'tie':'between');
 if(key!==depthKey){
  depthKey=key;
  const order=[...faces.keys()].sort((a,b)=>Math.abs(a-position)-Math.abs(b-position)||a-b);
  order.forEach((i,j)=>{const face=faces.get(i),depth=String(rows.length-j);if(face.style.zIndex!==depth)face.style.zIndex=depth;});
 }
 for(const [i,face] of faces){
  const d=i-position,near=Math.abs(d)<1;
  const poseKey=near?'near':anchor+':'+width;
  if(!near&&face.poseKey===poseKey)continue;
  const thin=face.classList.contains('flat-card');
  const p=near?shelfTransform(d,width,offset,thin):shelfTransform(i-anchor,width,0,thin);
  face.edge.style.transform=p.edge;face.style.transform=p.transform;face.poseKey=poseKey;
 }
}
function scrollPosition(){return step?clamp(rail.scrollLeft/step,0,rows.length-1):shown;}
function currentIndex(){return Math.round(scrollPosition());}
function commitSelection(){
 clearTimeout(settleTimer);settleTimer=0;
 if(mode||pointer?.moved)return;
 const i=currentIndex();if(i!==shown)select(i);
}
function scheduleSelection(){
 clearTimeout(settleTimer);settleTimer=setTimeout(commitSelection,140);
}
function renderScroll(){
 if(frame||!step||mode)return;
 frame=requestAnimationFrame(()=>{frame=0;paintStack(scrollPosition());});
}
function scrollToCard(i,animate=true){
 if(!step)return;
 i=clamp(i,0,rows.length-1);
 rail.scrollTo({left:i*step,behavior:animate&&!reduced.matches?'smooth':'instant'});
 if(!animate){clearTimeout(settleTimer);select(i);paintStack(i);}
 else scheduleSelection();
}
function measure(){
 const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
 // The supplied mobile recording shows a larger hero than the standalone NSVault app.
 // Keep the foreground shell size; shelfTransform supplies the reference gallery's outward-facing pose.
 width=Math.min(w*(w<600?.50:.38),h*.49,292);
 step=Math.max(1,Math.round(width*.82));
 if(measuredWidth===width)return;
 measuredWidth=width;lastPosition=NaN;depthKey='';
 rail.style.setProperty('--step',step+'px');stack.style.setProperty('--face',width+'px');
 mountFaces();
 for(const face of faces.values()){face.poseKey='';void face.querySelector('vault-face').draw();}
 if(!mode)scrollToCard(shown,false);
}
for(let i=0;i<rows.length;i++){const t=document.createElement('button');t.className='tile';t.dataset.index=i;t.setAttribute('aria-label',rows[i].name);rail.append(t);}
new ResizeObserver(measure).observe(stage);
rail.addEventListener('scroll',()=>{renderScroll();scheduleSelection();},{passive:true});
rail.addEventListener('scrollend',()=>{renderScroll();commitSelection();},{passive:true});
function hit(x,y){return [...faces.keys()].sort((a,b)=>Math.abs(a-rail.scrollLeft/step)-Math.abs(b-rail.scrollLeft/step)).find(i=>{const r=faces.get(i).getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;});}
bindCardGloss(rail,e=>faces.get(hit(e.clientX,e.clientY))?.querySelector('vault-face'),{touch:true});
rail.addEventListener('click',e=>{if(skipClick){skipClick=false;return;}const i=e.detail===0?Number(e.target.closest('.tile')?.dataset.index):hit(e.clientX,e.clientY);if(!Number.isInteger(i))return;if(i===currentIndex()){if(i!==shown)select(i);enterModel();}else scrollToCard(i);});
rail.addEventListener('wheel',e=>{if(e.ctrlKey||mode)return;if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();scrollToCard(currentIndex()+Math.sign(e.deltaY));}},{passive:false});
// Native touch scrolling and snap are deliberately restored. Only desktop
// mouse drag is simulated; the corrected gallery pose is independent of input.
rail.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.pointerType!=='mouse'||e.button!==0||mode)return;
 clearTimeout(settleTimer);
 skipClick=false;
 pointer={id:e.pointerId,startX:e.clientX,startY:e.clientY,origin:rail.scrollLeft,previous:rail.scrollLeft,time:e.timeStamp,speed:0,moved:false};
});
rail.addEventListener('pointermove',e=>{
 const p=pointer;if(!p||p.id!==e.pointerId)return;
 const dx=e.clientX-p.startX,dy=e.clientY-p.startY;
 if(!p.moved){
  if(Math.hypot(dx,dy)<5)return;
  if(Math.abs(dx)<=Math.abs(dy)){pointer=null;return;}
  p.moved=true;p.direction=swipeDirection(p.startX,e.clientX);
  rail.classList.add('dragging');rail.setPointerCapture(e.pointerId);
 }
 const next=dragScrollLeft(p.origin,p.startX,e.clientX,(rows.length-1)*step);
 const dt=Math.max(1,e.timeStamp-p.time);
 p.speed=.65*p.speed+.35*(next-p.previous)/dt;
 rail.scrollLeft=next;p.previous=next;p.time=e.timeStamp;
});
function endDrag(e){
 const p=pointer;if(!p||p.id!==e.pointerId)return;
 const target=snapIndex(rail.scrollLeft,e.timeStamp-p.time>100?0:p.speed,step,rows.length);
 pointer=null;rail.classList.remove('dragging');
 if(p.moved){
  rail.dataset.lastSwipeDirection=p.direction;
  skipClick=true;scrollToCard(target,true);setTimeout(()=>skipClick=false,350);
 }
}
rail.addEventListener('pointerup',endDrag);rail.addEventListener('pointercancel',endDrag);rail.addEventListener('lostpointercapture',endDrag);
rail.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();scrollToCard(currentIndex()+(e.key==='ArrowRight'?1:-1));}if(e.key==='Enter'){e.preventDefault();enterModel();}});
function setMode(active){mode=active;stage.dataset.mode=active?'model':'shelf';$('model').hidden=!active;stack.hidden=active;rail.hidden=active;$('exitModel').hidden=!active;if(active)$('exitModel').focus({preventScroll:true});else rail.focus({preventScroll:true});}
async function enterModel(){
 if(mode)return;commitSelection();setMode(true);const token=++version,c=rows[shown],status=$('modelStatus');status.hidden=false;status.textContent='正在加载原版 3D 模型…';
 try{
  if(edition(c).flat){if(viewer?.renderer?.domElement)viewer.renderer.domElement.hidden=true;await showFlatModel(c,token);if(token===version)status.hidden=true;return;}
  if(viewer?.renderer?.domElement)viewer.renderer.domElement.hidden=false;
  if(!viewer){const {Viewer}=await import('./vendor/viewer.js');if(token!==version)return;viewer=new Viewer($('model'),{animateReset:true,mouseDragOnly:true,modelURL:name=>ROOT+'windows/public/models/'+name+'.glb'});}
  if(token!==version)return;const image=paintFace(spec(c),false,672,true,false);await viewer.show({id:c.id,generation:edition(c).gen,code:edition(c).code,wear:0},image);
  if(token===version)status.hidden=true;
 }catch(error){if(token===version){status.hidden=false;status.textContent='模型加载失败，请返回陈列架后重试。';console.error(error);}}
}
function leaveModel(){version++;$('flatModel').hidden=true;$('flatModel').replaceChildren();viewer?.close();$('modelStatus').hidden=true;setMode(false);requestAnimationFrame(()=>scrollToCard(shown,false));}
// A digital download card is a printed, thin display object, not a GLB cartridge.
async function showFlatModel(c,token){
 const canvas=await paintFace(spec(c),false,672,true,false);
 if(token!==version)return;
 const host=$('flatModel');host.hidden=false;host.replaceChildren();
 const card=document.createElement('div');card.className='flat-model-card';
 const front=document.createElement('div');front.className='flat-model-front';front.append(canvas);
 const back=document.createElement('div');back.className='flat-model-back';back.textContent=edition(c).digital?'DIGITAL DOWNLOAD':'EDITION UNKNOWN';
 card.append(front,back);
 for(const side of ['left','right','top','bottom']){const wall=document.createElement('i');wall.className='flat-model-wall '+side;wall.setAttribute('aria-hidden','true');card.append(wall);}
 host.append(card);
 let yaw=0,pitch=0,start=null;
 const render=()=>{card.style.transform='rotateX('+pitch+'deg) rotateY('+yaw+'deg)';};
 host.onpointerdown=e=>{if(!e.isPrimary)return;start={x:e.clientX,y:e.clientY};host.setPointerCapture(e.pointerId);};
 host.onpointermove=e=>{if(!start)return;yaw+=(e.clientX-start.x)*.7;pitch=clamp(pitch-(e.clientY-start.y)*.4,-70,70);start={x:e.clientX,y:e.clientY};render();};
 host.onpointerup=host.onpointercancel=host.onlostpointercapture=()=>{start=null;};
 host.ondblclick=()=>{yaw=pitch=0;render();};
 host.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();yaw+=e.key==='ArrowLeft'?-30:30;render();}if(e.key==='Enter'){yaw=pitch=0;render();}};
}
// The lab's version management is separate from the read-only game detail.
const manager=$('manageDialog');
function renderManagement(){
 const query=$('manageSearch').value.trim().toLowerCase(),filter=$('manageFilter').value;
 const confirmed=rows.filter(c=>edition(c).kind!=='unknown').length;
 $('manageCount').textContent=confirmed+' / '+rows.length+' 已确认';
 const list=rows.map((c,i)=>({c,i,e:edition(c)})).filter(({c,e})=>c.name.toLowerCase().includes(query)&&(filter==='all'||(filter==='unknown'?e.kind==='unknown':e.kind!=='unknown')));
 $('manageList').replaceChildren(...list.map(({c,i,e})=>{
  const row=document.createElement('div');row.className='manage-row';
  const label=document.createElement('label');label.htmlFor='manageKind-'+i;label.textContent=c.name;
  const select=document.createElement('select');select.id=label.htmlFor;
  for(const k of allowedKinds(c.id)){const o=document.createElement('option');o.value=k;o.textContent=k==='unknown'?'未确认':kindLabel[k];select.append(o);}
  select.value=e.kind;select.onchange=()=>editEdition(i,select.value);
  row.append(label,select);return row;
 }));
 if(!list.length){const empty=document.createElement('p');empty.className='manage-empty';empty.textContent='没有匹配的游戏';$('manageList').append(empty);}
}
function editEdition(i,kind){
 if(mode)return;
 const c=rows[i];if(!c||!allowedKinds(c.id).includes(kind))return;
 const old=choices[c.id];
 // Preserve the sample's existing region without exposing an extra field.
 choices[c.id]={kind,region:old?.region??c.region};
 try{localStorage.setItem(storageKey,JSON.stringify(choices));$('manageStatus').textContent='已保存';}
 catch{choices[c.id]=old; if(!old)delete choices[c.id];$('manageStatus').textContent='保存失败';renderManagement();return;}
 const face=faces.get(i);
 if(face){applyFaceKind(face,c);const img=face.querySelector('vault-face');img.setFace(spec(c));void img.draw();face.poseKey='';lastPosition=NaN;paintStack(scrollPosition());}
 if(i===shown&&!$('hero').hidden){$('heroImg').src=heroURL(c);}
 renderManagement();
}
$('openManage').onclick=()=>{if(mode)leaveModel();commitSelection();$('manageStatus').textContent='';renderManagement();manager.showModal();};
$('closeManage').onclick=()=>manager.close();
$('manageSearch').oninput=renderManagement;$('manageFilter').onchange=renderManagement;
$('exitModel').onclick=leaveModel;
function layout(name){$('layout').dataset.layout=name;$('hero').hidden=name==='a';if(name==='b'){const c=rows[shown];$('heroImg').src=heroURL(c);$('heroLabel').textContent=c.name;}$('layoutA').setAttribute('aria-pressed',String(name==='a'));$('layoutB').setAttribute('aria-pressed',String(name==='b'));}
$('layoutA').onclick=()=>layout('a');$('layoutB').onclick=()=>layout('b');
$('theme').onclick=()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mode&&!manager.open)leaveModel();});
select(shown);measure();
