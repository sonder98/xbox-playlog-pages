import assert from 'node:assert/strict';
import {encryptVault} from '../src/crypto.ts';
export async function runSteamStartupChecks({browser,envelope,password}){
 const now=new Date().toISOString();
 const item={id:'a',name:'Fixture award',description:'',icon:null,lockedIcon:null,unlocked:true,unlockedAt:now,rarity:4};
 const progress={total:1,unlocked:1,items:[item],groups:[],groupStatus:'unavailable'};
 const row={appid:42,name:'Steam startup fixture',minutes:90,lastPlayed:now,score:89,header:null,capsule:null,libraryPortrait:'https://cdn.cloudflare.steamstatic.com/steam/apps/42/library_600x900.jpg',accounts:[1],completionAccount:1,achievements:progress,accountRecords:[{account:1,minutes:90,lastPlayed:now,achievements:progress}]};
 const steam=await encryptVault({schemaVersion:1,platform:'Steam',complete:true,checkedAt:now,accounts:[{account:1,status:'ok'}],games:[row]},password,2);
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const page=await context.newPage();let reads=0,available=false;
  try{
   await page.route('**/vault.json*',r=>r.fulfill({json:envelope}));
   await page.route('**/nintendo-vault.json*',r=>r.fulfill({status:404,body:''}));
   await page.route('**/playstation-vault.json*',r=>r.fulfill({status:404,body:''}));
   await page.route('https://cdn.cloudflare.steamstatic.com/**',r=>r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900"><rect width="600" height="900" fill="#23465d"/><circle cx="300" cy="300" r="180" fill="#78b9e8"/></svg>'}));
   await page.route('**/steam-vault.json*',r=>{reads++;return available?r.fulfill({json:steam}):r.fulfill({status:503,body:''});});
   await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true}}));
   await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#overview');
   await page.getByLabel('应用访问密码').fill(password);
   await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
   await page.waitForFunction(()=>document.querySelector('.platform-overview-row[data-platform=xbox]'));
   await page.waitForFunction(()=>document.querySelector('.platform-overview'));
   await page.evaluate(()=>location.hash='#library');
   await page.getByText('Steam 档案暂未读取成功，其他平台不受影响。').waitFor();
   assert.ok(reads>0,'Steam starts from overview, even without visiting the library');
   available=true;
   await page.getByRole('button',{name:'重试',exact:true}).click();
   await page.locator('.game-card[data-game-id="steam:42"]').waitFor();
   await page.locator('.library-platform-pills').getByRole('button',{name:'Steam',exact:true}).click();
   assert.equal(await page.locator('.game-card').count(),1);
   assert.equal(await page.locator('.steam-account-filter-row').count(),0);
   await page.locator('.game-card[data-game-id="steam:42"]').click();
   const art=page.locator('.steam-detail .achievement-image').first();await art.waitFor();
   const box=await art.boundingBox();assert.ok(Math.abs(box.width-(width<=700?72:84))<1&&Math.abs(box.width-box.height)<1);
   await page.getByRole('button',{name:'打开 Steam startup fixture 的Perfect Game纪念卡'}).click();
   const poster=page.locator('.mythic-poster[data-platform="steam"]');await poster.waitFor();
   assert.equal(await poster.locator('.mythic-poster-caption span').first().innerText(),'PERFECT GAME');
   assert.equal(await poster.locator('.mythic-poster-backdrop').getAttribute('data-art-source'),'steam-library-portrait');
   assert.ok((await poster.locator('.mythic-poster-backdrop').getAttribute('style')).includes('library_600x900.jpg'));
   assert.equal(await poster.locator('.mythic-poster-player strong').innerText(),'Test Player');
   assert.ok((await poster.locator('.mythic-poster-avatar').getAttribute('src')).endsWith('avatar-cached.svg'));
   await page.getByRole('button',{name:'关闭Mythic纪念卡'}).click();
   await page.evaluate(()=>location.hash='#library');
   await page.locator('.library-mythic-wall-entry').waitFor();
   await page.locator('.library-mythic-wall-entry').click();
   const galleryCard=page.locator('.mythic-showcase-item[data-platform="steam"]');await galleryCard.waitFor();
   assert.match(await page.locator('.mythic-showcase-hero h1').innerText(),/Perfect Game/);
   assert.equal(await galleryCard.locator('.mythic-showcase-card-caption span').first().innerText(),'PERFECT GAME');
   assert.equal(await galleryCard.locator('.mythic-showcase-player span').innerText(),'Test Player');
   assert.ok((await galleryCard.locator('.mythic-showcase-player img').getAttribute('src')).endsWith('avatar-cached.svg'));
   await page.evaluate(()=>location.hash='#overview');
   await page.locator('.platform-overview-row[data-platform=steam] [data-metric=games]').waitFor();
   assert.equal(await page.locator('.platform-overview-row[data-platform=steam] [data-metric=games]').innerText(),'1');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   console.log('STEAM_STARTUP_UI_OK width='+width);
  }finally{await context.close();}
 }
}
