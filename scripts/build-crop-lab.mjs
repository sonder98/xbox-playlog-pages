import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {getPasswords,readVault} from './password.ts';
import {fetchPublicImageResponse,readPublicImageBytes} from './image-cache.ts';
import {measureArt,analyzeGroup,template,zoom} from '../src/crop-lab.ts';

const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const {old,target}=getPasswords(process.env);
const vault=await readVault(JSON.parse(await fs.readFile('dist/vault.json','utf8')),old,target);
const root='dist/assets/crop-v3';
await fs.mkdir(root,{recursive:true});
const index={};
let total=0,failed=0;
async function pool(list,fn){
 let next=0;
 await Promise.all(Array.from({length:5},async()=>{
  while(next<list.length){
   try{await fn(list[next++])}catch{failed++}
  }
 }));
}
for(const game of vault.records[0].games){
 if(!/fantasy life|幻想生活|final fantasy resonance|最终幻想.*共鸣|monster hunter rise|怪物猎人崛起|monster hunter stories 3|怪物猎人物语3|ace combat 8|皇牌空战8|baldur.s gate 3|博德之门3|onimusha.*sword|鬼武者.*剑/i.test(game.name))continue;
 const urls=[...new Set((game.achievements||[]).map(a=>a.image).filter(Boolean))];
 total+=urls.length;
 const rows=new Map();
 await pool(urls,async url=>{
  const response=await fetchPublicImageResponse(url);
  if(!response.ok){await response.body?.cancel();throw Error()}
  const bytes=await readPublicImageBytes(response);
  const {width:w,height:h}=await sharp(bytes).metadata();
  const pixels=new Uint8ClampedArray(await sharp(bytes).resize(96,96).toColourspace('srgb').ensureAlpha().raw().toBuffer());
  rows.set(url,{bytes,w,h,pixels,size:measureArt(pixels)});
 });
 const group=template(urls.map(u=>rows.get(u)?.size??null));
 const findings=group?null:analyzeGroup(new Map(urls.filter(u=>rows.has(u)).map(u=>[u,rows.get(u).pixels])));
 await pool([...rows.keys()],async url=>{
  const {bytes,w,h,size}=rows.get(url);
  const f=findings?.get(url);
  const subject=group?size:f?.size??1;
  const variants=[];
  const existing=new Map();
  for(const factor of [1,zoom(subject,group??subject,.80),zoom(subject,group??subject,.88)]){
   const side=Math.floor(Math.min(w,h)/factor);
   if(!existing.has(side)){
    const crop=sharp(bytes).extract({width:side,height:side,left:Math.floor((w-side)/2),top:Math.floor((h-side)/2)});
    const files=[];
    for(const width of [256,384]){
     const data=await crop.clone().resize(width,width).webp({quality:80,effort:4}).toBuffer();
     const key=hash(data);
     await fs.writeFile(root+'/'+key+'.webp',data);
     files.push({key,bytes:data.length});
    }
    existing.set(side,{factor,files});
   }
   variants.push(existing.get(side));
  }
  index[hash(url)]={w,h,bytes:bytes.length,subject,method:group&&subject<1?'纯色背景':f?.method||'保留原图',variants};
 });
}
await fs.writeFile('dist/crop-v3.json',JSON.stringify(index));
console.log('CROP_V3 '+JSON.stringify({total,failed,ready:Object.keys(index).length}));
if(!Object.keys(index).length)throw Error('No lab samples');
