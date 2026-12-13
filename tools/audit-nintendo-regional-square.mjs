import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {decryptVault} from '../src/crypto.ts';
import {safeNintendoImage} from './nintendo-wide-artwork.mjs';
import {indexCartridgeCatalog,matchCartridgeCatalog,availableCartridgeRegions} from '../src/cartridge-catalog.ts';
const regions={JPN:'JP.ja',CHT:'HK.zh',USA:'US.en',EUR:'GB.en',KOR:'KR.ko',AUS:'AU.en'};
const get=async(url,ms)=>{const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error('HTTP '+r.status);return r;};
const count=(xs,f)=>xs.filter(f).length;
const sha=b=>createHash('sha256').update(b).digest('hex');
async function main(){
 const envelope=JSON.parse(await readFile(process.argv[2],'utf8'));let state;
 for(const p of new Set([process.env.APP_PASSWORD,process.env.NEW_APP_PASSWORD].filter(Boolean)))try{state=await decryptVault(envelope,p);break}catch{}
 if(!state?.games?.length)throw Error('No decrypted library');
 const games=state.games.map(g=>({...g,ids:(g.titleIds||[]).map(s=>s.toLowerCase()),candidates:{}}));
 const ids=new Set(games.flatMap(g=>g.ids));
 const idx=indexCartridgeCatalog(JSON.parse(await readFile('public/cartridge-catalog.json','utf8')));
 const catalogStatus={};
 for(const [region,locale] of Object.entries(regions)){
  try{
   const r=await get('https://raw.githubusercontent.com/blawar/titledb/master/'+locale+'.json',65000);
   const d=await r.json(),map=new Map();
   for(const v of Object.values(d)){
    const id=String(v?.id||'').toLowerCase(),url=safeNintendoImage(v?.iconUrl);
    if(!ids.has(id)||!url)continue;
    if(!map.has(id))map.set(id,new Set());map.get(id).add(url);
   }
   for(const g of games)g.candidates[region]=[...new Set(g.ids.flatMap(id=>[...(map.get(id)||[])]))];
   catalogStatus[region]={ok:true,entries:Object.keys(d).length,matched:count(games,g=>g.candidates[region].length)};
  }catch(e){catalogStatus[region]={ok:false,error:String(e).slice(0,100)}}
  console.log('INDEX '+region+' '+JSON.stringify(catalogStatus[region]));
 }
 const urls=[...new Set(games.flatMap(g=>Object.values(g.candidates).flat()))];
 const results=new Map();
 async function inspect(url){
  try{
   const r=await get(url,18000);const b=Buffer.from(await r.arrayBuffer());
   if(b.length>12_000_000)throw Error('oversized');
   const dec=sharp(b,{limitInputPixels:25_000_000});const m=await dec.metadata();
   if(!m.width||!m.height||m.width!==m.height)throw Error('non-square');
   const pixels=await dec.clone().resize(64,64,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer();
   results.set(url,{ok:true,w:m.width,h:m.height,bytes:b.length,hash:sha(b),pixelHash:sha(pixels),pixels});
  }catch(e){results.set(url,{ok:false,error:String(e).slice(0,100)})}
 }
 for(let i=0;i<urls.length;i+=12)await Promise.all(urls.slice(i,i+12).map(inspect));
 const regionRows={}, n=games.length;
 const regionKeys=Object.keys(regions);
 for(const region of regionKeys){
  const gs=games.filter(g=>(g.candidates[region]||[]).some(u=>results.get(u)?.ok));
  regionRows[region]={listed:catalogStatus[region]?.matched??null,verified:gs.length,atLeast512:count(gs,g=>g.candidates[region].some(u=>(results.get(u)?.w||0)>=512)),atLeast1024:count(gs,g=>g.candidates[region].some(u=>(results.get(u)?.w||0)>=1024))};
 }
 const options={};let gameWithPhysical=0,editionCount=0,allOptionsGames=0,anyOptionsGames=0,coveredOptions=0,totalOptions=0,unknownOptions=0;
 for(const g of games){
  const m=matchCartridgeCatalog(idx,{id:g.gameId,name:g.titleName,originalTitleName:g.originalTitleName,titleIds:g.titleIds});
  const opts=Object.entries(m?.editions||{}).flatMap(([ed,e])=>availableCartridgeRegions(e).map(r=>({ed,r})));
  if(!opts.length)continue;gameWithPhysical++;editionCount+=new Set(opts.map(o=>o.ed)).size;
  let hit=0;
  for(const {r} of opts){
   totalOptions++;const row=options[r]??={options:0,exactGameIdImage:0,unmapped:0};row.options++;
   if(!regions[r]){row.unmapped++;unknownOptions++;continue;}
   if((g.candidates[r]||[]).some(u=>results.get(u)?.ok)){row.exactGameIdImage++;hit++;coveredOptions++;}
  }
  if(hit)anyOptionsGames++;if(hit===opts.length)allOptionsGames++;
 }
 const valid=g=>Object.values(g.candidates).flat().map(u=>results.get(u)).filter(x=>x?.ok);
 const validRegions=g=>regionKeys.filter(r=>(g.candidates[r]||[]).some(u=>results.get(u)?.ok)).length;
 const regionCountHist=Object.fromEntries(Array.from({length:7},(_,i)=>[i,count(games,g=>validRegions(g)===i)]));
 const distinctContent=g=>new Set(valid(g).map(x=>x.hash)).size;
 const distinctPixels=g=>new Set(valid(g).map(x=>x.pixelHash)).size;
 function diff(g){
  const a=valid(g);let max=0;
  for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){const p=a[i].pixels,q=a[j].pixels;if(p.length!==q.length)continue;let sum=0;for(let k=0;k<p.length;k++)sum+=Math.abs(p[k]-q[k]);max=Math.max(max,sum/(p.length*255));}return max;
 }
 const dims={};for(const x of results.values())if(x.ok)dims[x.w+'x'+x.h]=(dims[x.w+'x'+x.h]||0)+1;
 const pairwise={};for(let i=0;i<regionKeys.length;i++)for(let j=i+1;j<regionKeys.length;j++){
  const a=regionKeys[i],b=regionKeys[j];let both=0,different=0;
  for(const g of games){const x=(g.candidates[a]||[]).map(u=>results.get(u)).filter(v=>v?.ok),y=(g.candidates[b]||[]).map(u=>results.get(u)).filter(v=>v?.ok);if(!x.length||!y.length)continue;both++;if(!x.some(v=>y.some(w=>w.pixelHash===v.pixelHash)))different++;}
  pairwise[a+'-'+b]={both,different};
 }
 const report={snapshotAt:state.fetchedAt,totalGames:n,totalTitleIds:ids.size,existingSquareCached:count(games,g=>!!g.artwork?.square),existingOfficialSource:count(games,g=>!!safeNintendoImage(g.imageUrl)),catalogStatus,regionRows,regionCountHist,atLeastOne:count(games,g=>valid(g).length>0),atLeastTwoRegions:count(games,g=>validRegions(g)>=2),allSix:count(games,g=>validRegions(g)===6),hasDistinctFile:count(games,g=>distinctContent(g)>1),hasDistinctDecodedPixels:count(games,g=>distinctPixels(g)>1),meanPixelDifferenceOver1pct:count(games,g=>diff(g)>.01),meanPixelDifferenceOver3pct:count(games,g=>diff(g)>.03),uniqueUrls:urls.length,uniqueVerified:count([...results.values()],v=>v.ok),dims,physical:{gameWithPhysical,editionCount,totalOptions,coveredOptions,unknownOptions,anyOptionsGames,allOptionsGames,options},pairwise};
 console.log('REGIONAL_SQUARE_AUDIT '+JSON.stringify(report));
}
main().catch(()=>{console.error('Read-only audit could not complete; no private records were printed or written.');process.exitCode=1;});
