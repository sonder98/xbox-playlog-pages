import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';
import {renderSteamMedal} from '../scripts/generate-steam-medal.mjs';

test('Steam medal retains the reference ring and ribbon art with a hollow 448px alpha mask',async()=>{
 const data=await renderSteamMedal(fileURLToPath(new URL('../public/steam-perfect-game-medal.webp',import.meta.url)));
 const {data:pixels,info}=await sharp(data).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(info.width,448);assert.equal(info.height,448);
 const alpha=(x,y)=>pixels[(y*info.width+x)*4+3];
 for(const [x,y] of [[0,0],[224,372],[85,225],[365,225],[224,330]])assert.equal(alpha(x,y),0);
 for(const [x,y] of [[224,198],[168,324],[280,324],[224,102]])assert.ok(alpha(x,y)>240,`Source detail alpha at ${x},${y}: ${alpha(x,y)}`);
 assert.ok(Math.max(...Array.from({length:20},(_,i)=>alpha(224,18+i)))>180,'Original gold rim retains its partially antialiased pixels');
});
