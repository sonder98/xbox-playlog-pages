import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';

test('Steam completion art includes the original medal and outward-spreading translucent laurels',async()=>{
 const path=fileURLToPath(new URL('../src/assets/steam-perfect-game-v2.webp',import.meta.url));
 const metadata=await sharp(path).metadata();
 assert.equal(metadata.format,'webp');assert.equal(metadata.hasAlpha,true);
 const {data:pixels,info}=await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(info.width,960);assert.equal(info.height,394);
 const alpha=(x,y)=>pixels[(y*info.width+x)*4+3];
 assert.equal(alpha(0,0),0);assert.equal(alpha(959,0),0);
 assert.equal(alpha(480,150),255,'The Steam emblem has an opaque central medal');
 const solid=(left,right,top,bottom)=>{
  let count=0;
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)if(alpha(x,y)>180)count++;
  return count;
 };
 const left=solid(0,300,0,394),right=solid(660,960,0,394);
 assert.ok(left>12000&&right>12000,'Both branches are part of the image');
 assert.ok(Math.abs(left-right)<Math.max(left,right)*.1,'The branches are visually balanced');
 assert.equal(solid(0,300,0,55),0);assert.equal(solid(660,960,0,55),0);
});
