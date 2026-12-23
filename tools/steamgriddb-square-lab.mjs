import sharp from 'sharp';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {inspectNative} from './steam-native-artwork.mjs';
const API='https://www.steamgriddb.com/api/v2';
const MAX_BYTES=4*1024*1024,MAX_DISPLAY=1024*1024,MAX_ADDED=24*1024*1024;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const number=v=>Number.isFinite(v)?v:0;
const vote=v=>Number.isInteger(v)&&v>=0?v:0;
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&(u.hostname==='steamgriddb.com'||u.hostname.endsWith('.steamgriddb.com'))?u.href:null;}catch{return null;}};
const styleRank=s=>s==='alternate'||s==='white_logo'?0:s==='material'?1:s==='no_logo'?2:3;
function voteConfidence(a){
 const up=vote(a.upvotes),down=vote(a.downvotes),n=up+down;
 if(!n)return 0;
 const p=up/n,z=1.96,z2=z*z;
 return (p+z2/(2*n)-z*Math.sqrt((p*(1-p)+z2/(4*n))/n))/(1+z2/n);
}
export function rankGrids(rows){
 const seen=new Set();
 return rows.map((r,index)=>({...r,index})).filter(r=>{
  if(!Number.isSafeInteger(r.id)||seen.has(r.id)||!safeUrl(r.url)||r.width!==r.height||![512,1024].includes(r.width)||r.nsfw===true||r.humor===true||r.epilepsy===true||r.style==='blurred'||!['image/png','image/jpeg','image/webp'].includes(r.mime??r.mime_type??'image/png'))return false;
  seen.add(r.id);return true;
 }).sort((a,b)=>styleRank(a.style)-styleRank(b.style)||voteConfidence(b)-voteConfidence(a)||(vote(b.upvotes)-vote(b.downvotes))-(vote(a.upvotes)-vote(a.downvotes))||number(b.score)-number(a.score)||b.width-a.width||a.index-b.index||a.id-b.id);
}
export async function queryGrids(appid,key,fetcher=fetch){
 const url=new URL(API+'/grids/steam/'+appid);
 for(const [k,v] of Object.entries({dimensions:'512x512,1024x1024',types:'static',nsfw:'false',humor:'false',epilepsy:'false'}))url.searchParams.set(k,v);
 for(let i=0;i<3;i++){
  try{
   const r=await fetcher(url,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
   if(r.status===401||r.status===403)throw Error('SGDB_AUTH');
   if(r.status===404)return {status:'not-found',rows:[]};
   if(r.status===429||r.status>=500){if(i<2){await sleep(1500*(i+1));continue;}return {status:'http-'+r.status,rows:[]};}
   if(!r.ok)return {status:'http-'+r.status,rows:[]};
   const body=await r.json();
   return body.success===true&&Array.isArray(body.data)?{status:'ok',rows:body.data}:{status:'invalid-response',rows:[]};
  }catch(e){if(e.message==='SGDB_AUTH')throw e;if(i===2)return {status:'network',rows:[]};await sleep(500);}
 }
}
async function imageBytes(url,fetcher){
 try{
  const r=await fetcher(safeUrl(url),{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!r.ok||!r.body||Number(r.headers.get('content-length'))>MAX_BYTES){await r.body?.cancel();return null;}
  const reader=r.body.getReader(),parts=[];let length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>MAX_BYTES){await reader.cancel();return null;}parts.push(value);}}finally{reader.releaseLock();}
  return length?Buffer.concat(parts):null;
 }catch{return null;}
}
export async function loadGrid(row,fetcher=fetch){
 const bytes=await imageBytes(row.url,fetcher);if(!bytes)return null;
 const image=await inspectNative(bytes,'square');
 if(!image||image.width!==row.width||image.height!==row.height)return null;
 // Only change encoding if needed; preserve the complete native canvas and resolution.
 let result=image;
 if(bytes.length>MAX_DISPLAY){
  try{
   const encoded=await sharp(bytes,{limitInputPixels:2_000_000}).webp({quality:90}).toBuffer();
   if(encoded.length>MAX_DISPLAY)return null;
   result=await inspectNative(encoded,'square');
   if(!result||result.width!==image.width||result.height!==image.height)return null;
  }catch{return null;}
 }
 return {...result,source:safeUrl(row.url),tier:'SGDB',gridId:row.id,style:row.style??null,upvotes:vote(row.upvotes),downvotes:vote(row.downvotes),score:number(row.score),reencoded:result!==image};
}
const info=r=>({id:r.id,width:r.width,height:r.height,style:r.style??null,upvotes:vote(r.upvotes),downvotes:vote(r.downvotes),score:number(r.score),url:safeUrl(r.url),thumb:safeUrl(r.thumb)});
export async function enrichGrids(report,key,fetcher=fetch){
 // Confirm authorization before scheduling the whole library.
 const probe=await queryGrids(413150,key,fetcher);
 console.log('STEAMGRIDDB_PROBE '+JSON.stringify({status:probe.status,count:probe.rows.length,fields:Object.keys(probe.rows[0]??{}),shape:probe.rows[0]?{width:probe.rows[0].width,height:probe.rows[0].height,style:probe.rows[0].style,mime:probe.rows[0].mime,host:(()=>{try{return new URL(probe.rows[0].url).hostname;}catch{return 'invalid';}})()}:null}));
 if(!['ok','not-found'].includes(probe.status))throw Error('SGDB_PROBE_FAILED');
 const stats={total:report.games.length,apiOk:0,notFound:0,apiError:0,eligible:0,multiple:0,rawCandidates:0,eligibleCandidates:0,withVoteFields:0,selected:0,fallback:0,missing:0,res512:0,res1024:0,reencoded:0,changedOrder:0,budgetSkipped:0,styles:{}};
 let cursor=0;
 const results=new Array(report.games.length);
 await Promise.all(Array.from({length:5},async()=>{
  while(cursor<report.games.length){
   const i=cursor++,g=report.games[i],response=await queryGrids(g.appid,key,fetcher);
   if(response.status==='ok')stats.apiOk++;else if(response.status==='not-found')stats.notFound++;else stats.apiError++;
   const rows=response.rows,ranked=rankGrids(rows);
   stats.rawCandidates+=rows.length;stats.eligibleCandidates+=ranked.length;
   if(ranked.length)stats.eligible++;
   if(ranked.length>1)stats.multiple++;
   if(rows.some(r=>Number.isInteger(r.upvotes)&&Number.isInteger(r.downvotes)))stats.withVoteFields++;
   if(ranked[0]&&ranked[0].id!==rows[0]?.id)stats.changedOrder++;
   let selected=null;
   for(const r of ranked.slice(0,8)){selected=await loadGrid(r,fetcher);if(selected)break;}
   results[i]={selected,ranked:ranked.slice(0,8).map(info),status:response.status};
  }
 }));
 let budget=MAX_ADDED;
 for(let i=0;i<report.games.length;i++){
  const game=report.games[i],{selected,ranked,status}=results[i];
  const old=game.nativeArtwork??{};
  const official=old.officialSquare??(old.square?.tier==='SGDB'?null:old.square)??null;
  let square=selected;
  if(square&&Math.ceil(square.data.length*3/4)>budget){square=null;stats.budgetSkipped++;}
  if(square){
   budget-=Math.ceil(square.data.length*3/4);stats.selected++;
   stats[square.width===1024?'res1024':'res512']++;
   if(square.reencoded)stats.reencoded++;
   stats.styles[square.style??'unknown']=(stats.styles[square.style??'unknown']??0)+1;
  }else if(official)stats.fallback++;else stats.missing++;
  game.nativeArtwork={...old,square:square??official,officialSquare:official,sgdb:{status,eligible:ranked.length,selectedId:square?.gridId??null,candidates:ranked}};
 }
 return stats;
}
function nonSquareDigest(report){
 const data={...report,games:report.games.map(g=>{const {square,officialSquare,sgdb,...art}=g.nativeArtwork??{};return {...g,nativeArtwork:art};})};
 return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}
async function main(){
 const path=process.argv[2],password=process.env.APP_PASSWORD,key=process.env.STEAMGRIDDB_API_KEY;
 if(!path||!password||!key)throw Error('Missing configuration');
 const {encryptVault,decryptVault}=await import('../src/crypto.ts');
 const archive=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 if(archive.platform!=='Steam'||archive.schemaVersion!==1||!archive.complete||!Array.isArray(archive.games))throw Error('Invalid archive');
 const before=nonSquareDigest(archive);
 const stats=await enrichGrids(archive,key);
 console.log('STEAMGRIDDB_ATTEMPT '+JSON.stringify(stats));
 if(!stats.selected)throw Error('SGDB_NO_SELECTED');
 if(stats.apiError>Math.ceil(stats.total*.1))throw Error('SGDB_API_ERRORS');
 if(before!==nonSquareDigest(archive))throw Error('SGDB_INVARIANT');
 const envelope=JSON.stringify(await encryptVault(archive,password,2));
 if(Buffer.byteLength(envelope)>95*1024*1024)throw Error('Archive size exceeds publication budget');
 const temp=path+'.tmp';await writeFile(temp,envelope,{mode:0o600});await rename(temp,path);
 console.log('STEAMGRIDDB_COVERAGE '+JSON.stringify(stats));
 console.log('STEAMGRIDDB_NON_SQUARE_DATA_UNCHANGED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(/^SGDB_[A-Z_]+$/.test(e.message)?e.message:'SteamGridDB experiment failed; original archive preserved.');process.exitCode=1;});
