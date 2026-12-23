import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {rankGrids,queryGrids,loadGrid,enrichGrids} from '../tools/steamgriddb-square-lab.mjs';
const grid=(id,extra={})=>({id,url:'https://cdn.steamgriddb.com/grid/'+id+'.png',width:512,height:512,style:'alternate',upvotes:10,downvotes:0,...extra});
test('filters non-square, unsafe, blurred, duplicate and wrong hosts',()=>{
 const rows=[grid(1),grid(1),grid(2,{width:600}),grid(3,{nsfw:true}),grid(4,{style:'blurred'}),grid(5,{url:'https://other.example/5.png'}),grid(6,{humor:true})];
 assert.deepEqual(rankGrids(rows).map(x=>x.id),[1]);
});
test('prefers full cover styles, vote confidence and then native resolution',()=>{
 const rows=[grid(1,{upvotes:1}),grid(2,{upvotes:40,downvotes:2}),grid(3,{upvotes:40,downvotes:2,width:1024,height:1024}),grid(4,{style:'material',upvotes:1000})];
 assert.deepEqual(rankGrids(rows).map(x=>x.id),[3,2,1,4]);
});
test('auth only reaches API; request uses exact app id and filters',async()=>{
 const r=await queryGrids(42,'fixture-key',async(url,init)=>{
  assert.equal(url.pathname,'/api/v2/grids/steam/42');assert.equal(url.searchParams.get('dimensions'),'512x512,1024x1024');assert.equal(init.headers.Authorization,'Bearer fixture-key');
  return Response.json({success:true,data:[grid(1)]});
 });
 assert.equal(r.status,'ok');
 await assert.rejects(queryGrids(42,'wrong',async()=>new Response('',{status:401})),/SGDB_AUTH/);
});
test('verifies actual native image dimensions and retains bytes',async()=>{
 const buf=await sharp({create:{width:512,height:512,channels:3,background:'blue'}}).png().toBuffer();
 const fetcher=async(url,init)=>{assert.equal(init.headers,undefined);return new Response(buf);};
 const a=await loadGrid(grid(1),fetcher);
 assert.equal(a.width,512);assert.deepEqual(Buffer.from(a.data,'base64'),buf);
 assert.equal(await loadGrid(grid(2,{width:1024,height:1024}),fetcher),null);
});
test('chooses first valid ranked image and preserves native fallback and hero',async()=>{
 const buf=await sharp({create:{width:512,height:512,channels:3,background:'blue'}}).png().toBuffer();
 const official={tier:'P0',width:256,data:'original'},hero={width:616,data:'unchanged'};
 const report={games:[{appid:1,minutes:100,nativeArtwork:{square:official,hero}},{appid:2,minutes:80,nativeArtwork:{square:official,hero}}]};
 const fetcher=async(url)=>String(url).includes('/grids/steam/')?Response.json({success:true,data:String(url).includes('/steam/2?')?[]:[grid(1),grid(2,{upvotes:1})]}):new Response(buf);
 const r=await enrichGrids(report,'key',fetcher);
 assert.equal(r.selected,1);assert.equal(r.fallback,1);assert.equal(report.games[0].nativeArtwork.square.tier,'SGDB');assert.equal(report.games[0].nativeArtwork.officialSquare,official);assert.equal(report.games[1].nativeArtwork.square,official);assert.equal(report.games[0].nativeArtwork.hero,hero);assert.equal(report.games[0].minutes,100);
});
