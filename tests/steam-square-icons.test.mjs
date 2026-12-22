import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {extractIcon,chooseSquare,enrichSquares} from '../tools/steam-square-icons.mjs';
const hash='a'.repeat(40),client='b'.repeat(40);
const png=async size=>sharp({create:{width:size,height:size,channels:4,background:{r:40,g:90,b:120,alpha:.7}}}).png().toBuffer();
function ico(frames){
 const head=Buffer.alloc(6+16*frames.length);head.writeUInt16LE(1,2);head.writeUInt16LE(frames.length,4);
 let offset=head.length;
 for(const [i,{size,data}] of frames.entries()){
  const at=6+16*i;head[at]=head[at+1]=size===256?0:size;head.writeUInt16LE(1,at+4);head.writeUInt16LE(32,at+6);head.writeUInt32LE(data.length,at+8);head.writeUInt32LE(offset,at+12);offset+=data.length;
 }
 return Buffer.concat([head,...frames.map(x=>x.data)]);
}
const response=(data,type)=>new Response(data,{headers:{'content-type':type}});
test('extracts exact native largest ICO frame and preserves decoded pixels',async()=>{
 const large=await png(256),small=await png(32);
 const a=await extractIcon(ico([{size:32,data:small},{size:256,data:large}]));
 assert.equal(a.width,256);assert.equal(a.height,256);assert.equal(a.type,'image/png');
 assert.deepEqual(await sharp(Buffer.from(a.data,'base64')).raw().toBuffer(),await sharp(large).raw().toBuffer());
 assert.equal(await extractIcon(ico([{size:32,data:small}])),null);
});
test('P0 takes precedence and P1 uses a genuine full-size app icon if no ICO',async()=>{
 const game={appid:1,accountRecords:[{iconHash:hash}]};
 const data=ico([{size:256,data:await png(256)}]),fallback=await sharp({create:{width:184,height:184,channels:3,background:'red'}}).jpeg().toBuffer();
 const calls=[];
 const fetcher=async url=>{calls.push(String(url));return String(url).endsWith('.ico')?response(data,'application/octet-stream'):response(fallback,'image/jpeg');};
 const p0=await chooseSquare(game,{clienticon:client,icon:hash},null,fetcher);
 assert.equal(p0.tier,'P0');assert.equal(calls.length,1);
 const p1=await chooseSquare(game,{clienticon:client,icon:hash},null,async url=>String(url).endsWith('.ico')?new Response('',{status:404}):response(fallback,'image/jpeg'));
 assert.equal(p1.tier,'P1');assert.equal(p1.width,184);
 assert.deepEqual(Buffer.from(p1.data,'base64'),fallback);
});
test('leaves missing assets unresolved rather than stretching 32-pixel icons',async()=>{
 const low=await png(32),game={appid:1,accountRecords:[{iconHash:hash}]};
 assert.equal(await chooseSquare(game,{icon:hash},null,async()=>response(low,'image/png')),null);
});
test('enrichment never changes hero or play records',async()=>{
 const hero={width:616,height:353,data:'unchanged'},game={appid:1,minutes:123,accountRecords:[],nativeArtwork:{hero,square:null}};
 const data=ico([{size:256,data:await png(256)}]);
 const counts=await enrichSquares({games:[game]},async url=>String(url).includes('steamcmd.net')?Response.json({data:{1:{common:{clienticon:client}}}}):String(url).includes('GetItems')?Response.json({response:{store_items:[]}}):response(data,'image/x-icon'));
 assert.deepEqual(counts,{total:1,P0:1,P1:0,missing:0});
 assert.equal(game.nativeArtwork.hero,hero);assert.equal(game.minutes,123);
});
