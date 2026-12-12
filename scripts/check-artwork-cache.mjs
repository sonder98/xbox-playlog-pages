import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import sharp from 'sharp';
const worker=await readFile('public/sw.js');
const art=await sharp({create:{width:480,height:480,channels:3,background:'#234567'}}).webp().toBuffer();
const requests=new Map();
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 res.setHeader('cache-control','no-store');
 if(url.pathname==='/app/sw.js'){res.setHeader('content-type','application/javascript');return res.end(worker);}
 if(url.pathname==='/app/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><title>Artwork cache fixture</title>');}
 if(url.pathname.endsWith('.webp')){
  requests.set(url.pathname,(requests.get(url.pathname)||0)+1);
  res.setHeader('content-type','image/webp');return setTimeout(()=>res.end(art),40);
 }
 if(url.pathname.endsWith('.json')){requests.set(url.pathname,(requests.get(url.pathname)||0)+1);res.setHeader('content-type','application/json');return res.end('{}');}
 res.statusCode=404;res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 const base='http://127.0.0.1:'+server.address().port+'/app/';
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'allow'}),page=await context.newPage();
 await page.goto(base);
 const hash=i=>i.toString(16).padStart(32,'0');
 const url=(i,w)=>'media/'+hash(i)+'-'+w+'.webp';
 const legacy=url(9999,480);
 // A prior cached cover survives worker activation and needs no network.
 await page.evaluate(async({legacy,bytes})=>{
  const cache=await caches.open('playlog-pwa-v1-art');
  await cache.put(legacy,new Response(new Uint8Array(bytes),{headers:{'content-type':'image/webp'}}));
  await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;
 },{legacy,bytes:[...art]});
 await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const load=urls=>page.evaluate(async urls=>{const start=performance.now();await Promise.all(urls.map(async url=>{const img=new Image();img.src=url;await img.decode();if(img.naturalWidth!==480)throw Error('Bad image');}));return performance.now()-start;},urls);
 const awaitStored=urls=>page.waitForFunction(async urls=>{for(const url of urls)if(!await caches.match(url))return false;return true;},urls,{timeout:30000});
 await load([legacy]);assert.equal(requests.get('/app/'+legacy)||0,0);
 const covers=Array.from({length:500},(_,i)=>url(i+1,480));
 const hd=[url(401,1600),url(402,1600)];
 const auxiliary=['nintendo-media/'+hash(501)+'.webp','playstation-media/'+hash(502)+'.webp'];
 const critical=[...covers.slice(0,4),...hd,...auxiliary];
 const cold=await load(critical);
 await awaitStored(critical);
 for(let i=0;i<covers.length;i+=16)await load(covers.slice(i,i+16));
 await awaitStored(covers);
 const awards=Array.from({length:550},(_,i)=>url(i+1000,168));
 for(let i=0;i<awards.length;i+=16)await load(awards.slice(i,i+16));
 // Writes within each parallel batch can finish in a different order.
 await awaitStored(awards.slice(-6));
 await page.waitForFunction(async()=> (await (await caches.open('playlog-pwa-art-v2-award')).keys()).length===512);
 const before=critical.reduce((s,u)=>s+(requests.get('/app/'+u)||0),0);
 await page.reload();const warm=await load(critical);
 const after=critical.reduce((s,u)=>s+(requests.get('/app/'+u)||0),0);
 assert.equal(after,before,'Warm reload must not request covered images from server');
 await context.setOffline(true);
 await load([...covers,...hd,...auxiliary,legacy]);
 await context.setOffline(false);
 await page.evaluate(async()=>{await fetch('vault.json');await fetch('vault.json');});
 assert.equal(requests.get('/app/vault.json'),2);
 assert.equal(await page.evaluate(async()=>!!await caches.match('vault.json')),false);
 console.log('ARTWORK_CACHE_BENCH '+JSON.stringify({coldMs:Math.round(cold),warmMs:Math.round(warm),criticalRequestsOnReload:after-before,offlineCovers:covers.length,awardPressure:awards.length,legacyRetained:true,archiveUncached:true}));
 await context.close();
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
