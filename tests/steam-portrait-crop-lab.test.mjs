import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {cropPortrait,choosePortrait,enrichPortraits} from '../tools/steam-portrait-crop-lab.mjs';
async function portrait(w=600,h=900){
 const data=Buffer.alloc(w*h*3);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=(y*w+x)*3;
  data[p]=y<h/6?255:0;data[p+1]=y>=h/6&&y<h*5/6?200:0;data[p+2]=y>=h*5/6?255:0;
 }
 return sharp(data,{raw:{width:w,height:h,channels:3}}).png().toBuffer();
}
test('center crop retains full original width, removes equal top and bottom strips and never scales',async()=>{
 const a=await cropPortrait(await portrait());
 assert.equal(a.width,600);assert.equal(a.height,600);assert.equal(a.cropTop,150);
 assert.equal(a.originalWidth,600);assert.equal(a.originalHeight,900);
 const {data,info}=await sharp(Buffer.from(a.data,'base64')).raw().toBuffer({resolveWithObject:true});
 assert.equal(info.width,600);assert.equal(info.height,600);assert.ok(data[1]>180);
 assert.ok(data[(599*600+300)*3+1]>180);
});
test('rejects square, wide, tiny and invalid input; native 300px portrait remains 300px',async()=>{
 assert.equal(await cropPortrait(await portrait(600,600)),null);
 assert.equal(await cropPortrait(await portrait(600,300)),null);
 assert.equal(await cropPortrait(Buffer.from('invalid')),null);
 const a=await cropPortrait(await portrait(300,450));assert.equal(a.width,300);assert.equal(a.cropTop,75);
});
test('official high-resolution capsule preferred to smaller source',async()=>{
 const high=await portrait(),low=await portrait(300,450);
 const a=await choosePortrait({appid:1,libraryPortrait:'https://cdn.cloudflare.steamstatic.com/steam/apps/1/library_600x900.jpg'},null,null,async url=>new Response(String(url).includes('shared.fastly')?high:low,{headers:{'content-type':'image/png'}}));
 assert.equal(a.width,600);assert.ok(a.source.includes('library_600x900.jpg'));
});
test('preserves previous square, hero and account records',async()=>{
 const bytes=await portrait();
 const square={tier:'SGDB',data:'previous'},hero={data:'hero'},g={appid:1,minutes:8,nativeArtwork:{square,hero}};
 const a={games:[g]};
 const stats=await enrichPortraits(a,async url=>String(url).includes('GetItems')?Response.json({response:{store_items:[]}}):new Response(bytes,{headers:{'content-type':'image/png'}}));
 assert.equal(stats.matched,1);assert.equal(g.nativeArtwork.square,square);assert.equal(g.nativeArtwork.hero,hero);assert.equal(g.minutes,8);
});
