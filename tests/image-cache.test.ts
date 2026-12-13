import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {cacheRecordImages,convertImage,imageCacheName,imageSource,fetchPublicImageResponse,readPublicImageBytes,PUBLIC_IMAGE_LIMIT,LARGE_ARTWORK_LIMIT,IMAGE_CACHE_REFRESH_MS} from '../scripts/image-cache.ts';
import {validateRecord,type RecordData} from '../src/data.ts';
import {beijingDay,mythicBackdrop,mythicBackdropPreview} from '../src/mythic-assets.ts';
test('only known public artwork hosts and paths can be fetched; variants have stable distinct cache keys',()=>{
 assert.equal(imageSource('https://m.exophase.com/xbox/awards/s/abc.png'),'https://m.exophase.com/xbox/awards/s/abc.png');
 for(const url of ['http://m.exophase.com/xbox/awards/s/a','https://m.exophase.com.evil.test/xbox/awards/a','https://user@m.exophase.com/xbox/awards/a','https://m.exophase.com:8443/xbox/games/a','https://127.0.0.1/','https://m.exophase.com/account'])assert.equal(imageSource(url),null);
 assert.notEqual(imageCacheName('https://m.exophase.com/xbox/games/o/a',480),imageCacheName('https://m.exophase.com/xbox/games/o/a',1600));
});
test('WebP variants preserve aspect ratio, never upscale and reduce photographic payload',async()=>{
 const original=await sharp({create:{width:1920,height:1080,channels:3,background:'#445577'}}).png().toBuffer();
 const output=await convertImage(original,480),meta=await sharp(output).metadata();
 assert.equal(meta.format,'webp');assert.equal(meta.width,480);assert.equal(meta.height,270);assert.ok(output.length<original.length);
 const small=await sharp({create:{width:64,height:64,channels:4,background:'#887799'}}).png().toBuffer();
 assert.equal((await sharp(await convertImage(small,168)).metadata()).width,64);
});
test('duplicate artwork downloads once, a warm build needs no network, failures preserve original fallback',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-media-'));
 const record:RecordData={id:'t',at:new Date().toISOString(),profile:{xuid:'4285437',gamertag:'test',avatar:''},source:'Exophase',warnings:[],games:[{id:'1',name:'Test',image:'https://m.exophase.com/xbox/games/o/cover.png',devices:[],minutes:null,lastPlayed:null,total:2,earned:0,score:0,maxScore:0,achievements:['1','2'].map(id=>({id,name:id,image:'https://m.exophase.com/xbox/awards/s/shared.png',unlocked:false,unlockedAt:null,rarity:0}))}]};
 let requests=0;const bytes=await sharp({create:{width:192,height:108,channels:3,background:'#557788'}}).png().toBuffer();
 try{
  const stats=await cacheRecordImages(record,{directory,fetchImage:async()=>{requests++;return bytes;}});
  assert.equal(requests,2);assert.equal(stats.covers,1);assert.equal(stats.achievements,2);
  assert.equal(fs.readdirSync(directory).length,3);
  const warm=await cacheRecordImages(record,{directory,fetchImage:async()=>{throw Error('network must not be used');}});
  assert.equal(warm.downloaded,0);assert.equal(warm.failures,0);assert.equal(warm.reused,3);
  assert.ok(validateRecord(record).games[0].cachedImage);assert.ok(validateRecord(record).games[0].achievements?.[0].cachedImage);
  for(const name of fs.readdirSync(directory))fs.unlinkSync(path.join(directory,name));
  const failed=await cacheRecordImages(record,{directory,fetchImage:async()=>{throw Error('unavailable');}});
  assert.equal(failed.covers,0);assert.equal(failed.achievements,0);assert.equal(record.games[0].cachedImage,undefined);assert.ok(record.games[0].image.includes('exophase.com'));
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('wide detail artwork has a separate uncropped WebP cache from the square library cover',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-detail-'));
 const cover='https://store-images.s-microsoft.com/image/square';
 const hero='https://store-images.s-microsoft.com/image/wide';
 const record:RecordData={id:'a',at:new Date().toISOString(),profile:{xuid:'4285437',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[{id:'1',name:'Test',image:cover,detailImage:hero,posterImage:'https://store-images.s-microsoft.com/image/poster',devices:[],lastPlayed:null,minutes:0,earned:0,total:0,score:0,maxScore:0}]};
 const square=await sharp({create:{width:1200,height:1200,channels:3,background:'#334455'}}).png().toBuffer();
 const landscape=await sharp({create:{width:1600,height:900,channels:3,background:'#557799'}}).png().toBuffer();
 try{
  const result=await cacheRecordImages(record,{directory,fetchImage:async url=>url===hero?landscape:square});
  assert.equal(result.covers,1);
  assert.ok(record.games[0].cachedImageLarge);
  assert.ok(record.games[0].cachedDetailImage);
  assert.ok(record.games[0].cachedPosterImage);
  assert.notEqual(record.games[0].cachedImageLarge,record.games[0].cachedDetailImage);
  assert.notEqual(record.games[0].cachedPosterImage,record.games[0].cachedDetailImage);
  const detailPath=path.join(directory,imageCacheName(hero,1600));
  const info=await sharp(fs.readFileSync(detailPath)).metadata();
  assert.equal(info.width,1600);assert.equal(info.height,900);
  assert.equal(validateRecord(record).games[0].cachedDetailImage,record.games[0].cachedDetailImage);
  assert.equal(validateRecord(record).games[0].cachedPosterImage,record.games[0].cachedPosterImage);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('Mythic screenshot album caches each distinct image and keeps returned order, even when one download fails',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-mythic-gallery-'));
 const urls=['https://store-images.s-microsoft.com/image/one','https://store-images.s-microsoft.com/image/two','https://store-images.s-microsoft.com/image/three'];
 const game:RecordData['games'][number]={id:'2',name:'Mythic',image:urls[0],posterImage:urls[0],posterScreenshots:urls,posterRotationStartDay:'2026-11-06',
  devices:[],lastPlayed:null,minutes:0,earned:1,total:1,score:0,maxScore:0};
 const record:RecordData={id:'x',at:new Date().toISOString(),profile:{xuid:'4285437',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[game]};
 const bytes=await sharp({create:{width:1280,height:720,channels:3,background:'#445566'}}).png().toBuffer();
 const third=await sharp({create:{width:1280,height:720,channels:3,background:'#667788'}}).png().toBuffer();
 try{
  await cacheRecordImages(record,{directory,fetchImage:async url=>{
   if(url===urls[1])throw Error('simulated missing day two image');
   return url===urls[2]?third:bytes;
  }});
  assert.equal(game.cachedPosterScreenshots?.length,3);
  assert.equal(game.cachedPosterScreenshotsSmall?.length,3);
  assert.ok(game.cachedPosterScreenshots?.[0]?.endsWith(imageCacheName(urls[0],1600)));
  assert.ok(game.cachedPosterScreenshotsSmall?.[0]?.endsWith(imageCacheName(urls[0],480)));
  assert.equal(game.cachedPosterScreenshots?.[1],'');
  assert.equal(game.cachedPosterScreenshotsSmall?.[1],'');
  assert.ok(game.cachedPosterScreenshots?.[2]?.endsWith(imageCacheName(urls[2],1600)));
  assert.ok(game.cachedPosterScreenshotsSmall?.[2]?.endsWith(imageCacheName(urls[2],480)));
  assert.equal(validateRecord(record).games[0].cachedPosterScreenshots?.[1],'');
  assert.equal(validateRecord(record).games[0].cachedPosterScreenshotsSmall?.[1],'');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});


test('distinct Store screenshot addresses with identical pixels rotate as one unique frame',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-mythic-visual-dedupe-'));
 const urls=['a1','a2','b1','b2'].map(id=>'https://store-images.s-microsoft.com/image/'+id);
 const game:RecordData['games'][number]={id:'2',name:'Mythic',image:urls[0],posterImage:urls[0],
  posterScreenshots:[...urls],posterRotationStartDay:'2026-11-06',
  devices:[],lastPlayed:null,minutes:0,earned:1,total:1,score:0,maxScore:0};
 const record:RecordData={id:'x',at:new Date().toISOString(),
  profile:{xuid:'4285437',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[game]};
 const first=await sharp({create:{width:1280,height:720,channels:3,background:'#223344'}}).png().toBuffer();
 const second=await sharp({create:{width:1280,height:720,channels:3,background:'#bb8833'}}).png().toBuffer();
 try{
  await cacheRecordImages(record,{directory,fetchImage:async url=>urls.indexOf(url)<2?first:second});
  assert.deepEqual(game.posterScreenshots,[urls[0],urls[2]],'first instance of each picture survives');
  assert.equal(game.posterRotationStartDay,'2026-11-06','existing daily sequence is not reset');
  assert.equal(game.cachedPosterScreenshots?.length,2);
  assert.equal(game.cachedPosterScreenshotsSmall?.length,2);
  assert.ok(game.cachedPosterScreenshots?.[0]?.endsWith(imageCacheName(urls[0],1600)));
  assert.ok(game.cachedPosterScreenshots?.[1]?.endsWith(imageCacheName(urls[2],1600)));
  const day0=beijingDay(Date.parse('2026-11-06T12:00:00Z'));
  const day1=beijingDay(Date.parse('2026-11-07T12:00:00Z'));
  assert.equal(mythicBackdrop(game,day0),game.cachedPosterScreenshots?.[0]);
  assert.equal(mythicBackdrop(game,day1),game.cachedPosterScreenshots?.[1]);
  assert.notEqual(mythicBackdrop(game,day0),mythicBackdrop(game,day1));
  assert.equal(mythicBackdropPreview(game,day1),game.cachedPosterScreenshotsSmall?.[1]);
  assert.deepEqual(validateRecord(record).games[0].posterScreenshots,[urls[0],urls[2]]);
  const warm=await cacheRecordImages(record,{directory,fetchImage:async()=>{
   throw Error('previously archived frames must not be downloaded again');
  }});
  assert.equal(warm.downloaded,0);
  assert.equal(warm.failures,0);
  assert.deepEqual(game.posterScreenshots,[urls[0],urls[2]]);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('new 480px screenshot variants are derived from existing 1600px cache without downloading again',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-mythic-small-'));
 const shot='https://store-images.s-microsoft.com/image/previously-cached-screenshot';
 const game:RecordData['games'][number]={
  id:'9',name:'Mythic cached shot',image:shot,posterImage:shot,posterScreenshots:[shot],
  posterRotationStartDay:'2026-11-06',devices:[],lastPlayed:null,minutes:0,
  earned:1,total:1,score:0,maxScore:0
 };
 const record:RecordData={id:'x',at:new Date().toISOString(),profile:{xuid:'4285437',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[game]};
 try{
  const full=await sharp({create:{width:1600,height:900,channels:3,background:'#334466'}}).webp().toBuffer();
  fs.writeFileSync(path.join(directory,imageCacheName(shot,1600)),full);
  const result=await cacheRecordImages(record,{directory,fetchImage:async()=>{throw Error('Must NOT contact Microsoft to build preview');}});
  assert.equal(result.downloaded,0);
  assert.equal(result.failures,0);
  assert.equal(result.derived,1);
  assert.equal(game.cachedPosterScreenshots?.[0]?.endsWith(imageCacheName(shot,1600)),true);
  assert.equal(game.cachedPosterScreenshotsSmall?.[0]?.endsWith(imageCacheName(shot,480)),true);
  const small=await sharp(fs.readFileSync(path.join(directory,imageCacheName(shot,480)))).metadata();
  assert.deepEqual([small.width,small.height,small.format],[480,270,'webp']);
  const warmed=await cacheRecordImages(record,{directory,fetchImage:async()=>{throw Error('Already warm');}});
  assert.equal(warmed.derived,0,'Later hourly sync must not regenerate an existing preview');
  assert.equal(warmed.downloaded,0);
  assert.equal(warmed.failures,0);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('Xbox gamerpic is persisted as 96px WebP and reused without remote requests',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-avatar-'));
 const url='https://images-eds-ssl.xboxlive.com/image?gamerpic=fixture';
 const record:RecordData={id:'x',at:'2026-11-07T00:00:00Z',
  profile:{xuid:'4285437',gamertag:'Player',avatar:url},
  source:'Xbox',warnings:[],games:[]};
 const bytes=await sharp({create:{width:500,height:500,channels:3,background:'#b29277'}}).png().toBuffer();
 let requests=0;
 try{
  const first=await cacheRecordImages(record,{directory,fetchImage:async requested=>{
   assert.equal(requested,url);requests++;return bytes;
  }});
  assert.equal(first.downloaded,1);
  assert.equal(requests,1);
  assert.ok(record.profile.cachedAvatar?.endsWith(imageCacheName(url,96)));
  assert.equal(record.profile.avatar,url,'Xbox original avatar remains as a fallback');
  const meta=await sharp(fs.readFileSync(path.join(directory,imageCacheName(url,96)))).metadata();
  assert.deepEqual([meta.width,meta.height,meta.format],[96,96,'webp']);
  assert.equal(validateRecord(record).profile.cachedAvatar,record.profile.cachedAvatar);
  const warm=await cacheRecordImages(record,{directory,fetchImage:async()=>{throw Error('Avatar must not hit Microsoft again');}});
  assert.equal(warm.downloaded,0);assert.equal(warm.failures,0);
  assert.equal(requests,1);
  record.profile.avatar='https://images-eds-ssl.xboxlive.com/image?gamerpic=new-photo';
  await cacheRecordImages(record,{directory,fetchImage:async()=>bytes});
  assert.ok(record.profile.cachedAvatar?.endsWith(imageCacheName(record.profile.avatar,96)),
   'A changed Xbox gamerpic gets a new durable cache key');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('image cache refreshes on a 30-day generation boundary and retains prior snapshot assets',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-30d-refresh-'));
 const at=Date.parse('2026-11-01T00:00:00Z');
 const record:RecordData={id:'one',at:new Date(at).toISOString(),profile:{xuid:'1',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[{id:'1',name:'Game',image:'https://m.exophase.com/xbox/games/o/monthly-cover.png',devices:[],minutes:1,lastPlayed:null,total:1,earned:0,score:0,maxScore:0}]};
 const png=async(color:string)=>sharp({create:{width:256,height:256,channels:3,background:color}}).png().toBuffer();
 try{
  await cacheRecordImages(record,{directory,now:at,fetchImage:async()=>png('#334455')});
  const previous=structuredClone(record),oldName=record.games[0].cachedImage!.split('/').at(-1)!;
  const second=structuredClone(record);second.id='two';second.at=new Date(at+IMAGE_CACHE_REFRESH_MS).toISOString();
  await cacheRecordImages(second,{directory,now:at+IMAGE_CACHE_REFRESH_MS,retainedRecords:[previous],fetchImage:async()=>png('#778899')});
  const newName=second.games[0].cachedImage!.split('/').at(-1)!;
  assert.notEqual(newName,oldName);
  assert.ok(fs.existsSync(path.join(directory,oldName)),'the previous snapshot still references its old image');
  assert.ok(fs.existsSync(path.join(directory,newName)),'the new snapshot receives refreshed artwork');
  const third=structuredClone(second);third.id='three';third.at=new Date(at+2*IMAGE_CACHE_REFRESH_MS).toISOString();
  await cacheRecordImages(third,{directory,now:at+2*IMAGE_CACHE_REFRESH_MS,retainedRecords:[second],fetchImage:async()=>png('#99aabb')});
  assert.ok(!fs.existsSync(path.join(directory,oldName)),'expired snapshot artwork is pruned');
  assert.ok(fs.existsSync(path.join(directory,newName)),'artwork still referenced by a retained snapshot remains');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
test('failed 30-day refresh falls back to a retained cached cover',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-30d-fallback-'));
 const at=Date.parse('2026-11-01T00:00:00Z');
 const record:RecordData={id:'one',at:new Date(at).toISOString(),profile:{xuid:'1',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[{id:'1',name:'Game',image:'https://m.exophase.com/xbox/games/o/fallback-cover.png',devices:[],minutes:1,lastPlayed:null,total:1,earned:0,score:0,maxScore:0}]};
 try{
  await cacheRecordImages(record,{directory,now:at,fetchImage:async()=>sharp({create:{width:128,height:128,channels:3,background:'#334455'}}).png().toBuffer()});
  const previous=structuredClone(record),cached=record.games[0].cachedImage!,name=cached.split('/').at(-1)!;
  const next=structuredClone(record);next.at=new Date(at+IMAGE_CACHE_REFRESH_MS).toISOString();
  await cacheRecordImages(next,{directory,now:at+IMAGE_CACHE_REFRESH_MS,retainedRecords:[previous],fetchImage:async()=>{throw Error('temporary source failure');}});
  assert.equal(next.games[0].cachedImage,cached);
  assert.ok(fs.existsSync(path.join(directory,name)));
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('manual artwork refresh fetches identical source URLs with new cache keys, preserves old assets and leaves achievement icons warm',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-manual-art-'));
 const at=IMAGE_CACHE_REFRESH_MS*700+1000,manualAt=at+1000;
 const source=(name:string)=>'https://store-images.s-microsoft.com/image/'+name;
 const record:RecordData={id:'old',at:new Date(at).toISOString(),profile:{xuid:'12345',gamertag:'test',avatar:''},source:'Xbox',warnings:[],games:[{id:'1',name:'Game',image:source('square'),detailImage:source('hero'),posterImage:source('shot'),posterScreenshots:[source('shot')],devices:[],lastPlayed:null,minutes:1,total:1,earned:1,score:1,maxScore:1,achievements:[{id:'1',name:'Award',image:source('award'),unlocked:true,unlockedAt:null,rarity:null}]}]};
 const png=await sharp({create:{width:96,height:64,channels:3,background:'#334455'}}).png().toBuffer();
 try{
  await cacheRecordImages(record,{directory,now:at,fetchImage:async()=>png});
  const previous=structuredClone(record),next=structuredClone(record);
  next.artworkRefresh={at:new Date(manualAt).toISOString(),requestId:'00000000-1111-4444-8888-aaaaaaaaaaaa',catalogResolved:1,catalogTotal:1,pendingImages:null};
  const requested:string[]=[];
  const result=await cacheRecordImages(next,{directory,now:manualAt,retainedRecords:[previous],fetchImage:async url=>{requested.push(url);return png;}});
  assert.deepEqual(requested.sort(),[source('hero'),source('shot'),source('square')]);
  assert.equal(result.pendingArtwork,0);
  for(const field of ['cachedImage','cachedImageLarge','cachedDetailImage','cachedPosterImage'] as const){
   assert.notEqual(next.games[0][field],previous.games[0][field]);
   assert.ok(fs.existsSync(path.join(directory,previous.games[0][field]!.split('/').at(-1)!)));
  }
  assert.notDeepEqual(next.games[0].cachedPosterScreenshots,previous.games[0].cachedPosterScreenshots);
  assert.notDeepEqual(next.games[0].cachedPosterScreenshotsSmall,previous.games[0].cachedPosterScreenshotsSmall);
  assert.equal(next.games[0].achievements![0].cachedImage,previous.games[0].achievements![0].cachedImage);
  assert.deepEqual(validateRecord(next).artworkRefresh,next.artworkRefresh);
  const warm=await cacheRecordImages(next,{directory,now:manualAt+1000,retainedRecords:[previous],fetchImage:async()=>{throw Error('manual revision should remain warm');}});
  assert.equal(warm.downloaded,0);assert.equal(warm.pendingArtwork,0);assert.equal(warm.failures,0);
  const failed=structuredClone(next);failed.artworkRefresh={...next.artworkRefresh,at:new Date(manualAt+2000).toISOString()};
  const degraded=await cacheRecordImages(failed,{directory,now:manualAt+2000,retainedRecords:[next,previous],fetchImage:async()=>{throw Error('offline');}});
  assert.equal(degraded.pendingArtwork,3);assert.equal(failed.games[0].cachedImage,next.games[0].cachedImage);assert.equal(failed.games[0].cachedDetailImage,next.games[0].cachedDetailImage);assert.equal(failed.games[0].cachedPosterImage,next.games[0].cachedPosterImage);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('new Xbox cover and hero requests precede routine artwork and achievement refresh',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-new-art-'));
 const make=(id:string)=>({id,name:id,image:'https://store-images.s-microsoft.com/image/'+id,detailImage:'https://store-images.s-microsoft.com/image/'+id+'-hero',devices:[],lastPlayed:null,minutes:0,total:0,earned:0,score:0,maxScore:0});
 const profile={xuid:'4285437',gamertag:'fixture',avatar:''};
 const old:RecordData={id:'old',at:new Date().toISOString(),profile,games:[make('old')],source:'Xbox',warnings:[]};
 const record:RecordData={...old,id:'next',games:[make('old'),make('new')]};
 const calls:string[]=[],bytes=await sharp({create:{width:64,height:64,channels:3,background:'#123456'}}).png().toBuffer();
 try{
  await cacheRecordImages(record,{directory,retainedRecords:[old],fetchImage:async url=>{calls.push(url);return bytes;}});
  assert.deepEqual(calls.slice(0,2),[record.games[1].image,record.games[1].detailImage]);assert.ok(record.games.every(g=>g.cachedImage&&g.cachedDetailImage));
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('Xbox cache detects truncation, retains verified prior artwork on failed source change and matches reordered screenshot URLs',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'playlog-integrity-'));
 const now=Date.parse('2026-12-12T00:00:00Z'),url=(n:string)=>'https://store-images.s-microsoft.com/image/'+n;
 const record={id:'a',at:new Date(now).toISOString(),source:'Xbox',warnings:[],profile:{xuid:'1',gamertag:'fixture',avatar:''},games:[{id:'1',name:'Fixture',image:url('square'),detailImage:url('hero'),posterImage:url('shot1'),posterScreenshots:[url('shot1'),url('shot2')],posterRotationStartDay:'2026-11-06',devices:[],minutes:1,lastPlayed:null,total:1,earned:1,score:1,maxScore:1}]} as RecordData;
 const png=async(s:string)=>sharp({create:{width:96,height:64,channels:3,background:s}}).png().toBuffer();
 try{
  await cacheRecordImages(record,{directory,now,fetchImage:async u=>png(u.endsWith('shot2')?'#456789':'#123456')});
  const previous=structuredClone(record),g=record.games[0];
  const filename=g.cachedImage!.split('/').at(-1)!;fs.truncateSync(path.join(directory,filename),20);
  const repaired=await cacheRecordImages(record,{directory,now,retainedRecords:[previous],fetchImage:async()=>png('#123456')});
  assert.equal(repaired.invalidFiles,1);assert.equal((await sharp(fs.readFileSync(path.join(directory,filename))).metadata()).format,'webp');
  g.image=url('new-square');g.detailImage=url('new-hero');g.posterScreenshots=[url('shot2'),url('shot1')];g.artworkCheckedAt=record.at;
  const next=await cacheRecordImages(record,{directory,now:now+IMAGE_CACHE_REFRESH_MS,retainedRecords:[previous],fetchImage:async()=>{throw Error('offline');}});
  assert.equal(g.image,previous.games[0].image);assert.equal(g.detailImage,previous.games[0].detailImage);assert.equal(g.cachedImage,previous.games[0].cachedImage);
  assert.equal(g.artworkCheckedAt,undefined);assert.deepEqual(g.cachedPosterScreenshots,[...previous.games[0].cachedPosterScreenshots!].reverse());
  assert.equal(g.posterRotationStartDay,'2026-11-06');assert.ok(next.byRole.screenshot.failed>0);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});


test('Public image redirects stay within the existing artwork allowlist and do not bypass HTTP refusal',async()=>{
 const start='https://store-images.s-microsoft.com/image/test',target='https://images-eds-ssl.xboxlive.com/image/test';
 let calls:string[]=[];
 const ok=await fetchPublicImageResponse(start,async(url)=>{calls.push(String(url));return calls.length===1?new Response(null,{status:302,headers:{location:target}}):new Response('ok');});
 assert.equal(ok.status,200);assert.deepEqual(calls,[start,target]);
 calls=[];await assert.rejects(fetchPublicImageResponse(start,async(url)=>{calls.push(String(url));return new Response(null,{status:302,headers:{location:'https://unrelated.example/a'}});}),/unsafe-redirect/);assert.deepEqual(calls,[start]);
 const denied=await fetchPublicImageResponse(start,async()=>new Response(null,{status:403}));assert.equal(denied.status,403);
});


test('official high-resolution art can exceed the thumbnail limit, with both declared and streamed size bounds',async()=>{
 const bytes=new Uint8Array(PUBLIC_IMAGE_LIMIT+1);
 await assert.rejects(readPublicImageBytes(new Response(bytes)),/size-limit/);
 assert.equal((await readPublicImageBytes(new Response(bytes),LARGE_ARTWORK_LIMIT)).length,bytes.length);
 await assert.rejects(readPublicImageBytes(new Response(null,{headers:{'content-length':String(LARGE_ARTWORK_LIMIT+1)}}),LARGE_ARTWORK_LIMIT),/size-limit/);
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(9));c.enqueue(new Uint8Array(8));c.close();}});
 await assert.rejects(readPublicImageBytes(new Response(stream),16),/size-limit/);
});
