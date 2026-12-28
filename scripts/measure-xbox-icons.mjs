import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {getPasswords,readVault} from './password.ts';
import {fetchPublicImageResponse,readPublicImageBytes,imageSource} from './image-cache.ts';

const {old,target}=getPasswords(process.env);
const vault=await readVault(JSON.parse(await readFile('dist/vault.json','utf8')),old,target);
const games=(vault.records[0]?.games||[]).filter(g=>!g.officialHidden&&g.achievements?.length);
const sets=games.map(g=>[...new Set(g.achievements.map(a=>imageSource(a.image)).filter(u=>u&&!u.includes('exophase.com')))]);
const urls=[...new Set([0,.5,.99].flatMap(f=>sets.map(s=>s[Math.floor(f*s.length)]).filter(Boolean)))].slice(0,240);
import {measureArt,analyzeGroup,template,zoom} from '../src/crop-lab.ts';
import {convertImage} from './image-cache.ts';
const counts=new Map(),samples=new Map();
const stop=Date.now()+90000;
let index=0,failed=0,ok=0;
async function worker(){
 while(index<urls.length&&Date.now()<stop){
  const url=urls[index++];
  try{
   const res=await fetchPublicImageResponse(url);
   if(!res.ok){await res.body?.cancel();failed++;continue}
   const bytes=await readPublicImageBytes(res);
   const {width,height}=await sharp(bytes,{limitInputPixels:32000000}).metadata();
   if(!width||!height){failed++;continue}
   const pixels=new Uint8ClampedArray(await sharp(bytes).resize(96,96).toColourspace('srgb').ensureAlpha().raw().toBuffer());
   samples.set(url,{bytes,width,height,pixels,size:measureArt(pixels)});
   const key=width+'x'+height;
   counts.set(key,1+(counts.get(key)||0));ok++;
  }catch{failed++}
 }
}
await Promise.all(Array.from({length:5},worker));
console.log('XBOX_ICON_DIMENSIONS '+JSON.stringify({ok,failed,sizes:Object.fromEntries(counts)}));

const scales=new Map();
for(const set of sets){
 const ids=set.filter(id=>samples.has(id));
 const group=template(ids.map(id=>samples.get(id).size));
 const findings=group?null:analyzeGroup(new Map(ids.map(id=>[id,samples.get(id).pixels])));
 for(const id of ids){
  const size=group?samples.get(id).size:findings.get(id)?.size;
  scales.set(id,zoom(size,group??size,.88));
 }
}
const widths=[168,128,256,384,512];
const stats=new Map(widths.map(w=>[w,[]]));
let enlarged=0,n=0,original=0;
for(const [id,{bytes,width,height}] of samples){
 const scale=scales.get(id)||1;
 if(scale>1)enlarged++;
 const side=Math.floor(Math.min(width,height)/scale);
 const region={left:Math.floor((width-side)/2),top:Math.floor((height-side)/2),width:side,height:side};
 original+=bytes.length;
 for(let j=0;j<widths.length;j++){
  const w=widths[(j+n)%widths.length];
  const start=performance.now();
  const buf=w===168?await convertImage(bytes,w):await sharp(bytes).extract(region).resize(w,w,{withoutEnlargement:true}).webp({quality:80,effort:4}).toBuffer();
  stats.get(w).push({bytes:buf.length,ms:performance.now()-start});
 }
 n++;
}
console.log('XBOX_WALL_SAMPLE '+JSON.stringify({n,enlarged,original}));
for(const [w,rows] of stats){
 const total=key=>Math.round(rows.reduce((sum,r)=>sum+r[key],0));
 const p95=key=>rows.map(r=>r[key]).sort((a,b)=>a-b)[Math.floor(.95*rows.length)];
 console.log('XBOX_WALL_WEBP '+JSON.stringify({w,bytes:total('bytes'),ms:total('ms'),p95bytes:p95('bytes'),p95ms:p95('ms')}));
}
