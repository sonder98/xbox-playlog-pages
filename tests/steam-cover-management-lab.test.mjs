import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {cropOfficialPortrait,collectTop5} from '../tools/steam-cover-management-lab.mjs';
const grid=(id,upvotes)=>({id,url:'https://cdn2.steamgriddb.com/grid/'+id+'.png',width:512,height:512,style:'alternate',upvotes,downvotes:0});
const square=await sharp({create:{width:512,height:512,channels:3,background:'#286080'}}).png().toBuffer();
async function portrait(){
 const width=600,height=900,raw=Buffer.alloc(width*height*3);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*3;raw[i]=y<150?255:y>=750?255:0;raw[i+1]=y>=150&&y<750?200:0;raw[i+2]=0;
 }
 return sharp(raw,{raw:{width,height,channels:3}}).png().toBuffer();
}
test('official portrait is center-cropped to a native square without stretching',async()=>{
 const p=await portrait(),image={...{width:600,height:900},data:p.toString('base64'),source:'official'};
 const crop=await cropOfficialPortrait(image);
 assert.equal(crop.width,512);assert.equal(crop.height,512);assert.equal(crop.cropTop,150);
 const {data,info}=await sharp(Buffer.from(crop.data,'base64')).raw().toBuffer({resolveWithObject:true});
 assert.equal(info.width,512);assert.equal(info.height,512);
 assert.ok(data[1]>150);assert.ok(data[(511*512+256)*3+1]>150);
});
test('collects five ranked square candidates and keeps official square/hero records',async()=>{
 const hero={data:'hero'},official={type:'image/png',data:square.toString('base64'),width:512,height:512,source:'official',tier:'official'};
 const report={games:[{appid:1,name:'A',minutes:99,nativeArtwork:{square:official,officialSquare:official,hero,sgdb:{candidates:[]}}}]};
 const fetcher=async url=>{
  const u=String(url);
  if(u.includes('api.steampowered.com'))return Response.json({response:{store_items:[]}});
  if(u.includes('/grids/steam/'))return Response.json({success:true,data:Array.from({length:8},(_,i)=>grid(i+1,i))});
  if(u.includes('/grid/'))return new Response(square,{headers:{'content-type':'image/png'}});
  return new Response('',{status:404});
 };
 const stats=await collectTop5(report,'fixture',fetcher);
 assert.equal(stats.five,1);assert.equal(stats.candidates,5);
 assert.deepEqual(report.games[0].nativeArtwork.sgdb.candidates.map(x=>x.gridId),[8,7,6,5,4]);
 assert.equal(report.games[0].nativeArtwork.square,official);
 assert.equal(report.games[0].nativeArtwork.officialSquare,official);
 assert.equal(report.games[0].nativeArtwork.hero,hero);
 assert.equal(report.games[0].minutes,99);
});
test('when SGDB is empty, official square wins before official portrait crop',async()=>{
 const official={type:'image/png',data:square.toString('base64'),width:512,height:512,source:'official'};
 const report={games:[{appid:2,name:'B',nativeArtwork:{square:official,officialSquare:official}}]};
 const fetcher=async url=>{
  const u=String(url);
  if(u.includes('api.steampowered.com'))return Response.json({response:{store_items:[]}});
  if(u.includes('/grids/steam/413150'))return Response.json({success:true,data:[]});
  if(u.includes('/grids/steam/'))return new Response('',{status:404});
  throw Error('Portrait must not be fetched when official square exists');
 };
 const stats=await collectTop5(report,'fixture',fetcher);
 assert.equal(stats.officialSquareFallback,1);assert.equal(stats.portraitCropFallback,0);
 assert.equal(report.games[0].nativeArtwork.square,official);
});
test('when SGDB and official square are missing, official vertical crop is the final fallback',async()=>{
 const p=await portrait();
 const report={games:[{appid:3,name:'C',nativeArtwork:{square:null}}]};
 const fetcher=async url=>{
  const u=String(url);
  if(u.includes('api.steampowered.com'))return Response.json({response:{store_items:[]}});
  if(u.includes('/grids/steam/413150'))return Response.json({success:true,data:[]});
  if(u.includes('/grids/steam/'))return new Response('',{status:404});
  if(u.includes('library_600x900.jpg'))return new Response(p,{headers:{'content-type':'image/png'}});
  return new Response('',{status:404});
 };
 const stats=await collectTop5(report,'fixture',fetcher);
 assert.equal(stats.portraitCropFallback,1);
 assert.equal(report.games[0].nativeArtwork.portraitCrop.width,512);
 assert.equal(report.games[0].nativeArtwork.portraitCrop.height,512);
 assert.equal(report.games[0].nativeArtwork.portraitCrop.tier,'official-portrait-crop');
});

test('continues beyond the first 30 ranked rows when earlier cover downloads fail',async()=>{
 const rows=Array.from({length:31},(_,i)=>grid(i+1,31-i));
 const report={games:[{appid:4,name:'D',nativeArtwork:{square:null}}]};
 const fetcher=async url=>{
  const u=String(url);
  if(u.includes('api.steampowered.com'))return Response.json({response:{store_items:[]}});
  if(u.includes('/grids/steam/413150'))return Response.json({success:true,data:[]});
  if(u.includes('/grids/steam/4?'))return Response.json({success:true,data:rows});
  if(u.endsWith('/grid/31.png'))return new Response(square,{headers:{'content-type':'image/png'}});
  if(u.includes('/grid/'))return new Response('',{status:404});
  return new Response('',{status:404});
 };
 const stats=await collectTop5(report,'fixture',fetcher);
 assert.equal(stats.one,1);
 assert.equal(report.games[0].nativeArtwork.sgdb.candidates[0].gridId,31);
});
