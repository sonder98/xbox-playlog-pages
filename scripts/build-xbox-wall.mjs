import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {getPasswords,readVault} from './password.ts';
import {fetchPublicImageResponse,readPublicImageBytes,imageSource} from './image-cache.ts';
import {measureArt,analyzeGroup,template,zoom} from '../src/crop-lab.ts';

const root='dist/assets/xbox-wall-v1';
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const {old,target}=getPasswords(process.env);
const vault=await readVault(JSON.parse(await fs.readFile('dist/vault.json','utf8')),old,target);
const lab=JSON.parse(await fs.readFile('dist/crop-v3.json','utf8').catch(()=>'{}'));
await fs.mkdir(root,{recursive:true});
const present=new Set(await fs.readdir(root));
const wanted=new Set();
const stats={reused:0,lab:0,generated:0,enlarged:0,missing:0};
const start=Date.now();
sharp.cache({memory:48});
async function pool(list,n,fn){
 let next=0;
 await Promise.all(Array.from({length:n},async()=>{
  while(next<list.length)await fn(list[next++]);
 }));
}
const jobs=[];
for(const game of vault.records[0].games){
 const unique=new Map();
 for(const a of game.achievements||[]){
  const url=imageSource(a.image);
  if(!url)continue;
  const id=hash(url),file=id+'.webp';
  if(wanted.has(file))continue;
  wanted.add(file);
  const path=root+'/'+file;
  if(present.has(file))stats.reused++;
  else if(lab[id]?.variants?.[2]?.files?.[0]){
   await fs.copyFile('dist/assets/crop-v3/'+lab[id].variants[2].files[0].key+'.webp',path);
   stats.lab++;
   present.add(file);
  }
  unique.set(id,{id,path,url,cached:a.cachedImage,missing:!present.has(file)});
 }
 const rows=[...unique.values()];
 if(rows.some(row=>row.missing))jobs.push(rows);
}
const stale=[...present].filter(file=>!wanted.has(file));
for(const file of stale)await fs.rm(root+'/'+file);
async function download(url){
 for(let i=0;i<2;i++)try{
  const res=await fetchPublicImageResponse(url);
  if(!res.ok){await res.body?.cancel();if(res.status===404)break;continue}
  return await readPublicImageBytes(res);
 }catch{}
}
await pool(jobs,2,async rows=>{
 const images=new Map();
 const spool=rows.length>96?await fs.mkdtemp('.wall-tmp-'):null;
 await pool(rows,6,async row=>{
  try{
   const thumb=row.cached?.match(/([a-f0-9]{32}-168\.webp)$/)?.[1];
   const bytes=row.missing?await download(row.url):thumb?await fs.readFile('dist/media/'+thumb):null;
   if(!bytes)return;
   const pixels=new Uint8ClampedArray(await sharp(bytes).resize(96,96).toColourspace('srgb').ensureAlpha().raw().toBuffer());
   if(spool&&row.missing)await fs.writeFile(spool+'/'+row.id,bytes);
   images.set(row.id,{pixels,size:measureArt(pixels),bytes:row.missing&&!spool?bytes:null});
  }catch{}
 });
 const group=template(rows.map(r=>images.get(r.id)?.size??null));
 const findings=group?null:analyzeGroup(new Map(rows.filter(r=>images.has(r.id)).map(r=>[r.id,images.get(r.id).pixels])));
 await pool(rows.filter(r=>r.missing),3,async row=>{
  const sample=images.get(row.id);
  if(!sample){stats.missing++;return}
  const subject=group?sample.size:findings?.get(row.id)?.size??1;
  const scale=zoom(subject,group??subject,.88);
  const input=sharp(sample.bytes??await fs.readFile(spool+'/'+row.id),{limitInputPixels:32000000});
  const {width,height}=await input.metadata();
  const side=Math.max(1,Math.floor(Math.min(width,height)/scale));
  const webp=await input.extract({width:side,height:side,left:Math.floor((width-side)/2),top:Math.floor((height-side)/2)})
    .resize(256,256).webp({quality:80,effort:4}).toBuffer();
  await fs.writeFile(row.path,webp);
  stats.generated++;
  if(scale>1)stats.enlarged++;
 });
 if(spool)await fs.rm(spool,{recursive:true,force:true});
});
console.log('XBOX_WALL_256 '+JSON.stringify({...stats,total:wanted.size,seconds:Math.round((Date.now()-start)/1000)}));
if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'changed='+Boolean(stats.generated+stats.lab+stale.length)+'\n');
if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'inventory='+hash([...wanted].sort().join(','))+'-'+stats.missing+'\n');
