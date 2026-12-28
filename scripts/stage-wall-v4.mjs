import fs from 'node:fs/promises';

const assets='dist/assets/';
const baseline=assets+'xbox-wall-v1/';
const wall=assets+'xbox-wall-v4/';
const catalog=JSON.parse(await fs.readFile('dist/crop-v4.json','utf8'));
const originals=new Set(await fs.readdir(baseline));
const crops=new Set(await fs.readdir(assets+'crop-v4'));
const selected=new Map();
for(const {files} of Object.values(catalog)){
 for(const [id,key] of Object.entries(files)){
  if(originals.has(id+'.webp')&&crops.has(key+'.webp'))selected.set(id+'.webp',key+'.webp');
 }
}
// Cache snapshots are already saved. Keep only the replaced originals for comparison.
await fs.rename(baseline,wall);
await fs.mkdir(baseline);
for(const [file,crop] of selected){
 await fs.copyFile(wall+file,baseline+file);
 await fs.copyFile(assets+'crop-v4/'+crop,wall+file);
}
for(const crop of new Set(selected.values()))await fs.unlink(assets+'crop-v4/'+crop);
console.log('WALL_V4_STAGED',JSON.stringify({total:originals.size,updated:selected.size}));
