import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,extname} from 'node:path';
import sharp from 'sharp';
import {inspectNative} from '../../../tools/steam-native-artwork.mjs';
import {encryptVault} from '../../../src/crypto.ts';
const root=resolve(process.env.STEAM_LAB_BUILD_DIR||'dist-steam-lab');
const password='fixture-only-password';
const items=Array.from({length:12},(_,i)=>({id:'a'+i,name:'测试成就 '+i,description:'描述 '+i,unlocked:i<8,rarity:i+0.5,unlockedAt:i<8?'2026-12-20T00:00:00Z':null,icon:null,lockedIcon:null}));
const groups=[{id:'0',kind:'base',name:'本体',total:8,earned:8,achievementIds:items.slice(0,8).map(a=>a.id)},{id:'1',kind:'dlc',name:'DLC',total:4,earned:0,achievementIds:items.slice(8).map(a=>a.id)}];
const progress={total:12,unlocked:8,items,groups,groupStatus:'explicit-membership'};
const game={appid:1,name:'Fixture · Shared Game',minutes:180,lastPlayed:'2026-12-21T00:00:00Z',score:89,header:null,capsule:null,libraryPortrait:null,accounts:[1,2],completionAccount:1,achievements:progress,accountRecords:[{account:1,minutes:120,lastPlayed:'2026-12-21T00:00:00Z',achievements:progress},{account:2,minutes:60,lastPlayed:'2026-12-20T00:00:00Z',achievements:null}]};
const unknown={...game,appid:2,name:'Fixture · Unknown',minutes:0,score:null,accounts:[1],achievements:null,accountRecords:[{account:1,minutes:0,lastPlayed:null,achievements:null}]};
const full={...game,appid:3,name:'Fixture · All Complete',score:95,achievements:{...progress,unlocked:12,items:items.map(a=>({...a,unlocked:true}))},accounts:[1],accountRecords:[]};
const make=async(width,height)=>sharp({create:{width,height,channels:3,background:'#285a79'}}).jpeg().toBuffer();
const square=await inspectNative(await make(184,184),'square'),hero=await inspectNative(await make(616,353),'hero');
assert.equal(await inspectNative(await make(600,900),'square'),null);
assert.equal(await inspectNative(await make(600,900),'hero'),null);
assert.equal(await inspectNative(await make(32,32),'square'),null);
game.nativeArtwork={square,hero};full.nativeArtwork={square,hero};
const archive={schemaVersion:1,platform:'Steam',complete:true,checkedAt:'2026-12-22T00:00:00Z',accounts:[{account:1,status:'ok'},{account:2,status:'ok'}],games:[game,unknown,full],artwork:{cache:{}}};
const envelope=JSON.stringify(await encryptVault(archive,password,2));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/steam-archive.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(envelope);}
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(root+'/')){res.writeHead(404);return res.end();}
  const body=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(body);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:844}});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push({url:r.url(),method:r.method(),body:r.postData()}));
  await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  await page.goto(url);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  await page.locator('.library-games-panel .game-card').first().waitFor();
  assert.equal(await page.locator('.game-card').count(),3);
  assert.equal(await page.locator('.game-card[data-platform=steam]').count(),3);
  assert.equal(await page.locator('.game-card[data-mythic=true]').count(),0);
  assert.equal(await page.locator('.game-card .game-art').count(),3);
  assert.equal(await page.locator('.game-card .game-progress').count(),3);
  const covers=await page.locator('.game-card .game-cover').evaluateAll(nodes=>nodes.map(n=>({w:n.clientWidth,h:n.clientHeight})));
  assert.ok(covers.every(x=>Math.abs(x.w-x.h)<=1&&Math.abs(x.w-covers[0].w)<=1));
  await page.locator('[data-game-id="steam:1"] .cover-artwork').evaluate(img=>img.decode());
  assert.deepEqual(await page.locator('[data-game-id="steam:1"] .cover-artwork').evaluate(img=>[img.naturalWidth,img.naturalHeight]),[184,184]);
  await page.getByRole('button',{name:'游戏排序',exact:true}).click();
  await page.getByRole('menuitemradio',{name:'Metacritic 评分'}).click();
  assert.equal(await page.locator('.game-card .dust-score').count(),2);
  assert.equal(await page.locator('.game-card').first().getAttribute('data-game-id'),'steam:3');
  await page.getByRole('button',{name:'搜索游戏',exact:true}).click();
  await page.getByRole('searchbox',{name:'搜索游戏名称'}).fill('Shared');
  assert.equal(await page.locator('.game-card').count(),1);
  await page.getByRole('searchbox',{name:'搜索游戏名称'}).press('Enter');
  await page.locator('.game-card').click();
  await page.locator('.game-detail .detail-summary').waitFor();
  assert.equal(await page.locator('.detail-platform-mark[data-platform=steam]').count(),1);
  assert.equal(await page.locator('.detail-gamerscore').count(),0);
  assert.equal(await page.locator('.detail-summary .lab-score').count(),1);
  await page.locator('.detail-cover .cover-artwork').evaluate(img=>img.decode());
  assert.deepEqual(await page.locator('.detail-cover .cover-artwork').evaluate(img=>[img.naturalWidth,img.naturalHeight,getComputedStyle(img).objectFit]),[616,353,'contain']);
  assert.equal(await page.locator('.detail-cover .detail-backdrop').count(),0);
  const heroBox=await page.locator('.detail-cover').boundingBox();
  assert.ok(Math.abs(heroBox.width/heroBox.height-16/9)<0.025);
  await page.getByRole('tab',{name:'DLC成就'}).click();
  assert.equal(await page.locator('.achievement-list .achievement').count(),4);
  await page.getByRole('button',{name:'成就墙',exact:true}).click();
  assert.equal(await page.locator('.achievement-wall-tile').count(),4);
  await page.locator('.achievement-wall-tile').first().click();
  await page.locator('.achievement-wall-inspect').waitFor();
  await page.getByRole('button',{name:'关闭成就详情'}).click();
  await page.getByRole('button',{name:/副账号 ·/}).click();
  await page.getByText('成就数据暂未确认',{exact:true}).waitFor();
  await page.getByRole('button',{name:'返回游戏库'}).click();
  await page.locator('.game-detail').waitFor({state:'detached'});
  await page.getByRole('button',{name:'切换至浅色模式'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.ok(requests.filter(r=>r.url.endsWith('/steam-archive.json')).every(r=>r.method==='GET'&&!r.body));
  assert.ok(requests.every(r=>!r.body&&!r.url.includes(password)));
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('STEAM_SHARED_UI_OK 1280/390; production cards, detail, score, menu, Bento wall, account filter, light/dark, local unlock');
}finally{await browser.close();await new Promise(r=>server.close(r));}
