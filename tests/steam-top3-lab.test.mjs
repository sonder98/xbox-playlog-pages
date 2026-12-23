import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {collectTop3,packCandidate} from '../tools/steam-top3-lab.mjs';
const grid=(id,upvotes)=>({id,url:'https://cdn2.steamgriddb.com/grid/'+id+'.png',width:512,height:512,style:'alternate',upvotes,downvotes:0});
const bytes=await sharp({create:{width:512,height:512,channels:3,background:'blue'}}).png().toBuffer();
test('preserves square canvas and bounds stored image size',async()=>{
 const packed=await packCandidate({width:512,height:512,data:bytes.toString('base64')});
 assert.equal(packed.width,512);assert.equal(packed.height,512);assert.equal(packed.type,'image/webp');
 assert.ok(Buffer.from(packed.data,'base64').length<=160*1024);
});
test('collects ranked TOP3, skips unavailable images, preserves official fallback and hero',async()=>{
 const hero={data:'hero'},official={tier:'P0',data:'official'};
 const report={games:[{appid:1,minutes:100,nativeArtwork:{hero,square:official,portraitCrop:{data:'crop'}}},{appid:2,nativeArtwork:{hero,square:official}}]};
 const fetcher=async url=>String(url).includes('/grids/steam/')?Response.json({success:true,data:String(url).includes('/steam/2?')?[]:[grid(4,2),grid(3,8),grid(2,20),grid(1,30)]}):String(url).endsWith('/1.png')?new Response('',{status:404}):new Response(bytes);
 const s=await collectTop3(report,'fixture',fetcher);
 assert.equal(s.three,1);assert.equal(s.zero,1);assert.equal(s.officialFallback,1);
 assert.deepEqual(report.games[0].nativeArtwork.sgdb.candidates.map(x=>x.gridId),[2,3,4]);
 assert.equal(report.games[0].nativeArtwork.sgdb.selectedId,2);
 assert.equal(report.games[0].nativeArtwork.hero,hero);
 assert.equal(report.games[0].minutes,100);
 assert.equal(report.games[0].nativeArtwork.portraitCrop,undefined);
 assert.equal(report.games[1].nativeArtwork.square,official);
});
test('retains actual candidate count when fewer than three exist',async()=>{
 const report={games:[{appid:1,nativeArtwork:{square:null}}]};
 const stats=await collectTop3(report,'fixture',async url=>String(url).includes('/grids/steam/')?Response.json({success:true,data:[grid(1,2),grid(2,1)]}):new Response(bytes));
 assert.equal(stats.two,1);assert.equal(stats.candidates,2);
});
