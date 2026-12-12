import {paintShelfShell} from '../shelf-material.js';
import {diagnostic} from './diagnostics.js';
import {RasterCache,cartridgeRasterKey} from '../raster-cache.js';
import {rasterSessionEpoch,readStoredRaster,writeStoredRaster} from '../raster-storage.js';

// Exact-resolution session cache backed by encrypted, disposable shelf rasters.
const shelfRasters=new RasterCache(24*1024*1024,canvas=>canvas.width*canvas.height*4,canvas=>{canvas.width=0;canvas.height=0;});
let rasterEpoch=rasterSessionEpoch();
function currentRasterEpoch(){const next=rasterSessionEpoch();if(next!==rasterEpoch){shelfRasters.clear();rasterEpoch=next;}return next;}
function copyRaster(source){
 const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
 const ctx=canvas.getContext('2d');if(!ctx)return null;ctx.drawImage(source,0,0);return canvas;
}
// Cache unavailability or a slow disk must never indefinitely block rendering.
async function diskRaster(key,width){
 let timer,expired=false;const read=async()=>{const blob=await readStoredRaster(key);if(!blob)return null;const bitmap=await createImageBitmap(blob);try{if(bitmap.width!==width||bitmap.height>width*2||bitmap.height<width)return null;return copyRaster(bitmap);}finally{bitmap.close();}};
 const pending=read().catch(()=>null).then(canvas=>{if(expired&&canvas){canvas.width=canvas.height=0;return null;}return canvas;});
 try{return await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(()=>{expired=true;resolve(null);},250);})]);}finally{clearTimeout(timer);}
}
export async function prepareInspectionFace(spec){
 const epoch=currentRasterEpoch(),key='inspection:'+cartridgeRasterKey(spec,false,672,false,'light');
 const stored=shelfRasters.get(key),hit=stored?copyRaster(stored):null;if(hit)return hit;
 const face=await paintFace(spec,false,672,true,false);
 if(epoch===currentRasterEpoch()&&!face.missingArtwork&&face.cacheableArtwork){const copy=copyRaster(face);if(copy)shelfRasters.set(key,copy);}
 return face;
}

// Geometry in the Mac card template's 672 × 992 coordinate space.
const images=new Map();
function readImage(url){
 return new Promise((resolve,reject)=>{
  const image=new Image();
  const timer=setTimeout(()=>{image.onload=image.onerror=null;image.removeAttribute('src');reject(new Error('Card image request timed out'));},1600);
  image.onload=()=>{clearTimeout(timer);resolve(image);};
  image.onerror=()=>{clearTimeout(timer);reject(new Error('Card image failed to load'));};
  if(/^https?:/.test(url))image.crossOrigin='anonymous';
  image.src=url;
 });
}
const offlineAsset=null;
function localCover(url){
 try{return new URL(url,document.baseURI).origin===location.origin;}catch{return false;}
}
async function coverURL(url){
 if(!offlineAsset||url.startsWith('data:'))return url;
 const data=await offlineAsset(url);
 if(typeof data!=='string'||!data)throw Error('Bundled cover is missing');
 return 'data:image/webp;base64,'+data;
}
function load(url){
 let ready=images.get(url);
 if(ready)images.delete(url);
 else{
  // A cold or resumed WebView can interrupt a local asset request. All faces
  // waiting for the same shell share the retry as well as the first request.
  ready=coverURL(url).then(readImage).catch(async error=>{
   // Remote catalog/CDN failures should fall through to the cached official
   // cover instead of spending another full timeout on the same URL.
   if(url.startsWith('data:')||!localCover(url))throw error;
   // Try the local WebView URL if the asset bridge itself is unavailable.
   await new Promise(resolve=>setTimeout(resolve,160));
   return readImage(url);
  }).catch(error=>{
   if(images.get(url)===ready)images.delete(url);
   throw error;
  });
 }
 images.set(url,ready);
 if(images.size>28)images.delete(images.keys().next().value);
 return ready;
}
// Apply a small edge correction only to low-resolution print artwork, before the text layer.
function coverDetailFilter() {
 const id='vault-cover-detail';
 if(!document.getElementById(id)){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width','0');svg.setAttribute('height','0');
  svg.style.position='absolute';svg.style.pointerEvents='none';svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<defs><filter id="vault-cover-detail" color-interpolation-filters="sRGB"><feConvolveMatrix order="3" kernelMatrix="0 -0.10 0 -0.10 1.40 -0.10 0 -0.10 0" preserveAlpha="true"/></filter></defs>';
  document.body.append(svg);
 }
 return 'url(#'+id+')';
}
export function cardLabel(release,region){
 const market=['HK','TW'].includes(region)?'CHT':region;
 const variants=release.variants[market]||[];
 const codes=[...new Set(variants.map(v=>v.code).filter(Boolean))];
 if(codes.length===1)return codes[0];
 const kinds=[...new Set((variants.length?variants:Object.values(release.variants).flat()).map(v=>v.format))];
 const kind=release.custom?(release.gen===1?'original':'switch2'):kinds.length===1?kinds[0]:'varies';
 return kind==='original'?'LA-H-XXXXX-'+(market||'XXX'):({switch2:'LB',enhanced:'LN',gameKey:'LP',varies:'LX'}[kind]+'-XXXXX-'+(market||'XXX')+'-X');
}
function writeCaption(ctx,text,size,bottom,weight){
 ctx.fillStyle='#fff7e6';ctx.textBaseline='bottom';
 const font=()=>(ctx.font=weight+' '+size+'px system-ui, sans-serif');
 font();
 const width=ctx.measureText(text).width;
 if(width>524)size=Math.max(size*.67,size*524/width);
 font();
 const lines=[''];
 for(const token of text.match(/[^\s\u3000-\u9fff\uac00-\ud7af]+\s*|./gu)||[]){
  const last=lines.length-1;
  if(lines.length===1 && lines[last] && ctx.measureText(lines[last]+token).width>524)lines.push(token.trimStart());
  else lines[last]+=token;
 }
 for(const line of lines.reverse()){ctx.fillText(line.trim(),74,bottom,524);bottom-=size*1.12}
 return bottom;
}
export function faceArt(release,region){
 const key=['TW','HK'].includes(region)?'CHT':region;
 const regional=release.regional[key];
 return regional?.original||regional?.fan ? regional : release;
}
// Start the preferred art and one same-origin fallback together, but honor
// the existing priority when choosing the result. Never fan out to every URL.
function warmCoverFallback(urls){
 if(!urls.length||localCover(urls[0]))return;
 const cached=urls.slice(1).find(localCover);
 if(cached)void load(cached).catch(()=>{});
}
function coverSources(release,region,fan,crop){
 const regional=faceArt(release,region);
 const art=regional===release?[release]:[regional,release];
 return [...(fan?art.map(source=>[source,source.fan,true]):[]),
  ...art.flatMap(source=>[
   ...(crop?[[source,source.cropped,false]]:[]),[source,source.original,false],...(source.alternates||[]).map(path=>[source,path,false])
  ])].filter(([,path],index,options)=>path&&options.findIndex(([,candidate])=>candidate===path)===index);
}
// Imported covers keep their source aspect ratio. A small background raster gives
// consistent soft edges on WebViews that do not implement the canvas blur filter.
function drawCustomCover(ctx,image,crop){
 const w=image.naturalWidth,h=image.naturalHeight;
 const fill=Math.max(576/w,718/h),fit=Math.min(576/w,718/h);
 if(!crop && fill>fit*1.005){
  const soft=document.createElement('canvas');soft.width=12;soft.height=15;
  const bg=soft.getContext('2d');
  bg.drawImage(image,(576-w*fill)/2*12/576,(718-h*fill)/2*15/718,w*fill*12/576,h*fill*15/718);
  ctx.drawImage(soft,48,71,576,718);
  ctx.fillStyle='rgba(0,0,0,.32)';ctx.fillRect(48,71,576,718);
 }
 const scale=crop?fill:fit;
 ctx.drawImage(image,336-w*scale/2,430-h*scale/2,w*scale,h*scale);
}
// The supplied reference is a third-party NSVault-derived shelf with a red
// console wordmark strip. Preserve the upstream whole-card shell and compose
// this extra label treatment before rasterizing the mirror or making a GLB texture.
function recordingLabel(ctx,image,gen,whole=true){
 const sx=image?.naturalWidth/672,sy=image?.naturalHeight/992;
 ctx.save();
 ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.clip();
 const band=164,artTop=71+band,artHeight=789-artTop;
 if(whole&&image)ctx.drawImage(image,48*sx,(789-artHeight)*sy,576*sx,artHeight*sy,48,artTop,576,artHeight);
 ctx.fillStyle='#e60012';ctx.fillRect(48,71,576,band);
 ctx.fillStyle='#141414';ctx.fillRect(48,789,576,86);
 function joy(x,y,h){
  const w=h*.46,g=h*.095,r=w*.48;
  ctx.fillStyle='white';
  ctx.beginPath();ctx.roundRect(x,y,w,h,[r,5,5,r]);ctx.fill();
  ctx.fillStyle='#e60012';ctx.beginPath();ctx.roundRect(x+6,y+6,w-12,h-12,[Math.max(1,r-6),1,1,Math.max(1,r-6)]);ctx.fill();
  ctx.fillStyle='white';ctx.beginPath();ctx.arc(x+w*.50,y+h*.29,h*.087,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.roundRect(x+w+g,y,w,h,[5,r,r,5]);ctx.fill();
  ctx.fillStyle='#e60012';ctx.beginPath();ctx.arc(x+w+g+w*.53,y+h*.64,h*.087,0,Math.PI*2);ctx.fill();
 }
 function spaced(text,x,y,spacing,font){
  ctx.font=font;ctx.textBaseline='middle';ctx.textAlign='left';ctx.fillStyle='white';
  for(const char of text){ctx.fillText(char,x,y);x+=ctx.measureText(char).width+spacing;}
 }
 if(gen===1){
  joy(128,105,93);
  spaced('NINTENDO',257,124,8,'700 27px Arial,sans-serif');
  spaced('SWITCH',257,168,2,'700 55px Arial,sans-serif');
 }else{
  joy(286,91,48);
  ctx.fillStyle='white';ctx.font='800 62px Arial,sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText('2',337,117);
  ctx.textAlign='center';ctx.font='700 16px Arial,sans-serif';ctx.fillText('NINTENDO',336,164);ctx.font='700 24px Arial,sans-serif';ctx.fillText('SWITCH',336,188);
 }
 ctx.restore();
}

function mirrorCanvas(canvas,width,height,reflectionHeight,gap){
 if(!reflectionHeight)return canvas;
 const ctx=canvas.getContext('2d'),strip=document.createElement('canvas');strip.width=width;strip.height=reflectionHeight;
 const mirror=strip.getContext('2d');if(!mirror)return canvas;
 mirror.translate(0,reflectionHeight);mirror.scale(1,-1);mirror.drawImage(canvas,0,height-reflectionHeight,width,reflectionHeight,0,0,width,reflectionHeight);
 ctx.resetTransform();ctx.drawImage(strip,0,height+gap);strip.width=strip.height=0;
 const top=height+gap,fade=ctx.createLinearGradient(0,top,0,canvas.height);fade.addColorStop(0,'rgba(0,0,0,.81)');fade.addColorStop(1,'black');
 ctx.globalCompositeOperation='destination-out';ctx.fillStyle=fade;ctx.fillRect(0,top,width,reflectionHeight);return canvas;
}
async function paintFlatFace(spec,width,reflect){
 const {release,displayKind}=spec,unknown=displayKind==='unknown';
 const source=release.original,urls=[source,...(release.alternates||[])].filter(Boolean);let image=null,preferred=false;
 warmCoverFallback(urls);
 for(const url of urls){image=await load(url).catch(()=>null);if(image){preferred=url===urls[0];break;}}
 const canvas=document.createElement('canvas'),height=width,reflectionHeight=reflect?Math.round(height*.28):0,gap=reflect?Math.max(1,Math.round(width/160)):0;
 canvas.width=width;canvas.height=height+gap+reflectionHeight;canvas.missingArtwork=!!source&&!image;canvas.cacheableArtwork=preferred;
 const ctx=canvas.getContext('2d');ctx.scale(width/672,width/672);ctx.imageSmoothingQuality='high';
 ctx.save();ctx.beginPath();ctx.roundRect(3,3,666,666,35);ctx.clip();
 ctx.fillStyle='#202a39';ctx.fillRect(0,0,672,672);
 if(image){const w=image.naturalWidth,h=image.naturalHeight,scale=Math.max(666/w,570/h);ctx.drawImage(image,336-w*scale/2,285-h*scale/2,w*scale,h*scale);}
 else{ctx.fillStyle='#334155';ctx.fillRect(0,0,672,570);ctx.font='700 46px system-ui';ctx.textAlign='center';ctx.fillStyle='white';ctx.fillText(release.name||'Game',336,310,610);}
 // A gallery-style display card, not a claim of a real retail voucher.
 ctx.fillStyle=unknown?'#52565c':'#e60012';ctx.fillRect(0,0,122,135);
 ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';
 if(!unknown){ctx.font='800 40px system-ui';ctx.fillText(release.gen===2?'Ⅱ':'◧',61,42);ctx.font='700 13px Arial';ctx.fillText('NINTENDO',61,79);ctx.font='800 18px Arial';ctx.fillText(release.gen===2?'SWITCH 2':'SWITCH',61,99);}
 else{ctx.font='700 15px system-ui';ctx.fillText('UNKNOWN',61,70);}
 // Die-cut hanging hole in the top center, matching the download-card silhouette.
 ctx.globalCompositeOperation='destination-out';ctx.beginPath();ctx.roundRect(268,37,136,26,13);ctx.arc(336,37,18,0,Math.PI*2);ctx.fill();ctx.globalCompositeOperation='source-over';
 ctx.fillStyle='#292b30';ctx.fillRect(0,580,672,92);
 ctx.fillStyle='#fff';ctx.textAlign='left';ctx.font='700 27px system-ui';ctx.fillText(unknown?'版本待确认':'数字版下载卡',28,610,616);
 ctx.font='500 16px system-ui';ctx.fillStyle='#ddd';ctx.fillText(unknown?'Edition not confirmed':'DIGITAL DOWNLOAD · DISPLAY CARD',28,642,616);
 ctx.restore();ctx.strokeStyle='rgba(255,255,255,.92)';ctx.lineWidth=4;ctx.beginPath();ctx.roundRect(3,3,666,666,35);ctx.stroke();
 return mirrorCanvas(canvas,width,height,reflectionHeight,gap);
}
export async function paintFace({release,region,code,fan,crop,language,base='',displayKind,format},small=false,width=672,retainSourcePixels=true,reflect=false,shelfTheme='light'){
 if(displayKind==='unknown'||displayKind?.startsWith('digital'))return paintFlatFace({release,displayKind},width,reflect);
 let art=release,parody=false,image,preferred=false;
 const sources=coverSources(release,region,fan,crop);
 const customCover=release.custom?.cover;
 if(displayKind&&!customCover)warmCoverFallback(sources.map(([,path])=>base+path));
 // Whole-card artwork already contains the shell. Avoid seven speculative
 // missing shell requests during warm-up; the vector fallback covers failures.
 const shellImage=release.whole||displayKind?Promise.resolve(null):load(base+'shell'+release.gen+'.webp').catch(()=>null);
 if(customCover){
  image=await load('data:image/jpeg;base64,'+customCover).catch(()=>null);
 }else for(const [source,path,isParody] of sources){
  const thumbnail=small&&width<=192&&!(crop&&!isParody&&source.bounds);
  image=await (thumbnail?load(base+'thumbs/'+path).catch(()=>load(base+path)):load(base+path)).catch(()=>null);
  if(image){art=source;parody=isParody;preferred=path===sources[0]?.[1];break}
 }
 const shell=art.whole&&image?null:await shellImage;
 const canvas=document.createElement('canvas');
 // Preserve the native sticker resolution through subsequent 3D transforms.
 if(image&&!small&&retainSourcePixels)width=Math.min(1344,Math.max(width,Math.ceil(image.naturalWidth*(art.whole?1:672/576))));
 const height=Math.round(width*992/672);
 const reflectionHeight=reflect?Math.round(height*.28):0;
 const gap=reflect?Math.max(1,Math.round(width/160)):0;
 canvas.width=width;canvas.height=height+gap+reflectionHeight;
 const ctx=canvas.getContext('2d');
 if(!ctx){
  diagnostic('cover.art',{result:'failed',phase:'cover-canvas',generation:release.gen});
  throw Error('Card canvas is unavailable');
 }
 canvas.missingArtwork=!image&&(!!customCover||sources.length>0);
 canvas.cacheableArtwork=!!image&&(preferred||!!customCover);
 if(canvas.missingArtwork)diagnostic('cover.art',{result:'missing',phase:'cover-source',generation:release.gen});
 ctx.imageSmoothingQuality='high';
 ctx.scale(width/672,height/992);
 if(shell)ctx.drawImage(shell,0,0,672,992);
 else if(!image||!art.whole){
  ctx.fillStyle=release.gen===2?'#bc1634':'#302f32';
  ctx.beginPath();ctx.roundRect(4,4,664,984,76);ctx.fill();
  ctx.fillStyle='#1a191a';
  ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.fill();
 }
 if(!displayKind&&!small && image && image.naturalWidth<=720)ctx.filter=coverDetailFilter();
 if(image && art.whole)ctx.drawImage(image,0,0,672,992);
 if(image && !art.whole){
  ctx.save();ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.clip();
  ctx.beginPath();ctx.rect(48,71,576,718);ctx.clip();
  if(release.custom){
   drawCustomCover(ctx,image,crop);
  }else if(crop&&!parody&&art.bounds){
   const [left,top,right,bottom]=art.bounds;
   const w=image.width*(right-left),h=image.height*(bottom-top);
   const scale=Math.max(576/w,718/h);
   ctx.drawImage(image,image.width*left,image.height*top,w,h,
    336-w*scale/2,430-h*scale/2,w*scale,h*scale);
  }else if(displayKind){const w=image.naturalWidth,h=image.naturalHeight,scale=Math.max(576/w,554/h);ctx.save();ctx.beginPath();ctx.rect(48,235,576,554);ctx.clip();ctx.drawImage(image,336-w*scale/2,512-h*scale/2,w*scale,h*scale);ctx.restore();}else ctx.drawImage(image,48,71,576,718);
  ctx.restore();
 }
 ctx.filter='none';
 if(image&&art.whole)recordingLabel(ctx,image,release.gen);
 if(displayKind&&!art.whole){
  recordingLabel(ctx,image,release.gen,false);
  // In dark shelves the shell silhouette and side wall already define its
  // volume; a bright painted outline looks like a UI border, not molded resin.
  if(shelfTheme!=='dark'){ctx.strokeStyle=release.gen===2?'#e94a5b':'#626164';ctx.lineWidth=5;ctx.beginPath();ctx.roundRect(8,8,656,976,72);ctx.stroke();}
  ctx.strokeStyle=release.gen===2?'#9b1028':'#181719';ctx.lineWidth=4;ctx.beginPath();ctx.roundRect(48,71,576,804,27);ctx.stroke();
  ctx.fillStyle=release.gen===2?'#a60c27':'#1c1b1e';ctx.beginPath();ctx.roundRect(225,40,222,20,5);ctx.fill();
  ctx.beginPath();ctx.moveTo(275,908);ctx.lineTo(397,908);ctx.lineTo(336,953);ctx.closePath();ctx.fill();
 }
 if(!image)writeCaption(ctx,release.custom?.name || release.titles?.[language] || release.name || release.english || '',52,530,600);
 if(parody){
  const name=lang=>((lang==='ja'||lang==='ko')&&release.titles[lang])||release.fanTitles?.[lang]||release.titles[lang]||release.english;
  const y=writeCaption(ctx,name(language),64,769,600);
  writeCaption(ctx,language==='en'?name('ja'):release.english.toUpperCase(),23,y-8,500);
 }
 ctx.font='700 35px monospace';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#f0f0f0';
 ctx.fillText((format==='gameKey'?'KEY · ':'')+(code||cardLabel(release,region)),336,832,552);
 if(reflect&&displayKind?.startsWith('physical'))paintShelfShell(ctx,release.gen,shelfTheme);
 if(reflect){
  // The mirror is static artwork. Rasterize its visible strip once with its face.
  const strip=document.createElement('canvas');
  strip.width=width;strip.height=reflectionHeight;
  const mirror=strip.getContext('2d');
  if(!mirror)return canvas;
  mirror.translate(0,reflectionHeight);mirror.scale(1,-1);
  mirror.drawImage(canvas,0,height-reflectionHeight,width,reflectionHeight,0,0,width,reflectionHeight);
  ctx.resetTransform();ctx.drawImage(strip,0,height+gap);
  strip.width=strip.height=0;
  const top=height+gap,mask=ctx.createLinearGradient(0,top,0,canvas.height);
  mask.addColorStop(0,'rgba(0,0,0,.81)');mask.addColorStop(1,'black');
  ctx.globalCompositeOperation='destination-out';ctx.fillStyle=mask;ctx.fillRect(0,top,width,reflectionHeight);
 }
 return canvas;
}
const visible=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  target.visible=isIntersecting;
  if(isIntersecting)target.draw();
  else if(!target.shelfFace&&!target.retainWhenHidden?.())target.releaseRaster();
 }
},{rootMargin:'100px'});
const sizes=new ResizeObserver(entries=>{
 for(const {target} of entries)if(target.visible)target.draw();
});
// A lightweight DOM face is present synchronously, independent of canvas or CORS.
function immediateFace(spec){
 const {release,displayKind,quickArtwork}=spec;
 const flat=displayKind==='unknown'||displayKind?.startsWith('digital');
 const node=document.createElement('div');node.className='cs-first-face'+(flat?' is-flat':'');node.dataset.generation=String(release.gen);
 const label=document.createElement('div');label.className='cs-first-label';label.textContent=release.gen===2?'NINTENDO SWITCH 2':'NINTENDO SWITCH';
 const art=document.createElement('div');art.className='cs-first-art';
 const title=document.createElement('span');title.textContent=release.name||release.english||'Game';art.append(title);
 const urls=[...new Set([...(quickArtwork||[]),release.original,...(release.alternates||[])].filter(Boolean))];
 if(urls.length){const img=document.createElement('img');img.alt='';img.decoding='async';let i=0;img.onerror=()=>{if(++i<urls.length)img.src=urls[i];else img.remove();};img.src=urls[i];art.append(img);}
 const code=document.createElement('div');code.className='cs-first-code';code.textContent=flat?'DIGITAL DOWNLOAD':(spec.code||'').trim();
 node.append(label,art,code);return node;
}
function disposeCanvas(node){if(node instanceof HTMLCanvasElement){node.width=0;node.height=0;}}
class VaultFace extends HTMLElement{
 token=0;
 retries=0;
 connectedCallback(){if(this.shelfFace&&!this.firstChild&&this.spec)this.append(immediateFace(this.spec));visible.observe(this);sizes.observe(this)}
 disconnectedCallback(){
  visible.unobserve(this);sizes.unobserve(this);this.visible=false;
  if(!this.shelfFace||!(this.firstChild instanceof HTMLCanvasElement)||this.firstChild.missingArtwork)this.releaseRaster();
 }
 releaseRaster(){
  clearTimeout(this.retry);
  this.retries=this.pixelWidth=0;this.token++;
  for(const child of this.children)disposeCanvas(child);
  this.replaceChildren();
 }
 setFace(spec,small=false){
  const keep=this.shelfFace&&this.spec?.displayKind===spec.displayKind&&this.firstChild;
  if(keep){clearTimeout(this.retry);this.retries=this.pixelWidth=0;this.token++;}
  else this.releaseRaster();
  this.spec=spec;this.small=small;
  if(this.shelfFace&&!this.firstChild)this.append(immediateFace(spec));
  if(this.visible)this.draw();
 }
 // Snapshot only a completed raster from the current exact face specification.
 // Remove the baked mirror from the copy; the inspection texture uses the
 // original 672:992 geometry. No stale region or edition can leak into it.
 inspectionFace(){
  const source=this.firstChild;
  if(!(source instanceof HTMLCanvasElement)||source.missingArtwork||source.faceSpec!==this.spec||!source.width)return null;
  const canvas=document.createElement('canvas');
  const flat=this.spec.displayKind==='unknown'||this.spec.displayKind?.startsWith('digital');
  canvas.width=source.width;canvas.height=Math.round(source.width*(flat?1:992/672));
  const context=canvas.getContext('2d');if(!context)return null;
  context.drawImage(source,0,0,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
  return canvas;
 }
 retryDraw(token){
  if(this.retries>=2)return;
  this.retry=setTimeout(()=>{
   if(token===this.token&&this.isConnected&&this.visible){this.pixelWidth=0;this.draw()}
  },300*++this.retries);
 }
 async draw(){
  if(!this.spec||!this.clientWidth)return;
  // Keep a full label for tilted faces. Tiny list thumbnails only need display resolution.
  const pixels = Math.ceil(this.clientWidth * devicePixelRatio);
  const width = Math.min(this.shelfMaxPixels||1344, this.small ? pixels : Math.ceil(pixels * 1.25));
  const theme=this.shelfFace&&document.documentElement.dataset.theme!=='light'?'dark':'light';
  if(width===this.pixelWidth&&theme===this.rasterTheme)return;
  this.pixelWidth=width;this.rasterTheme=theme;
  const token=++this.token;
  try{
   const epoch=currentRasterEpoch(),key=this.shelfFace?cartridgeRasterKey(this.spec,this.small,width,this.reflect,theme):null;
   const saved=key?shelfRasters.get(key):null;
   const hit=saved?copyRaster(saved):null;
   const disk=key&&!hit?await diskRaster(key,width):null;
   if(token!==this.token||epoch!==currentRasterEpoch()){disposeCanvas(disk);disposeCanvas(hit);return;}
   const canvas=hit||disk||await paintFace(this.spec,this.small,width,false,this.reflect,theme);
   if(token!==this.token||epoch!==currentRasterEpoch()){disposeCanvas(canvas);return;}
   canvas.dataset.rasterSource=hit?'memory':disk?'disk':'render';
   if(key&&!hit&&!canvas.missingArtwork){const copy=copyRaster(canvas);if(copy)shelfRasters.set(key,copy);}
   if(key&&!hit&&!disk&&canvas.cacheableArtwork&&!canvas.missingArtwork)void writeStoredRaster(key,canvas).then(ok=>{if(ok)canvas.dataset.rasterPersisted='true';});
   // A failed canvas image must never replace a working DOM cover.
   if(this.shelfFace&&canvas.missingArtwork){disposeCanvas(canvas);if(!this.firstChild)this.append(immediateFace(this.spec));this.retryDraw(token);return;}
   for(const child of this.children)disposeCanvas(child);
   canvas.faceSpec=this.spec;
   this.replaceChildren(canvas);
   if(canvas.missingArtwork)this.retryDraw(token);
   else this.retries=0;
  }catch(error){
   if(token!==this.token)return;
   if(!this.firstChild&&this.shelfFace)this.append(immediateFace(this.spec));
   if(!this.firstChild){
    const {release,region,fan,crop,base=''}=this.spec;
    const [art,path]=coverSources(release,region,fan,crop)[0]||[];
    const fallback=document.createElement('span');fallback.className='cover-fallback';
    fallback.style.backgroundImage='url("'+base+'shell'+release.gen+'.webp")';
    const picture=document.createElement('img');picture.alt='';
    picture.classList.toggle('whole',!!art?.whole);
    picture.style.objectFit=crop&&!art?.whole?'cover':'fill';
    const url=release.custom?.cover?'data:image/jpeg;base64,'+release.custom.cover:path?base+path:'';
    if(url){
     coverURL(url).catch(()=>url).then(source=>{picture.src=source});
     picture.onerror=()=>picture.remove();
     fallback.append(picture);
    }
    this.replaceChildren(fallback);
   }
   this.retryDraw(token);
   console.warn('Unable to draw cartridge face',error);
  }
 }
}
if(!customElements.get('vault-face'))customElements.define('vault-face',VaultFace);
export function faceElement(spec,small=false){
 const element=document.createElement('vault-face');element.setAttribute('aria-hidden','true');element.setFace(spec,small);return element;
}
