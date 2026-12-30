import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {getPasswords,readVault} from './password.ts';
import {imageSource,fetchPublicImageResponse,readPublicImageBytes} from './image-cache.ts';
import {locate,W,H} from './wall-locator.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const {old,target}=getPasswords(process.env);
const vault=await readVault(JSON.parse(await fs.readFile('dist/vault.json','utf8')),old,target);
const root='dist/assets/crop-v4';
await fs.mkdir(root,{recursive:true});
const catalog={};
const previous=JSON.parse(await fs.readFile('dist/crop-v4.json','utf8').catch(()=>'{}'));
const existing=new Set(await fs.readdir(root));
const report={games:0,detected:0,kept:0,generated:0,missing:0};
const checks=[/stardew|星露谷/i,/octopath.*(ii|2)|歧路旅人.*2/i,/assassin.*odyssey|刺客信条.*奥德赛/i,/assassin.*mirage|刺客信条.*幻景/i,/richman\s*11|大富翁\s*11/i,/hades\s*(ii|2)|哈迪斯\s*2/i,/onimusha|鬼武者/i,/baldur|博德之门/i,/monster hunter stories 3/i,/ace combat 8/i,/fantasy life/i,/monster hunter rise/i,/final fantasy resonance/i,/where winds meet|燕云十六声/i];
async function pool(list,fn){
 let next=0;
 await Promise.all(Array.from({length:8},async()=>{while(next<list.length)await fn(list[next++])}));
}
async function sample(row){
 try{
  const path=row.thumb&&'dist/media/'+row.thumb;
  if(!path)return;
  const img=sharp(path).removeAlpha().toColourspace('srgb');
  const {width,height}=await img.metadata();
  if(Math.abs(width/height-16/9)>.05)return;
  row.rgb=await img.clone().resize(W,H,{fit:'fill'}).raw().toBuffer();
  const center=await img.resize(40,40).raw().toBuffer();
  const live=await sharp('dist/assets/xbox-wall-v1/'+row.id+'.webp').removeAlpha().toColourspace('srgb').resize(40,40).raw().toBuffer();
  let error=0;
  for(let i=0;i<center.length;i++)error+=Math.abs(center[i]-live[i]);
  row.adjusted=error/center.length>13;
 }catch{}
}
async function render(row,box){
 for(let retry=0;retry<2;retry++)try{
  const res=await fetchPublicImageResponse(row.url);
  if(!res.ok){await res.body?.cancel();continue}
  const img=sharp(await readPublicImageBytes(res),{limitInputPixels:32000000});
  const {width,height}=await img.metadata();
  const side=Math.round(box.side*height/H);
  const left=Math.min(width-side,Math.max(0,Math.round((box.left+box.side/2)*width/W-side/2)));
  const top=Math.min(height-side,Math.round(box.top*height/H));
  const data=await img.extract({width:side,height:side,left,top}).resize(256,256).webp({quality:80}).toBuffer();
  const key=hash(data);
  await fs.writeFile(root+'/'+key+'.webp',data);
  report.generated++;
  return key;
 }catch{}
 report.missing++;
 return null;
}
for(const game of vault.records[0].games){
 const rows=[];
 const seen=new Set();
 for(const a of game.achievements||[]){
  const url=imageSource(a.image);
  if(!url||seen.has(url))continue;
  seen.add(url);
  rows.push({url,id:hash(url),thumb:a.cachedImage?.match(/([a-f0-9]{32}-168\.webp)$/)?.[1]});
 }
 if(!rows.length)continue;
 report.games++;
 const subset=Array.from({length:Math.min(32,rows.length)},(_,i)=>rows[Math.floor(i*rows.length/Math.min(32,rows.length))]);
 await pool(subset,sample);
 const valid=subset.filter(r=>r.rgb);
 const prior=valid.filter(r=>r.adjusted).length;
 const found=locate(valid.map(r=>r.rgb));
 const offset=found&&Math.hypot(found.left+found.side/2-W/2,found.top+found.side/2-H/2)>7;
 const keep=prior>valid.length*.55&&!offset;
 const box=keep?null:found;
 const check=checks.findIndex(re=>re.test(game.name));
 if(check>=0)console.log('CROP_CHECK '+JSON.stringify({check,rows:rows.length,thumbs:subset.filter(r=>r.thumb).length,valid:valid.length,prior,keep,box:found&&[found.left,found.top,found.side,found.ring]}));
 if(!box){report.kept++;continue}
 report.detected++;
 const {heat,...coords}=box;
 const pixels=Buffer.alloc(W*H*3);
 heat.forEach((v,i)=>{pixels[3*i]=Math.min(255,v*3);pixels[3*i+1]=Math.min(245,24+v);pixels[3*i+2]=Math.max(24,68-v)});
 const map=await sharp(pixels,{raw:{width:W,height:H,channels:3}}).webp({quality:85}).toBuffer();
 const key=hash(map);
 await fs.writeFile(root+'/'+key+'.webp',map);
 const files={};
 const priorBox=previous[hash(game.id)];
 const same=priorBox&&['left','top','side'].every(k=>priorBox[k]===box[k]);
 await pool(rows,async row=>{
  const cached=same&&priorBox.files[row.id];
  const file=cached&&existing.has(cached+'.webp')?cached:await render(row,box);
  if(file)files[row.id]=file;
 });
 if(check===13)console.log("WIND_FILES",Object.keys(files).length);
 catalog[hash(game.id)]={...coords,heat:key,files};
}
const used=new Set(Object.values(catalog).flatMap(c=>[c.heat,...Object.values(c.files)]));
for(const file of existing)if(!used.has(file.slice(0,-5)))await fs.rm(root+'/'+file);
await fs.writeFile('dist/crop-v4.json',JSON.stringify(catalog));
console.log('CROP_REPORT '+JSON.stringify(report));
