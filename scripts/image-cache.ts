import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {verifyWebp} from './artwork-integrity.mjs';
import type {RecordData,Game} from '../src/data.ts';

const version='webp-v2';
export const IMAGE_CACHE_REFRESH_MS=30*24*60*60*1000;
export function imageCacheGeneration(at=Date.now()){return Math.floor(at/IMAGE_CACHE_REFRESH_MS);}
export function imageSource(value:string):string|null{
  try{const u=new URL(value);return u.protocol==='https:'&&(['store-images.s-microsoft.com','images-eds-ssl.xboxlive.com','images-eds.xboxlive.com','image-ssl.xboxlive.com','image.xboxlive.com','tiles.xbox.com'].includes(u.hostname)||(u.hostname==='m.exophase.com'&&/^\/[^/]+\/(?:games|awards)\//.test(u.pathname)))&&!u.port&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
/** Follow only a bounded chain on the same existing public-art allowlist. */
export async function fetchPublicImageResponse(source:string,request:typeof fetch=fetch){
 const signal=AbortSignal.timeout(12000);
 let url=imageSource(source);
 for(let hop=0;hop<=3;hop++){
  if(!url)throw Error('artwork:unsafe-redirect');
  const response=await request(url,{headers:{Accept:'image/*','User-Agent':'XboxPlaylog/1.0 (personal public artwork cache)'},cache:'no-store',redirect:'manual',signal});
  if([301,302,303,307,308].includes(response.status)){
   const location=response.headers.get('location');await response.body?.cancel();
   if(!location||hop===3)throw Error('artwork:redirect-limit');
   url=imageSource(new URL(location,url).href);continue;
  }
  return response;
 }
 throw Error('artwork:redirect-limit');
}
// Large official screenshots can legitimately exceed the thumbnail limit.
// Preserve the existing Sharp pixel cap and output widths/quality.
export const PUBLIC_IMAGE_LIMIT=8_000_000;
export const LARGE_ARTWORK_LIMIT=32_000_000;
export async function readPublicImageBytes(response:Response,maxBytes:number=PUBLIC_IMAGE_LIMIT){
 if(Number(response.headers.get('content-length'))>maxBytes){await response.body?.cancel();throw Error('artwork:size-limit');}
 if(!response.body)throw Error('artwork:invalid-content');
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxBytes){await reader.cancel();throw Error('artwork:size-limit');}chunks.push(value);}}
 finally{reader.releaseLock();}
 return Buffer.concat(chunks);
}
export function imageCacheName(url:string,width:number,generation=imageCacheGeneration()){return `${createHash('sha256').update(`${version}:${generation}:${url}:${width}`).digest('hex').slice(0,32)}-${width}.webp`;}
export async function convertImage(bytes:Uint8Array,width:number){
  return sharp(bytes,{limitInputPixels:32_000_000}).rotate().resize({width,withoutEnlargement:true}).webp({quality:80,effort:4}).toBuffer();
}

/** Store screenshot URLs may differ even when their locally generated 480px
 * WebPs are byte-identical. Keep the first actual picture in official order.
 * Uncached frames stay in the album so original-URL fallback still works. */
export function dedupeCachedScreenshotFrames(game:Game,directory:string):number{
 const shots=game.posterScreenshots;
 if(!shots||shots.length<2)return 0;
 const fingerprints=new Set<string>(),keep:number[]=[];
 for(let i=0;i<shots.length;i++){
  const filename=game.cachedPosterScreenshotsSmall?.[i]?.split('/').at(-1)||'';
  const filepath=path.join(directory,filename);
  const fingerprint=/^[a-f0-9]{32}-480\.webp$/.test(filename)&&fs.existsSync(filepath)
   ?createHash('sha256').update(fs.readFileSync(filepath)).digest('hex'):null;
  if(fingerprint&&fingerprints.has(fingerprint))continue;
  if(fingerprint)fingerprints.add(fingerprint);
  keep.push(i);
 }
 const removed=shots.length-keep.length;
 if(!removed)return 0;
 game.posterScreenshots=keep.map(i=>shots[i]);
 game.cachedPosterScreenshots=keep.map(i=>game.cachedPosterScreenshots?.[i]||'');
 game.cachedPosterScreenshotsSmall=keep.map(i=>game.cachedPosterScreenshotsSmall?.[i]||'');
 return removed;
}

type Options={directory?:string;baseUrl?:string;budgetMs?:number;fetchImage?:(url:string)=>Promise<Uint8Array>;now?:number;retainedRecords?:RecordData[]};
function referencedCacheFiles(record:RecordData){
 const files=new Set<string>(),add=(value:unknown)=>{
  if(typeof value!=='string'||!value)return;
  try{const name=new URL(value).pathname.split('/').at(-1)||'';if(/^[a-f0-9]{32}-\d+\.webp$/.test(name))files.add(name);}catch{}
 };
 add(record.profile.cachedAvatar);
 for(const game of record.games){
  for(const value of [game.cachedImage,game.cachedImageLarge,game.cachedDetailImage,game.cachedPosterImage])add(value);
  for(const value of game.cachedPosterScreenshots||[])add(value);
  for(const value of game.cachedPosterScreenshotsSmall||[])add(value);
  for(const award of game.achievements||[])add(award.cachedImage);
 }
 return files;
}
function cloneGame(game:Game):Game{return {...game,achievements:game.achievements?.map(a=>({...a})),cachedPosterScreenshots:game.cachedPosterScreenshots?.slice(),cachedPosterScreenshotsSmall:game.cachedPosterScreenshotsSmall?.slice()};}
/** Only public CDN artwork is mirrored; records and credentials never enter this directory.
 * URL-derived cache names rotate every 30 days. Assets referenced by the latest
 * record and its 29 retained predecessors remain available. */
export async function cacheRecordImages(record:RecordData,options:Options={}){
  const directory=options.directory||'public/media',base=options.baseUrl||'https://sonder98.github.io/xbox-playlog-pages/media/';
  fs.mkdirSync(directory,{recursive:true});
  const now=options.now??Date.now(),generation=imageCacheGeneration(now);
  const refreshedAt=Date.parse(record.artworkRefresh?.at||'');
  // Manual artwork refresh uses a new immutable URL even if Microsoft keeps the
  // same source URL. Reuse it on later syncs until the ordinary monthly rollover.
  const artworkGeneration=Number.isFinite(refreshedAt)&&refreshedAt<=now&&imageCacheGeneration(refreshedAt)===generation?refreshedAt:generation;
  const retained=options.retainedRecords||[],fallbackGames=new Map<string,Game[]>();
  const addFallback=(game:Game)=>fallbackGames.set(game.id,[...(fallbackGames.get(game.id)||[]),cloneGame(game)]);
  // Retained snapshots are authoritative source-to-cache associations.
  // Current scan metadata may have changed while still carrying stale cached URLs.
  for(const snapshot of retained)for(const game of snapshot.games)addFallback(game);
  for(const game of record.games)if(!fallbackGames.has(game.id))addFallback(game);
  const fallbackProfiles=[{...record.profile},...retained.map(s=>({...s.profile}))];
  const inspected=new Map<string,boolean>();
  let invalidFiles=0;
  function validFile(name:string){
   if(inspected.has(name))return inspected.get(name)!;
   const file=path.join(directory,name),valid=verifyWebp(file);
   if(!valid&&fs.existsSync(file))invalidFiles++;
   inspected.set(name,valid);return valid;
  }
  const existsCached=(value:unknown)=>{
    if(typeof value!=='string'||!value)return false;
    try{const name=new URL(value).pathname.split('/').at(-1)||'';return /^[a-f0-9]{32}-\d+\.webp$/.test(name)&&validFile(name);}catch{return false;}
  };
  let downloaded=0,reused=0,derived=0,failures=0,pendingArtwork=0,originalBytes=0,webpBytes=0,blocked=false;
  const failureReasons:Record<string,number>={};
  const deadline=Date.now()+(options.budgetMs??300_000);
  const fetchImage=async(url:string,maxBytes:number)=>{
    if(options.fetchImage)return options.fetchImage(url);
    const response=await fetchPublicImageResponse(url);
    if(response.status===403||response.status===429){if(url!==record.profile.avatar)blocked=true;throw Error('artwork:http-'+response.status);}
    if(!response.ok)throw Error('artwork:http-'+response.status);
    if(!response.headers.get('content-type')?.startsWith('image/'))throw Error('artwork:invalid-content');
    return readPublicImageBytes(response,maxBytes);
  };
  type Role='cover'|'detail'|'poster'|'screenshot'|'achievement'|'avatar';
  const byRole:Record<Role,{failed:number;deferred:number;missing:number}> = Object.fromEntries(['cover','detail','poster','screenshot','achievement','avatar'].map(role=>[role,{failed:0,deferred:0,missing:0}])) as Record<Role,{failed:number;deferred:number;missing:number}>;
  const jobs=new Map<string,{url:string;generation:number;priority:number;roles:Set<Role>;widths:Set<number>;artworkWidths:Set<number>;apply:Array<(urls:Map<number,string>)=>void>}>();
  const previousById=new Map((retained[0]?.games||[]).map(g=>[g.id,g]));
  function add(source:string,widths:number[],apply:(urls:Map<number,string>)=>void,artwork=false,priority=5,role:Role='achievement'){
    const url=imageSource(source);if(!url){if(source){byRole[role].missing++;if(artwork)pendingArtwork++;}return;}
    const revision=artwork?artworkGeneration:generation,key=revision+':'+url;
    const job=jobs.get(key)||{url,generation:revision,priority,roles:new Set<Role>(),widths:new Set<number>(),artworkWidths:new Set<number>(),apply:[]};
    job.priority=Math.min(job.priority,priority);job.roles.add(role);
    widths.forEach(w=>{job.widths.add(w);if(artwork)job.artworkWidths.add(w);});job.apply.push(apply);jobs.set(key,job);
  }
  for(const game of record.games){
    const prior=previousById.get(game.id),newGame=retained.length>0&&!prior;
    const known=fallbackGames.get(game.id)||[];
    const hasCover=known.some(g=>existsCached(g.cachedImage)&&existsCached(g.cachedImageLarge));
    const hasHero=known.some(g=>existsCached(g.cachedDetailImage));
    const hasPoster=known.some(g=>existsCached(g.cachedPosterImage)&&(!game.posterScreenshots?.length||g.cachedPosterScreenshots?.length===game.posterScreenshots.length&&g.cachedPosterScreenshots.every(existsCached)));
    delete game.cachedImage;delete game.cachedImageLarge;delete game.cachedDetailImage;
    delete game.cachedPosterImage;delete game.cachedPosterScreenshots;delete game.cachedPosterScreenshotsSmall;
    const source=game.image3x||game.image2x||game.image;
    add(source,[480,1600],urls=>{game.cachedImage=urls.get(480);game.cachedImageLarge=urls.get(1600);},true,newGame?0:hasCover?3:1,'cover');
    const landscape=game.detailImage||game.imageWide;
    if(landscape)add(landscape,[1600],urls=>{game.cachedDetailImage=urls.get(1600);},true,newGame?0:hasHero?3:1,'detail');
    if(game.posterImage)add(game.posterImage,[1600],urls=>{game.cachedPosterImage=urls.get(1600);},true,newGame?1:hasPoster?4:2,'poster');
    // One WebP per official Screenshot; keep array indices aligned with API order.
    // Non-Mythic games don't carry the gallery and cause no extra downloads.
    if(game.posterScreenshots?.length){
      const cached=game.posterScreenshots.map(()=>'');
      const small=game.posterScreenshots.map(()=>'');
      game.cachedPosterScreenshots=cached;
      game.cachedPosterScreenshotsSmall=small;
      game.posterScreenshots.forEach((url,index)=>
        add(url,[480,1600],urls=>{
          cached[index]=urls.get(1600)||'';
          small[index]=urls.get(480)||'';
        },true,newGame?1:hasPoster?4:2,'screenshot'));
    }
  }
  for(const game of record.games)for(const a of game.achievements||[]){delete a.cachedImage;add(a.image,[168],urls=>{a.cachedImage=urls.get(168);});}
  // The player avatar is public Xbox profile art; keep a 96px WebP
  // beside thumbnails so a full-size Mythic card never hotlinks it.
  delete record.profile.cachedAvatar;
  add(record.profile.avatar,[96],urls=>{record.profile.cachedAvatar=urls.get(96);},false,5,'avatar');

  const tasks=[...jobs.values()].sort((a,b)=>a.priority-b.priority);let cursor=0;
  async function worker(){
    while(cursor<tasks.length){
      const job=tasks[cursor++],url=job.url,urls=new Map<number,string>(),nameFor=(source:string,width:number)=>imageCacheName(source,width,job.generation);
      const missing=[...job.widths].filter(width=>{const name=nameFor(url,width),file=path.join(directory,name);if(validFile(name)){urls.set(width,base+name);reused++;return false;}return true;});
      // Screenshot thumbnails can be produced from the durable 1600px WebP.
      // Do not re-download an existing Store screenshot to create a 480px variant.
      const sourceWidth=missing.length?[...job.widths].filter(w=>w>Math.max(...missing)&&urls.has(w)).sort((a,b)=>a-b)[0]:undefined;
      if(missing.length&&Date.now()<deadline&&(!blocked||sourceWidth!==undefined)){
        try{
          const bytes=sourceWidth===undefined?await fetchImage(url,job.artworkWidths.size?LARGE_ARTWORK_LIMIT:PUBLIC_IMAGE_LIMIT):fs.readFileSync(path.join(directory,nameFor(url,sourceWidth)));
          if(sourceWidth===undefined)originalBytes+=bytes.length;
          for(const width of missing){const output=await convertImage(bytes,width),name=nameFor(url,width),file=path.join(directory,name);fs.writeFileSync(file+'.tmp',output);fs.renameSync(file+'.tmp',file);inspected.set(name,true);urls.set(width,base+name);webpBytes+=output.length;}
          if(sourceWidth===undefined)downloaded++;else derived+=missing.length;
        }catch(error){failures++;for(const role of job.roles)byRole[role].failed++;
          const message=error instanceof Error?error.message:'';
          const reason=/^artwork:(?:http-\d{3}|unsafe-redirect|redirect-limit|invalid-content|size-limit)$/.test(message)?message.slice(8):error instanceof Error&&['TimeoutError','AbortError'].includes(error.name)?'timeout':'fetch-or-decode';
          failureReasons[reason]=(failureReasons[reason]||0)+1;
        }
      }else if(missing.length){for(const role of job.roles)byRole[role].deferred++;}
      if([...job.artworkWidths].some(width=>!urls.has(width)))pendingArtwork++;
      for(const apply of job.apply)apply(urls);
    }
  }
  await Promise.all(Array.from({length:8},worker));
  // If the 30-day refresh fails, keep the prior cache for an unchanged source URL.
  for(const game of record.games){
    const candidates=fallbackGames.get(game.id)||[],first=(predicate:(old:Game)=>boolean)=>candidates.find(predicate);
    const source=game.image3x||game.image2x||game.image;
    const oldCover=first(g=>(g.image3x||g.image2x||g.image)===source&&((!game.cachedImage&&existsCached(g.cachedImage))||(!game.cachedImageLarge&&existsCached(g.cachedImageLarge))));
    if(oldCover){if(!game.cachedImage&&existsCached(oldCover.cachedImage))game.cachedImage=oldCover.cachedImage;if(!game.cachedImageLarge&&existsCached(oldCover.cachedImageLarge))game.cachedImageLarge=oldCover.cachedImageLarge;}
    // Never replace an approved, locally archived cover/hero with an
    // unverified new source merely because the Store metadata changed.
    // Keep source and cache coherent and make the catalog lookup retryable.
    if(!game.cachedImage||!game.cachedImageLarge){
     const old=first(g=>existsCached(g.cachedImage)&&existsCached(g.cachedImageLarge));
     if(old&&(old.image3x||old.image2x||old.image)!==source){
      game.image=old.image;game.image2x=old.image2x;game.image3x=old.image3x;
      game.cachedImage=old.cachedImage;game.cachedImageLarge=old.cachedImageLarge;delete game.artworkCheckedAt;
     }
    }
    const landscape=game.detailImage||game.imageWide;
    if(!game.cachedDetailImage){
     const old=first(g=>(g.detailImage||g.imageWide)===landscape&&existsCached(g.cachedDetailImage))||
      first(g=>!!(g.detailImage||g.imageWide)&&existsCached(g.cachedDetailImage));
     if(old){game.cachedDetailImage=old.cachedDetailImage;if((old.detailImage||old.imageWide)!==landscape){
      game.detailImage=old.detailImage;game.imageWide=old.imageWide;game.detailImagePurpose=old.detailImagePurpose;delete game.artworkCheckedAt;
     }}
    }
    if(!game.cachedPosterImage){const old=first(g=>g.posterImage===game.posterImage&&existsCached(g.cachedPosterImage))||
     first(g=>!!g.posterImage&&existsCached(g.cachedPosterImage));
     if(old){game.cachedPosterImage=old.cachedPosterImage;if(old.posterImage!==game.posterImage){game.posterImage=old.posterImage;game.posterImagePurpose=old.posterImagePurpose;delete game.artworkCheckedAt;}}
    }
    for(let i=0;i<(game.posterScreenshots||[]).length;i++){
      const shot=game.posterScreenshots![i];
      // A Store gallery may reorder screenshots. Match the original URL,
      // not the old array index, to preserve the correct daily frame.
      for(const field of ['cachedPosterScreenshots','cachedPosterScreenshotsSmall'] as const){
       if(game[field]?.[i])continue;
       for(const old of candidates){
        const index=old.posterScreenshots?.indexOf(shot)??-1;
        if(index>=0&&existsCached(old[field]?.[index])){game[field]![i]=old[field]![index];break;}
       }
      }
    }
    const oldAwards=new Map<string,NonNullable<Game['achievements']>[number]>();
    for(const old of candidates)for(const award of old.achievements||[])if(!oldAwards.has(award.id))oldAwards.set(award.id,award);
    for(const award of game.achievements||[]){const old=oldAwards.get(award.id);if(!award.cachedImage&&old?.image===award.image&&existsCached(old.cachedImage))award.cachedImage=old.cachedImage;}
  }
  if(!record.profile.cachedAvatar){const old=fallbackProfiles.find(p=>p.avatar===record.profile.avatar&&existsCached(p.cachedAvatar));if(old)record.profile.cachedAvatar=old.cachedAvatar;}
  const duplicatedFrames=record.games.reduce((sum,game)=>sum+dedupeCachedScreenshotFrames(game,directory),0);
  if(duplicatedFrames)console.log(`Mythic Screenshot 内容去重：移除 ${duplicatedFrames} 张实际重复的图片，保留官方顺序。`);
  // Keep only assets referenced by the current snapshot window; old generations
  // disappear after the corresponding records leave the encrypted 30-record history.
  const keep=referencedCacheFiles(record);for(const snapshot of retained)for(const name of referencedCacheFiles(snapshot))keep.add(name);
  for(const name of fs.readdirSync(directory))if(/^[a-f0-9]{32}-\d+\.webp$/.test(name)&&!keep.has(name))fs.unlinkSync(path.join(directory,name));
  const covers=record.games.filter(g=>g.cachedImage).length,achievements=record.games.flatMap(g=>g.achievements||[]).filter(a=>a.cachedImage).length;
  console.log(`图片缓存：封面 ${covers}/${record.games.length}，成就 ${achievements}，头像 ${record.profile.cachedAvatar?'已缓存':'仅原图'}；下载 ${downloaded}，复用 ${reused}，本地生成 ${derived}，失败 ${failures}；原图 ${originalBytes} 字节，WebP ${webpBytes} 字节；30天缓存代次 ${generation}${blocked?'；源站拒绝，已停止下载':''}`);
  console.log('Artwork integrity: '+JSON.stringify({invalidFiles,byRole,failureReasons}));
  return {covers,achievements,downloaded,reused,derived,failures,originalBytes,webpBytes,generation,pendingArtwork,invalidFiles,byRole};
}
