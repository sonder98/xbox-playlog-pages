import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {getPasswords,readVault} from './password.ts';
import {fetchPublicImageResponse,readPublicImageBytes,imageSource} from './image-cache.ts';

const {old,target}=getPasswords(process.env);
const vault=await readVault(JSON.parse(await readFile('dist/vault.json','utf8')),old,target);
const games=(vault.records[0]?.games||[]).filter(g=>!g.officialHidden&&g.achievements?.length);
const sets=games.map(g=>[...new Set(g.achievements.map(a=>imageSource(a.image)).filter(u=>u&&!u.includes('exophase.com')))]);
const urls=[...new Set([0,.5,.99].flatMap(f=>sets.map(s=>s[Math.floor(f*s.length)]).filter(Boolean)))].slice(0,240);
const counts=new Map();
const stop=Date.now()+42000;
let index=0,failed=0,ok=0;
async function worker(){
 while(index<urls.length&&Date.now()<stop){
  const url=urls[index++];
  try{
   const res=await fetchPublicImageResponse(url);
   if(!res.ok){await res.body?.cancel();failed++;continue}
   const {width,height}=await sharp(await readPublicImageBytes(res),{limitInputPixels:32000000}).metadata();
   if(!width||!height){failed++;continue}
   const key=width+'x'+height;
   counts.set(key,1+(counts.get(key)||0));ok++;
  }catch{failed++}
 }
}
await Promise.all(Array.from({length:5},worker));
console.log('XBOX_ICON_DIMENSIONS '+JSON.stringify({ok,failed,sizes:Object.fromEntries(counts)}));
