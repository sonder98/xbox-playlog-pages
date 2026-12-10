import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {choosePsnArtwork,cachePlayStationArtwork} from '../tools/psn-artwork.mjs';

test('PSN cover selection prefers concept MASTER art and a separate wide hero',()=>{
 const selected=choosePsnArtwork({localizedImageUrl:'https://image.api.playstation.com/icon.jpg',conceptImages:[
  {type:'GAMEHUB_COVER_ART',url:'https://image.api.playstation.com/wide.jpg'},
  {type:'MASTER',url:'https://image.api.playstation.com/master.jpg'}
 ]});
 assert.equal(selected.square,'https://image.api.playstation.com/master.jpg');
 assert.equal(selected.wide,'https://image.api.playstation.com/wide.jpg');
});
test('PSN artwork is downloaded once into stable local WebP variants and stores local paths',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'psn-art-'));
 try{
  const png=await sharp({create:{width:900,height:900,channels:3,background:'#2255aa'}}).png().toBuffer();
  let calls=0;
  const fetchImpl=async()=>{calls++;return new Response(png,{status:200,headers:{'content-type':'image/png'}});};
  const library={games:[{titleId:'PPSA00001_00',localizedImageUrl:'https://image.api.playstation.com/cover.png',conceptImages:[]}]};
  const stats=await cachePlayStationArtwork(library,{root,fetchImpl,now:new Date('2026-12-10T00:00:00Z')});
  assert.equal(stats.downloaded,1);assert.equal(calls,1);
  assert.match(library.games[0].artwork.square,/^psn-media\/[a-f0-9]{28}-480\.webp$/);
  assert.ok((await stat(path.join(root,library.games[0].artwork.square))).size>0);
  const second=await cachePlayStationArtwork(library,{root,fetchImpl,now:new Date('2026-12-11T00:00:00Z')});
  assert.equal(second.cached,1);assert.equal(calls,1);
 }finally{await rm(root,{recursive:true,force:true});}
});
