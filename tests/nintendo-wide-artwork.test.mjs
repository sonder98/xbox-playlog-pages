import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {safeNintendoImage,indexRegionalIcons,exactRegionalIcon,REGIONAL_CATALOGS} from '../tools/nintendo-regional-artwork.mjs';
import {cacheNintendoArtwork} from '../tools/nintendo-artwork.mjs';
const id='0100abcd12340000',url='https://img-eshop.cdn.nintendo.net/i/example.jpg',jp=url+'?jp',us=url+'?us',game={gameId:'nintendo:title:'+id,titleIds:[id],imageUrl:url};
const now=Date.parse('2026-12-13T00:00:00Z');
test('exact regional icon rejects ambiguous IDs and unofficial sources',()=>{
 const ids=new Set([id]),map=indexRegionalIcons([{id,iconUrl:jp},{id:'0100abcd12340001',iconUrl:us},{id,iconUrl:'https://example.com/cover.jpg'}],ids);
 assert.equal(exactRegionalIcon(map,[id]),jp);
 assert.equal(exactRegionalIcon(indexRegionalIcons([{id,iconUrl:jp},{id,iconUrl:us}],ids),[id]),null);
 assert.equal(safeNintendoImage('https://example.com/cover.jpg'),null);
});
test('cache uses square official images, deduplicates regions, skips repeated downloads and retains art after failures',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'nintendo-regional-'));
 try{
  const png=await sharp({create:{width:1024,height:1024,channels:3,background:'#446688'}}).png().toBuffer();
  const calls=[],indexes=[];
  const fetcher=async u=>{calls.push(u);return new Response(png);};
  const resolveRegion=async r=>{indexes.push(r);return new Map([[id,new Set(['JPN','CHT'].includes(r)?[jp]:r==='USA'?[us]:[])]]);};
  const state={games:[{...game}]};
  const result=await cacheNintendoArtwork(state,null,root,{fetcher,resolveRegion,now});
  const a=state.games[0].artwork;
  assert.equal(result.cached,1);assert.equal(result.regionalGames,1);assert.equal(result.regional.JPN,1);
  assert.equal(a.regional.JPN.square,a.regional.CHT.square);assert.equal(a.regional.JPN.large,a.regional.USA.large);
  assert.equal(calls.length,3);assert.equal(indexes.length,Object.keys(REGIONAL_CATALOGS).length);
  assert.equal((await sharp(await readFile(path.join(root,a.regional.JPN.square))).metadata()).width,512);
  assert.equal((await sharp(await readFile(path.join(root,a.regional.JPN.large))).metadata()).width,1000);
  const next={games:[{...game}]};await cacheNintendoArtwork(next,state,root,{fetcher,resolveRegion,now:now+3600000});
  assert.equal(calls.length,3);assert.equal(indexes.length,6);assert.equal(next.games[0].artwork.regional.JPN.large,a.regional.JPN.large);
  const failed={games:[{...game}]};await cacheNintendoArtwork(failed,next,root,{force:true,fetcher:async()=>{throw Error('offline')},resolveRegion,now:now+3600000});
  assert.equal(failed.games[0].artwork.regional.JPN.large,a.regional.JPN.large);assert.equal(failed.games[0].artwork.square,a.square);
  await writeFile(path.join(root,a.regional.JPN.large),'broken');
  const repaired={games:[{...game}]};await cacheNintendoArtwork(repaired,next,root,{fetcher,resolveRegion,now:now+3600000});
  assert.equal((await sharp(await readFile(path.join(root,repaired.games[0].artwork.regional.JPN.large))).metadata()).width,1000);
  assert.equal(repaired.games[0].artwork.wide,undefined);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('new default artwork is fetched before regional work and invalid regional aspect ratio is rejected',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'nintendo-priority-'));
 try{
  const png=await sharp({create:{width:1024,height:768,channels:3,background:'#123456'}}).png().toBuffer(),calls=[];
  const state={games:[{...game}]};
  const result=await cacheNintendoArtwork(state,null,root,{now,fetcher:async u=>{calls.push(u);return new Response(png)},resolveRegion:async r=>{calls.push(r);return new Map([[id,new Set([jp])]])}});
  assert.equal(calls[0],url);assert.equal(result.cached,1);assert.equal(result.regionalGames,0);assert.equal(state.games[0].artwork.wide,undefined);
 }finally{await rm(root,{recursive:true,force:true});}
});
