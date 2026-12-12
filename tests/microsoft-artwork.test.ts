import {test} from 'node:test';
import assert from 'node:assert/strict';
import {australianArtwork,artworkCheckDue,AU_ARTWORK_CHECK_MS} from '../scripts/microsoft-artwork.ts';
import type {RecordData} from '../src/data.ts';
const image=(purpose:string,width:number,height:number,uri:string)=>({ImagePurpose:purpose,Width:width,Height:height,Uri:'//store-images.s-microsoft.com/'+uri});
test('AU catalog selects TitledHeroArt before higher-resolution SuperHeroArt, never a screenshot',async()=>{
 const record={games:[{id:'1860967704',name:'ACE COMBAT 8: WINGS OF THEVE',image:'',achievements:[{name:'中文成就',description:'中文描述'}]}]} as RecordData;
 const answer=await australianArtwork(record,async(input,init)=>{
  const url=new URL(String(input));
  assert.equal(url.searchParams.get('alternateId'),'XboxTitleId');
  assert.equal(url.searchParams.get('Value'),'1860967704');
  assert.equal(url.searchParams.get('market'),'AU');
  assert.equal(url.searchParams.get('languages'),'en-AU,en,neutral');
  assert.equal(init?.headers,undefined);
  return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en',ProductTitle:'ACE COMBAT 8: WINGS OF THEVE',Images:[
   image('Screenshot',3840,2160,'shot'),
   image('TitledHeroArt',1920,1080,'titled'),
   image('SuperHeroArt',3840,2160,'hero'),
   image('BoxArt',2160,2160,'square')
  ]}]}]});
 });
 assert.equal(answer.landscapes,1);
 assert.equal(record.games[0].image,'https://store-images.s-microsoft.com/square');
 assert.equal(record.games[0].detailImage,'https://store-images.s-microsoft.com/titled');
 assert.equal(record.games[0].detailImagePurpose,'TitledHeroArt');
 assert.equal(record.games[0].posterImage,'https://store-images.s-microsoft.com/shot');
 assert.equal(record.games[0].posterImagePurpose,'Screenshot',
  'Mythic poster uses the first AU Store screenshot instead of a hero');
 assert.equal(record.games[0].posterSelectionVersion,3);
 assert.equal(record.games[0].achievements![0].name,'中文成就');
});
test('Missing TitledHeroArt uses SuperHeroArt, then BoxArt if no hero exists',async()=>{
 const make=(id:string)=>({games:[{id,name:'Game',image:'',detailImage:'https://store-images.s-microsoft.com/old'}]}) as RecordData;
 const titled=make('22'),square=make('33');
 const request:typeof fetch=async input=>Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'Game',Images:[
 image('Screenshot',3840,2160,'shot'),
 ...(String(input).includes('Value=22')?[image('SuperHeroArt',1920,1080,'hero')]:[]),
 image('BoxArt',2160,2160,'box')
 ]}]}]});
 await australianArtwork(titled,request);
 await australianArtwork(square,request);
 assert.equal(titled.games[0].detailImagePurpose,'SuperHeroArt');
 assert.equal(titled.games[0].detailImage,'https://store-images.s-microsoft.com/hero');
 assert.equal(titled.games[0].posterImage,'https://store-images.s-microsoft.com/shot');
 assert.equal(titled.games[0].posterImagePurpose,'Screenshot');
 assert.equal(square.games[0].image,'https://store-images.s-microsoft.com/box');
 assert.equal(square.games[0].detailImage,undefined);
 assert.equal(square.games[0].detailImagePurpose,undefined);
 assert.equal(square.games[0].posterImage,'https://store-images.s-microsoft.com/shot');
 assert.equal(square.games[0].posterImagePurpose,'Screenshot');
});
test('Verified AU TitledHeroArt remains reusable for incremental sync',async()=>{
 const old={games:[{id:'123',name:'Game',image:'https://store-images.s-microsoft.com/image/square',detailImage:'https://store-images.s-microsoft.com/image/hero',detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/shot',posterImagePurpose:'Screenshot',posterSelectionVersion:2,artworkCheckedAt:new Date().toISOString()}]} as RecordData;
 const next={games:[{id:'123',name:'Game',image:''}]} as RecordData;
 await australianArtwork(next,async()=>{throw Error('should not contact catalog');},old);
 assert.equal(next.games[0].detailImage,old.games[0].detailImage);
 assert.equal(next.games[0].posterImage,old.games[0].posterImage);
 assert.equal(next.games[0].posterSelectionVersion,2);
});

test('An existing untitled SuperHeroArt is replaced by a titled image on refresh',async()=>{
 const old={games:[{id:'1860967704',name:'ACE COMBAT 8',image:'https://store-images.s-microsoft.com/image/square',detailImage:'https://store-images.s-microsoft.com/image/old-untitled',detailImagePurpose:'SuperHeroArt'}]} as RecordData;
 const next=structuredClone(old);
 let calls=0;
 await australianArtwork(next,async()=>{
  calls++;
  return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'ACE COMBAT 8',Images:[
   image('BoxArt',2160,2160,'image/square'),
   image('SuperHeroArt',3840,2160,'image/untitled'),
   image('TitledHeroArt',1920,1080,'image/titled')
  ]}]}]});
 },old);
 assert.equal(calls,1,'Old untitled artwork must not take the incremental fast path');
 assert.equal(next.games[0].detailImagePurpose,'TitledHeroArt');
 assert.equal(next.games[0].detailImage,'https://store-images.s-microsoft.com/image/titled');
 assert.equal(next.games[0].cachedDetailImage,undefined);
 assert.equal(next.games[0].posterImagePurpose,'SuperHeroArt');
 assert.equal(next.games[0].posterImage,'https://store-images.s-microsoft.com/image/untitled');
});

test('Mythic background takes the first Screenshot in API order, not the largest one',async()=>{
 const record={games:[{id:'7',name:'Game',image:'',earned:1,total:1}]} as RecordData;
 await australianArtwork(record,async()=>Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'Game',Images:[
  image('BoxArt',1024,1024,'image/cover'),
  image('SuperHeroArt',3840,2160,'image/hero'),
  image('Screenshot',1280,720,'image/first-shot'),
  image('Screenshot',3840,2160,'image/later-4k-shot'),
 ]}]}]}));
 assert.equal(record.games[0].posterImage,'https://store-images.s-microsoft.com/image/first-shot');
 assert.equal(record.games[0].posterImagePurpose,'Screenshot');
 assert.deepEqual(record.games[0].posterScreenshots,[
  'https://store-images.s-microsoft.com/image/first-shot',
  'https://store-images.s-microsoft.com/image/later-4k-shot'
 ]);
 assert.match(record.games[0].posterRotationStartDay||'',/^\d{4}-\d{2}-\d{2}$/);
});

test('Already-Mythic legacy hero posters upgrade once; later syncs reuse the Screenshot',async()=>{
 const old={games:[{id:'8',name:'Game',image:'https://store-images.s-microsoft.com/image/cover',
  detailImage:'https://store-images.s-microsoft.com/image/titled',
  detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/hero',
  posterImagePurpose:'SuperHeroArt',earned:1,total:1}]} as RecordData;
 const next={games:[{id:'8',name:'Game',image:'',earned:1,total:1}]} as RecordData;
 let calls=0;
 await australianArtwork(next,async()=>{calls++;
  return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'Game',Images:[
   image('BoxArt',1024,1024,'image/cover'),
   image('TitledHeroArt',1920,1080,'image/titled'),
   image('SuperHeroArt',1920,1080,'image/hero'),
   image('Screenshot',1920,1080,'image/first-shot')
  ]}]}]});
 },old);
 assert.equal(calls,1);
 assert.equal(next.games[0].posterImage,'https://store-images.s-microsoft.com/image/first-shot');
 assert.equal(next.games[0].posterSelectionVersion,3);
 const again={games:[{id:'8',name:'Game',image:'',earned:1,total:1}]} as RecordData;
 await australianArtwork(again,async()=>{throw Error('versioned poster should be reused');},next);
 assert.equal(again.games[0].posterImage,next.games[0].posterImage);
 assert.equal(again.games[0].posterSelectionVersion,3);
});

test('independent Mythic albums preserve AU API order and reuse a complete gallery on later syncs',async()=>{
 const make=(id:string)=>({games:[{id,name:'Game',image:'',earned:1,total:1}]}) as RecordData;
 const first=make('10'),second=make('11');
 const request:typeof fetch=async input=>{
  const id=new URL(String(input)).searchParams.get('Value');
  return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'Game',Images:[
   image('BoxArt',1080,1080,'image/cover-'+id),
   image('TitledHeroArt',1920,1080,'image/titled-'+id),
   image('Screenshot',1920,1080,'image/first-'+id),
   ...(id==='10'?[image('Screenshot',1920,1080,'image/second-10'),image('Screenshot',1920,1080,'image/third-10')]:[])
  ]}]}]});
 };
 await australianArtwork(first,request);
 await australianArtwork(second,request);
 assert.deepEqual(first.games[0].posterScreenshots,[
  'https://store-images.s-microsoft.com/image/first-10',
  'https://store-images.s-microsoft.com/image/second-10',
  'https://store-images.s-microsoft.com/image/third-10'
 ]);
 assert.deepEqual(second.games[0].posterScreenshots,['https://store-images.s-microsoft.com/image/first-11']);
 const refreshed=make('10');
 await australianArtwork(refreshed,async()=>{throw Error('must reuse already versioned screenshot album');},first);
 assert.deepEqual(refreshed.games[0].posterScreenshots,first.games[0].posterScreenshots);
 assert.equal(refreshed.games[0].posterRotationStartDay,first.games[0].posterRotationStartDay);
});

test('a legacy Mythic with a version-two poster reloads the screenshot album once',async()=>{
 const old={games:[{id:'99',name:'Game',image:'https://store-images.s-microsoft.com/image/cover',
  detailImage:'https://store-images.s-microsoft.com/image/title',
  detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/shot-one',
  posterSelectionVersion:2,posterImagePurpose:'Screenshot',earned:1,total:1}]} as RecordData;
 const next=structuredClone(old);
 let calls=0;
 await australianArtwork(next,async()=>{calls++;return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'Game',Images:[
  image('BoxArt',1080,1080,'image/cover'),
  image('TitledHeroArt',1920,1080,'image/title'),
  image('Screenshot',1920,1080,'image/shot-one'),
  image('Screenshot',1920,1080,'image/shot-two')
 ]}]}]});},old);
 assert.equal(calls,1);
 assert.equal(next.games[0].posterSelectionVersion,3);
 assert.deepEqual(next.games[0].posterScreenshots,[
  'https://store-images.s-microsoft.com/image/shot-one','https://store-images.s-microsoft.com/image/shot-two'
 ]);
});

test('fresh AU screenshot metadata removes repeated size variants but keeps every distinct scene in order',async()=>{
 const record={games:[{id:'7',name:'Way of the Sword',image:'',earned:1,total:1}]} as RecordData;
 await australianArtwork(record,async()=>Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{
  Language:'en-AU',ProductTitle:'Way of the Sword',Images:[
   image('BoxArt',1024,1024,'image/cover'),
   image('Screenshot',1280,720,'image/repeated?w=720'),
   image('Screenshot',1920,1080,'image/repeated?w=1080'),
   image('Screenshot',1920,1080,'image/next-scene?w=1080')
  ]}]}]}));
 assert.deepEqual(record.games[0].posterScreenshots,[
  'https://store-images.s-microsoft.com/image/repeated?w=720',
  'https://store-images.s-microsoft.com/image/next-scene?w=1080'
 ]);
});
test('incremental Mythic gallery removes old repeated screenshots without resetting rotation start day',async()=>{
 const old={games:[{id:'7',name:'Way of the Sword',image:'https://store-images.s-microsoft.com/image/cover',
  detailImage:'https://store-images.s-microsoft.com/image/titled',
  detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/repeated',
  posterImagePurpose:'Screenshot',posterSelectionVersion:3,earned:1,total:1,artworkCheckedAt:new Date().toISOString(),
  posterScreenshots:['https://store-images.s-microsoft.com/image/repeated?w=720',
   'https://store-images.s-microsoft.com/image/repeated?w=1080',
   'https://store-images.s-microsoft.com/image/scene-two'],
  posterRotationStartDay:'2026-11-06'}]} as RecordData;
 const fresh={games:[{id:'7',name:'Way of the Sword',image:'',earned:1,total:1}]} as RecordData;
 await australianArtwork(fresh,async()=>{throw Error('Must reuse prior gallery');},old);
 assert.deepEqual(fresh.games[0].posterScreenshots,[
  'https://store-images.s-microsoft.com/image/repeated?w=720',
  'https://store-images.s-microsoft.com/image/scene-two'
 ]);
 assert.equal(fresh.games[0].posterRotationStartDay,'2026-11-06');
});

test('seven-day Australian Store audit updates Wuthering Waves square and wide cover',async()=>{
 const yesterday=new Date(Date.now()-86400_000).toISOString();
 const eightDays=new Date(Date.now()-8*86400_000).toISOString();
 const current=new Date().toISOString();
 assert.equal(AU_ARTWORK_CHECK_MS,604800000);
 assert.equal(artworkCheckDue(eightDays,current),true);
 assert.equal(artworkCheckDue(yesterday,current),false);
 assert.equal(artworkCheckDue(undefined,current),true);
 const old={games:[{id:'201',name:'Wuthering Waves',
  image:'https://store-images.s-microsoft.com/image/old-square',
  detailImage:'https://store-images.s-microsoft.com/image/old-titled',
  detailImagePurpose:'TitledHeroArt',
  posterImage:'https://store-images.s-microsoft.com/image/old-shot',
  posterImagePurpose:'Screenshot',posterSelectionVersion:3,artworkCheckedAt:eightDays,
  earned:0,total:1}]} as RecordData;
 const fresh={at:current,games:[{id:'201',name:'Wuthering Waves',image:'',earned:0,total:1}]} as RecordData;
 let calls=0;
 const request:typeof fetch=async()=>{calls++;return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{
  Language:'en-AU',ProductTitle:'Wuthering Waves',Images:[
   image('BoxArt',1024,1024,'image/new-square'),
   image('TitledHeroArt',1920,1080,'image/new-titled'),
   image('Screenshot',1920,1080,'image/new-shot')
  ]}]}]});};
 const checked=await australianArtwork(fresh,request,old);
 assert.equal(calls,1);
 assert.equal(checked.squareChanged,1);
 assert.equal(checked.heroChanged,1);
 assert.equal(fresh.games[0].image,'https://store-images.s-microsoft.com/image/new-square');
 assert.equal(fresh.games[0].detailImage,'https://store-images.s-microsoft.com/image/new-titled');
 assert.equal(fresh.games[0].artworkCheckedAt,current);
 const next={at:new Date(Date.parse(current)+3600_000).toISOString(),games:[{id:'201',name:'Wuthering Waves',image:'',earned:0,total:1}]} as RecordData;
 const reused=await australianArtwork(next,async()=>{throw Error('must not fetch every hour');},fresh);
 assert.equal(reused.queried,0);
 assert.equal(next.games[0].image,fresh.games[0].image);
 assert.equal(next.games[0].detailImage,fresh.games[0].detailImage);
});
test('weekly AU lookup missing data preserves old cover and remains retryable',async()=>{
 const old={games:[{id:'201',name:'Wuthering Waves',image:'https://store-images.s-microsoft.com/image/old-square',
  detailImage:'https://store-images.s-microsoft.com/image/old-titled',detailImagePurpose:'TitledHeroArt',
  posterImage:'https://store-images.s-microsoft.com/image/old-shot',posterImagePurpose:'Screenshot',
  posterSelectionVersion:3,artworkCheckedAt:'2026-01-01T00:00:00Z'}]} as RecordData;
 const fresh={at:new Date().toISOString(),games:[{id:'201',name:'Wuthering Waves',image:''}]} as RecordData;
 const answer=await australianArtwork(fresh,async()=>new Response('',{status:404}),old);
 assert.equal(answer.queried,1);
 assert.equal(fresh.games[0].image,old.games[0].image);
 assert.equal(fresh.games[0].detailImage,old.games[0].detailImage);
 assert.equal(fresh.games[0].artworkCheckedAt,old.games[0].artworkCheckedAt);
});

test('temporary Store failures retry, then preserve previous artwork without aborting Xbox sync',async()=>{
 const old={games:[
  {id:'201',name:'Wuthering Waves',image:'https://store-images.s-microsoft.com/image/old-square',detailImage:'https://store-images.s-microsoft.com/image/old-hero',detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/old-shot',posterSelectionVersion:3,artworkCheckedAt:'2026-01-01T00:00:00Z'},
  {id:'202',name:'Second Game',image:'https://store-images.s-microsoft.com/image/second-square',detailImage:'https://store-images.s-microsoft.com/image/second-hero',detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/second-shot',posterSelectionVersion:3,artworkCheckedAt:'2026-01-01T00:00:00Z'}
 ]} as RecordData;
 const fresh={at:new Date().toISOString(),games:old.games.map(g=>({id:g.id,name:g.name,image:'https://images-eds-ssl.xboxlive.com/image/fallback'}))} as RecordData;
 let calls=0;
 const result=await australianArtwork(fresh,async()=>{calls++;return new Response('',{status:503});},old,{pause:async()=>{}});
 assert.equal(calls,3);assert.equal(result.failures,1);assert.equal(result.unavailable,true);
 assert.equal(fresh.games[0].image,old.games[0].image);assert.equal(fresh.games[1].image,old.games[1].image);
});
test('a new title retains its Xbox image when Store metadata is temporarily unavailable',async()=>{
 const fresh={at:new Date().toISOString(),games:[{id:'301',name:'New Xbox Game',image:'https://images-eds-ssl.xboxlive.com/image/original'}]} as RecordData;
 const result=await australianArtwork(fresh,async()=>{throw Error('offline');},undefined,{pause:async()=>{}});
 assert.equal(result.failures,1);
 assert.equal(fresh.games[0].image,'https://images-eds-ssl.xboxlive.com/image/original');
});

test('manual artwork refresh bypasses a fresh seven-day catalog entry and updates square, hero and Mythic gallery',async()=>{
 const now=new Date().toISOString(),old={at:now,games:[{id:'7',name:'Game',image:'https://store-images.s-microsoft.com/image/old-cover',detailImage:'https://store-images.s-microsoft.com/image/old-hero',detailImagePurpose:'TitledHeroArt',posterImage:'https://store-images.s-microsoft.com/image/old-shot',posterSelectionVersion:3,posterScreenshots:['https://store-images.s-microsoft.com/image/old-shot'],posterRotationStartDay:'2026-11-06',artworkCheckedAt:now,earned:1,total:1}]} as RecordData;
 const fresh=structuredClone(old);let calls=0;
 const answer=await australianArtwork(fresh,async()=>{calls++;return Response.json({Products:[{ProductKind:'Game',LocalizedProperties:[{Language:'en-AU',ProductTitle:'Game',Images:[
 image('BoxArt',1024,1024,'image/new-cover'),image('TitledHeroArt',1920,1080,'image/new-hero'),
 image('Screenshot',1920,1080,'image/new-shot'),image('Screenshot',1920,1080,'image/new-shot2')
 ]}]}]});},old,{force:true});
 assert.equal(calls,1);assert.equal(answer.resolved,1);
 assert.ok(fresh.games[0].image.endsWith('/new-cover'));
 assert.ok(fresh.games[0].detailImage?.endsWith('/new-hero'));
 assert.ok(fresh.games[0].posterImage?.endsWith('/new-shot'));
 assert.equal(fresh.games[0].posterScreenshots?.length,2);
 assert.equal(fresh.games[0].posterRotationStartDay,'2026-11-06');
});
test('force refresh retains old artwork if Store returns invalid metadata',async()=>{
 const now=new Date().toISOString(),old={at:now,games:[{id:'8',name:'Game',image:'https://store-images.s-microsoft.com/image/old-cover',detailImage:'https://store-images.s-microsoft.com/image/old-hero',posterImage:'https://store-images.s-microsoft.com/image/old-shot',posterSelectionVersion:3,artworkCheckedAt:now}]} as RecordData;
 const fresh=structuredClone(old);
 const result=await australianArtwork(fresh,async()=>Response.json({Products:{bad:'shape'}}),old,{force:true});
 assert.equal(result.failures,1);assert.equal(result.resolved,0);
 assert.equal(fresh.games[0].image,old.games[0].image);assert.equal(fresh.games[0].detailImage,old.games[0].detailImage);assert.equal(fresh.games[0].posterImage,old.games[0].posterImage);
});

test('new Xbox games are looked up before established titles without reordering the archive',async()=>{
 const old={id:'old',name:'Old',image:'https://store-images.s-microsoft.com/image/old'};
 const fresh={id:'new',name:'New',image:''};
 const record={games:[{...old},{...fresh}]} as RecordData;
 const calls:string[]=[];
 await australianArtwork(record,async input=>{calls.push(new URL(String(input)).searchParams.get('Value')!);return Response.json({Products:[]});},{games:[old]} as RecordData);
 assert.deepEqual(calls,['new','old']);assert.deepEqual(record.games.map(g=>g.id),['old','new']);
});
