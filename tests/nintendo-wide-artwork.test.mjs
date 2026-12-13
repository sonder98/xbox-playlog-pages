import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
const webp=async color=>sharp({create:{width:64,height:64,channels:3,background:color}}).webp().toBuffer();
const artPath=bytes=>'nintendo-media/'+createHash('sha256').update(bytes).digest('hex').slice(0,32)+'.webp';
import {parseStoreArtwork,storeImageUrl,createWideArtworkResolver} from '../tools/nintendo-wide-artwork.mjs';
import {cacheNintendoArtwork} from '../tools/nintendo-artwork.mjs';

const id='0100abcd12340000',url='https://img-eshop.cdn.nintendo.net/i/example.jpg';
const page=(productId=id)=>'<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{initialApolloState:{product:{__typename:'Product',applicationId:productId,productImage:{__ref:'img'},productGallery:[]},img:{url}}}}})+'</script>';
test('Nintendo artwork parser requires exact title IDs and official image URLs',()=>{
 assert.equal(parseStoreArtwork(page(),id).banner,url);
 assert.equal(parseStoreArtwork(page('0100abcd12340001'),id),null);
 assert.equal(storeImageUrl('https://example.com/cover.jpg'),null);
 assert.equal(storeImageUrl('store/software/test/abc'),'https://assets.nintendo.com/image/upload/f_jpg/q_auto/store/software/test/abc');
});
test('cache adds landscape without changing square images, retries misses daily, and retains previous art when refresh fails',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'nintendo-art-test-'));
 try{
  const squareBytes=await webp('#112233'),largeBytes=await webp('#223344'),wideBytes=await webp('#334455');
  const square=artPath(squareBytes),large=artPath(largeBytes);
  await mkdir(path.join(root,'nintendo-media'));
  await writeFile(path.join(root,square),squareBytes);await writeFile(path.join(root,large),largeBytes);
  const gameId='nintendo:title:'+id,game={gameId,titleIds:[id],imageUrl:null};
  const previous={games:[{...game,artwork:{source:url,square,large}}]},state={games:[{...game}]};
  let calls=0;
  const now=Date.parse('2026-12-08T00:00:00Z');
  const resolveWide=async()=>{calls++;return {buffer:wideBytes,source:url,kind:'store_banner'};};
  const result=await cacheNintendoArtwork(state,previous,root,{resolveWide,now});
  assert.equal(result.wide,1);assert.equal(result.wideDownloaded,1);assert.equal(calls,1);
  assert.equal(state.games[0].artwork.square,square);assert.equal(state.games[0].artwork.large,large);
  assert.deepEqual(await readFile(path.join(root,state.games[0].artwork.wide)),wideBytes);
  assert.deepEqual(JSON.parse(JSON.stringify(state)),state);
  const next={games:[{...game}]};
  await cacheNintendoArtwork(next,state,root,{resolveWide,now:now+3600000});
  assert.equal(calls,1);
  const forced={games:[{...game}]};
  await cacheNintendoArtwork(forced,next,root,{force:true,resolveWide:async()=>null,now:now+3600000});
  assert.equal(forced.games[0].artwork.wide,state.games[0].artwork.wide);
  const missing={games:[{...game}]};
  await cacheNintendoArtwork(missing,previous,root,{resolveWide:async()=>null,now});
  const retry={games:[{...game}]};
  await cacheNintendoArtwork(retry,missing,root,{resolveWide,now:now+3600000});
  assert.equal(calls,1);
  await cacheNintendoArtwork({games:[{...game}]},retry,root,{resolveWide,now:now+86400000});
  assert.equal(calls,2);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('resolver refuses redirects to unrelated hosts without sending requests',async()=>{
 const calls=[];
 const resolve=createWideArtworkResolver({fetcher:async url=>{calls.push(url);if(url.startsWith('https://ec.nintendo.com'))return new Response(null,{status:302,headers:{location:'https://example.com/unrelated'}});return new Response('{}');}});
 assert.equal(await resolve({titleIds:[id]}),null);
 assert.ok(!calls.some(u=>u.includes('example.com')));
});

test('new Nintendo square art precedes old missing landscape work; partial existing square is retained when repair fails',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'nintendo-priority-'));
 const sharp=(await import('sharp')).default;
 const png=await sharp({create:{width:64,height:64,channels:3,background:'#445566'}}).png().toBuffer();
 const squareBytes=await webp('#112233'),square=artPath(squareBytes);
 const old={gameId:'old',imageUrl:url,artwork:{source:url,square}};
 const fresh={gameId:'new',imageUrl:url+'?new=1'};
 const calls=[];
 try{
  await mkdir(path.join(root,'nintendo-media'));await writeFile(path.join(root,square),squareBytes);
  const state={games:[{gameId:'old',imageUrl:url},{...fresh}]};
  await cacheNintendoArtwork(state,{games:[old]},root,{fetcher:async u=>{calls.push(u);if(u===url)throw Error('offline');return new Response(png);},resolveWide:async g=>{calls.push('wide:'+g.gameId);return null;}});
  assert.equal(calls[0],fresh.imageUrl);assert.ok(calls.indexOf('wide:new')>calls.indexOf(fresh.imageUrl));
  assert.equal(state.games[0].artwork.square,square);assert.ok(state.games[1].artwork.square);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('Nintendo repairs corrupted content-addressed wide art without waiting for daily retry',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'nintendo-corrupt-'));
 try{
  const bytes=await webp('#123456'),wide=artPath(bytes),now=Date.now();
  await mkdir(path.join(root,'nintendo-media'));await writeFile(path.join(root,wide),Buffer.from('truncated'));
  const game={gameId:'test',imageUrl:null},next={games:[{...game}]};
  const result=await cacheNintendoArtwork(next,{games:[{...game,artwork:{wide,wideCheckedAt:new Date(now-1000).toISOString()}}]},root,{now,resolveWide:async()=>({buffer:bytes,source:url,kind:'store_banner'})});
  assert.equal(result.invalidFiles,1);assert.equal(result.wide,1);assert.deepEqual(await readFile(path.join(root,wide)),bytes);
 }finally{await rm(root,{recursive:true,force:true});}
});


test('missing US Nintendo artwork can fall back to an exact-ID regional store banner',async()=>{
 const png=await sharp({create:{width:1280,height:720,channels:3,background:'#446688'}}).png().toBuffer();
 const calls=[];
 const resolve=createWideArtworkResolver({fetcher:async u=>{calls.push(u);
  if(u.endsWith('/AU'))return new Response(null,{status:302,headers:{location:'https://www.nintendo.com/au/store/fixture/'}});
  if(u==='https://www.nintendo.com/au/store/fixture/')return new Response(page());
  if(u===url)return new Response(png);
  return new Response('{}');
 }});
 const art=await resolve({titleIds:[id]});assert.equal(art?.kind,'store_banner');assert.equal(art?.source,url);
 assert.ok(calls.some(u=>u.endsWith('/AU')));
});
