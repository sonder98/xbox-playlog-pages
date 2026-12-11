import {faceElement,paintFace} from './vendor/card-face.js';
import {bindCardGloss} from './vendor/card-gloss.js';
import {dragScrollLeft,swipeDirection,snapIndex,shelfTransform} from './gesture.js';
// NSVault mobile shelf geometry and reflection, adapted from app.js at the pinned revision.
// Native snap scrolling is the source of truth. Desktop mouse drag adds momentum.
const ROOT='https://raw.githubusercontent.com/GuLu-Mi/NSVault/926a4619c609652d25760079ba692b606cd2dfb9/';
const $=id=>document.getElementById(id);
const rows=[
 ['Super Mario Odyssey',1,'mario','LA-H-AAACA-JPN',57.5],
 ['Animal Crossing: New Horizons',1,'animal','LA-H-ACBAA-JPN',122.0],
 ['The Legend of Zelda: Breath of the Wild',1,'botwus','LA-H-AAAAA-USA',148.4],
 ['The Legend of Zelda: Tears of the Kingdom',1,'totk1','LA-H-AXN7A-JPN',195.3],
 ['Mario Kart World',2,'kart','LB-AAAAA-JPN-X',35.4],
 ['Donkey Kong Bananza',2,'kong','LB-AAVHA-JPN-X',32.0],
 ['Metroid Prime 4: Beyond',1,'metroid','LA-H-XXXXX-JPN',16.1]
].map(([name,generation,asset,code,hours],i)=>({id:'demo-'+i,name,generation,asset,code,hours}));
const mask='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 672 992"><rect x="4" y="4" width="664" height="984" rx="76" fill="white"/></svg>');
const spec=c=>({release:{id:c.id,gen:c.generation,name:c.name,english:c.name,regional:{},variants:{},original:'assets/'+c.asset+'.webp',whole:true},code:c.code,region:'',fan:false,crop:false,language:'en',base:ROOT,glossMask:mask});
const rail=$('rail'),stack=$('stack'),track=$('track'),stage=$('stage');
const faces=new Map();
let depthKey='',lastPosition=NaN,settleTimer=0,measuredWidth=0;
let shown=3,width=0,step=0,frame=0,viewer=null,mode=false,version=0,pointer=null,skipClick=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function select(i,update=true){
 shown=clamp(Math.round(i),0,rows.length-1);const c=rows[shown];
 $('title').textContent=c.name;$('generation').textContent='NS'+c.generation+' 卡带';$('generation').classList.toggle('ns2',c.generation===2);
 $('hours').textContent=c.hours.toFixed(1)+' 小时';$('range').textContent='示例游玩日期 2023.05.11 – 2026.12.05';
 $('fill').style.width=(c.hours/Math.max(...rows.map(x=>x.hours))*100)+'%';
 $('count').textContent=(shown+1)+' / '+rows.length+' · 示例卡带（非实际持有记录）';
 if(!$('hero').hidden){$('heroImg').src=ROOT+'assets/overlay-'+c.asset+'.webp';$('heroLabel').textContent=c.name;}
 $('prev').disabled=shown===0;$('next').disabled=shown===rows.length-1;
 if(update){$('calendar').replaceChildren(...Array.from({length:31},(_,j)=>{const day=document.createElement('span');day.className='day'+((j+shown*3)%7<2?' active':'');day.style.setProperty('--strength',(25+(j*13)%65)+'%');day.textContent=j+1;return day}));}
}
// Seven demo cards fit in a bounded warm raster cache. No DOM mount/unmount
// or fresh canvas allocation while a card travels along the gallery.
function mountFaces(){
 for(let i=0;i<rows.length;i++){
  if(faces.has(i))continue;
  const image=faceElement(spec(rows[i]));image.shelfFace=true;image.reflect=true;
  const face=document.createElement('span');face.className='face';face.dataset.index=i;
  face.style.setProperty('--shell',rows[i].generation===2?'#951829':'#302f32');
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
  const p=near?shelfTransform(d,width,offset):shelfTransform(i-anchor,width);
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
function setMode(active){mode=active;stage.dataset.mode=active?'model':'shelf';$('model').hidden=!active;stack.hidden=active;rail.hidden=active;$('toggle3d').setAttribute('aria-pressed',String(active));$('toggle3d').textContent=active?'‹ 返回陈列架':'360° 模式 ↗';$('hint').textContent=active?'拖动旋转 360° · 双击复位':'左右滑动切换 · 点击卡带 360° 查看';$('prev').hidden=active;$('next').hidden=active;}
async function enterModel(){
 if(mode)return;commitSelection();setMode(true);const token=++version,c=rows[shown],status=$('modelStatus');status.hidden=false;status.textContent='正在加载原版 3D 模型…';
 try{
  if(!viewer){const {Viewer}=await import('./vendor/viewer.js');if(token!==version)return;viewer=new Viewer($('model'),{animateReset:true,mouseDragOnly:true,modelURL:name=>ROOT+'windows/public/models/'+name+'.glb'});}
  if(token!==version)return;const image=paintFace(spec(c),false,672,true,false);await viewer.show({id:c.id,generation:c.generation,code:c.code,wear:0},image);
  if(token===version)status.hidden=true;
 }catch(error){if(token===version){status.hidden=false;status.textContent='模型加载失败，请返回陈列架后重试。';console.error(error);}}
}
function leaveModel(){version++;viewer?.close();$('modelStatus').hidden=true;setMode(false);requestAnimationFrame(()=>scrollToCard(shown,false));}
$('toggle3d').onclick=()=>mode?leaveModel():enterModel();$('prev').onclick=()=>scrollToCard(currentIndex()-1);$('next').onclick=()=>scrollToCard(currentIndex()+1);
function layout(name){$('layout').dataset.layout=name;$('hero').hidden=name==='a';if(name==='b'){const c=rows[shown];$('heroImg').src=ROOT+'assets/overlay-'+c.asset+'.webp';$('heroLabel').textContent=c.name;}$('layoutA').setAttribute('aria-pressed',String(name==='a'));$('layoutB').setAttribute('aria-pressed',String(name==='b'));}
$('layoutA').onclick=()=>layout('a');$('layoutB').onclick=()=>layout('b');
$('theme').onclick=()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mode)leaveModel();});
select(shown);measure();
