import {faceElement,paintFace} from './vendor/card-face.js';
import {bindCardGloss} from './vendor/card-gloss.js';
import {dragScrollLeft,swipeDirection,snapIndex} from './gesture.js';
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
const faces=new Map(),recent=new Map();
let shown=3,width=0,step=0,radius=4,frame=0,viewer=null,mode=false,version=0,pointer=null,skipClick=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function select(i,update=true){
 shown=clamp(Math.round(i),0,rows.length-1);const c=rows[shown];
 $('title').textContent=c.name;$('generation').textContent='NS'+c.generation+' 卡带';$('generation').classList.toggle('ns2',c.generation===2);
 $('hours').textContent=c.hours.toFixed(1)+' 小时';$('range').textContent='示例游玩日期 2023.05.11 – 2026.12.05';
 $('fill').style.width=(c.hours/Math.max(...rows.map(x=>x.hours))*100)+'%';
 $('count').textContent=(shown+1)+' / '+rows.length+' · 示例卡带（非实际持有记录）';
 $('heroImg').src=ROOT+'assets/overlay-'+c.asset+'.webp';$('heroLabel').textContent=c.name;
 $('prev').disabled=shown===0;$('next').disabled=shown===rows.length-1;
 if(update){$('calendar').replaceChildren(...Array.from({length:31},(_,j)=>{const day=document.createElement('span');day.className='day'+((j+shown*3)%7<2?' active':'');day.style.setProperty('--strength',(25+(j*13)%65)+'%');day.textContent=j+1;return day}));}
}
function cardPose(distance,w,shift=0){
 const side=Math.sign(distance),dist=Math.abs(distance),near=Math.min(dist,1);
 const turn=near*near*(3-2*near),angle=-side*55*turn;
 const x=side*w*(near*.93+Math.max(0,dist-1)*.34)+shift;
 return {transform:'translate(-50%,-50%) translateX('+x+'px) perspective('+w*4.2+'px) rotateY('+angle+'deg) scale('+(1-turn*.086)+')',edge:'translateX('+(-Math.tan(angle*Math.PI/180)*w*.058)+'px)'};
}
function paintStack(position){
 if(!width||mode)return;
 const start=Math.max(0,Math.ceil(position-radius)),end=Math.min(rows.length-1,Math.floor(position+radius));
 const anchor=Math.floor(position),shift=(position-anchor)*width*.34;track.style.transform='translate3d('+(-shift)+'px,0,0)';
 for(const [i,face] of faces){if(i<start||i>end){face.remove();faces.delete(i);recent.set(i,face);if(recent.size>4){const first=recent.keys().next().value;recent.get(first).querySelector('vault-face').releaseRaster();recent.delete(first);}}}
 for(let i=start;i<=end;i++){
  const d=i-position,dist=Math.abs(d);let face=faces.get(i);
  if(!face&&recent.has(i)){face=recent.get(i);recent.delete(i);faces.set(i,face);track.append(face);}
  if(!face){const image=faceElement(spec(rows[i]));image.shelfFace=true;image.reflect=true;face=document.createElement('span');face.className='face';face.dataset.index=i;face.style.setProperty('--shell',rows[i].generation===2?'#951829':'#302f32');face.edge=document.createElement('i');face.edge.className='face-edge';face.append(face.edge,image);track.append(face);faces.set(i,face);}
  face.style.zIndex=String(dist<1?1001-Math.round(dist):999-Math.abs(i-anchor));
  const p=cardPose(d,width,shift);face.edge.style.transform=p.edge;face.style.transform=p.transform;
 }
}
function scrollToCard(i,animate=true){
 if(!step)return;rail.scrollTo({left:clamp(i,0,rows.length-1)*step,behavior:animate&&!reduced.matches?'smooth':'instant'});if(!animate){select(i);paintStack(i);}
}
function measure(){
 const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
 // The supplied mobile recording shows a larger hero than the standalone NSVault app.
 // Keep its original projection but scale the foreground shell to about 46% of the phone.
 width=Math.min(w*(w<600?.50:.38),h*.49,292);
 radius=Math.max(2,1+(w/2/width+.4-.93)/.34);
 step=Math.max(1,Math.round(width*.82));
 rail.style.setProperty('--step',step+'px');stack.style.setProperty('--face',width+'px');
 if(!mode)scrollToCard(shown,false);
}
for(let i=0;i<rows.length;i++){const t=document.createElement('button');t.className='tile';t.dataset.index=i;t.setAttribute('aria-label',rows[i].name);rail.append(t);}
new ResizeObserver(measure).observe(stage);
rail.addEventListener('scroll',()=>{if(frame||!step||mode)return;frame=requestAnimationFrame(()=>{frame=0;const position=rail.scrollLeft/step;paintStack(position);const i=Math.round(position);if(i!==shown)select(i);});},{passive:true});
function hit(x,y){return [...faces.keys()].sort((a,b)=>Math.abs(a-rail.scrollLeft/step)-Math.abs(b-rail.scrollLeft/step)).find(i=>{const r=faces.get(i).getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;});}
bindCardGloss(rail,e=>faces.get(hit(e.clientX,e.clientY))?.querySelector('vault-face'),{touch:true});
rail.addEventListener('click',e=>{if(skipClick){skipClick=false;return;}const i=e.detail===0?Number(e.target.closest('.tile')?.dataset.index):hit(e.clientX,e.clientY);if(!Number.isInteger(i))return;if(i===shown)enterModel();else scrollToCard(i);});
rail.addEventListener('wheel',e=>{if(e.ctrlKey||mode)return;if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();scrollToCard(shown+Math.sign(e.deltaY));}},{passive:false});
// Normalize horizontal gestures ourselves instead of relying on browser-specific
// scroll direction. A leftward finger movement advances to the right-hand card;
// a rightward movement returns to the left-hand card. Vertical page scrolling stays native.
rail.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0)||mode)return;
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
 pointer=null;rail.classList.remove('dragging');
 if(p.moved){
  const target=snapIndex(rail.scrollLeft,p.speed,step,rows.length);
  rail.dataset.lastSwipeDirection=p.direction;
  skipClick=true;scrollToCard(target,true);setTimeout(()=>skipClick=false,350);
 }
}
rail.addEventListener('pointerup',endDrag);rail.addEventListener('pointercancel',endDrag);rail.addEventListener('lostpointercapture',endDrag);
rail.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();scrollToCard(shown+(e.key==='ArrowRight'?1:-1));}if(e.key==='Enter'){e.preventDefault();enterModel();}});
function setMode(active){mode=active;stage.dataset.mode=active?'model':'shelf';$('model').hidden=!active;stack.hidden=active;rail.hidden=active;$('toggle3d').setAttribute('aria-pressed',String(active));$('toggle3d').textContent=active?'‹ 返回陈列架':'360° 模式 ↗';$('hint').textContent=active?'拖动旋转 360° · 双击复位':'左右滑动切换 · 点击卡带 360° 查看';$('prev').hidden=active;$('next').hidden=active;}
async function enterModel(){
 if(mode)return;setMode(true);const token=++version,c=rows[shown],status=$('modelStatus');status.hidden=false;status.textContent='正在加载原版 3D 模型…';
 try{
  if(!viewer){const {Viewer}=await import('./vendor/viewer.js');if(token!==version)return;viewer=new Viewer($('model'),{animateReset:true,mouseDragOnly:true,modelURL:name=>ROOT+'windows/public/models/'+name+'.glb'});}
  if(token!==version)return;const image=paintFace(spec(c),false,672,true,false);await viewer.show({id:c.id,generation:c.generation,code:c.code,wear:0},image);
  if(token===version)status.hidden=true;
 }catch(error){if(token===version){status.hidden=false;status.textContent='模型加载失败，请返回陈列架后重试。';console.error(error);}}
}
function leaveModel(){version++;viewer?.close();$('modelStatus').hidden=true;setMode(false);requestAnimationFrame(()=>scrollToCard(shown,false));}
$('toggle3d').onclick=()=>mode?leaveModel():enterModel();$('prev').onclick=()=>scrollToCard(shown-1);$('next').onclick=()=>scrollToCard(shown+1);
function layout(name){$('layout').dataset.layout=name;$('hero').hidden=name==='a';$('layoutA').setAttribute('aria-pressed',String(name==='a'));$('layoutB').setAttribute('aria-pressed',String(name==='b'));}
$('layoutA').onclick=()=>layout('a');$('layoutB').onclick=()=>layout('b');
$('theme').onclick=()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mode)leaveModel();});
select(shown);measure();
