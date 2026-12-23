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
   const posterEmblem=poster.locator('.mythic-poster-emblem');
   const posterArt=posterEmblem.locator('.steam-perfect-game-icon');
   const posterAsset=await posterArt.evaluate(async img=>{
    await img.decode();
    const canvas=document.createElement('canvas');canvas.width=canvas.height=112;
    const context=canvas.getContext('2d');if(!context)throw Error('Badge canvas unavailable');
    context.drawImage(img,0,0,112,112);
    return {src:new URL(img.currentSrc).pathname,width:img.naturalWidth,height:img.naturalHeight,
     cornerAlpha:context.getImageData(0,0,1,1).data[3],centerAlpha:context.getImageData(56,50,1,1).data[3],hollowAlpha:context.getImageData(56,93,1,1).data[3],rimAlpha:Math.max(...Array.from({length:5},(_,i)=>context.getImageData(56,4+i,1,1).data[3])),leftTailAlpha:context.getImageData(42,81,1,1).data[3],rightTailAlpha:context.getImageData(70,81,1,1).data[3]};
   });
   assert.ok(posterAsset.src.endsWith('/steam-perfect-game-medal-hollow.webp'),'Poster uses the supplied reference artwork');
   assert.equal(posterAsset.width,448);assert.equal(posterAsset.height,448);
   assert.equal(posterAsset.cornerAlpha,0,'Reference artwork keeps a transparent background');
   assert.ok(posterAsset.centerAlpha>240,'Reference artwork retains its opaque gold center');
   assert.equal(posterAsset.hollowAlpha,0,'The former blue disc is transparent');
   assert.ok(posterAsset.rimAlpha>180&&posterAsset.leftTailAlpha>240&&posterAsset.rightTailAlpha>240,`Source rim and tails: ${JSON.stringify(posterAsset)}`);
   const posterBadgeStyle=await posterEmblem.evaluate(el=>{const box=el.getBoundingClientRect(),img=el.querySelector('img'),art=img.getBoundingClientRect(),style=getComputedStyle(el);return {width:box.width,height:box.height,artRatio:art.width/box.width,border:style.borderTopWidth,background:style.backgroundImage,shadow:style.boxShadow,before:getComputedStyle(el,'::before').display};});
   assert.ok(Math.abs(posterBadgeStyle.width-posterBadgeStyle.height)<1,'Steam medal image remains circular');
   assert.equal(posterBadgeStyle.border,'0px','No duplicate CSS medal rim is added');
   assert.equal(posterBadgeStyle.background,'none','No synthetic blue mount is added behind the reference image');
   assert.equal(posterBadgeStyle.shadow,'none','Reference image keeps its original shading without extra CSS effects');
   assert.equal(posterBadgeStyle.before,'none','No extra decorative ring is layered over the source image');
   assert.ok(posterBadgeStyle.artRatio>.98,'The complete reference medal fills its frame without cropping');
   assert.equal(await poster.locator('.mythic-poster-backdrop').getAttribute('data-art-source'),'steam-library-portrait');
   assert.ok((await poster.locator('.mythic-poster-backdrop').getAttribute('style')).includes('library_600x900.jpg'));
   assert.equal(await poster.locator('.mythic-poster-player strong').innerText(),'Test Player');
   assert.ok((await poster.locator('.mythic-poster-avatar').getAttribute('src')).endsWith('avatar-cached.svg'));
   await page.getByRole('button',{name:'关闭Mythic纪念卡'}).click();
   await page.evaluate(()=>location.hash='#library');
   await page.locator('.library-mythic-wall-entry').waitFor();
   await page.locator('.library-mythic-wall-entry').click();
   const galleryCard=page.locator('.mythic-showcase-item[data-platform="steam"]');await galleryCard.waitFor();
   const galleryEmblem=galleryCard.locator('.mythic-showcase-emblem');
   const galleryArt=galleryEmblem.locator('.steam-perfect-game-icon');
   const galleryAsset=await galleryArt.evaluate(async img=>{
    await img.decode();
    const canvas=document.createElement('canvas');canvas.width=canvas.height=112;
    const context=canvas.getContext('2d');if(!context)throw Error('Badge canvas unavailable');
    context.drawImage(img,0,0,112,112);
    return {src:new URL(img.currentSrc).pathname,width:img.naturalWidth,height:img.naturalHeight,
     cornerAlpha:context.getImageData(0,0,1,1).data[3],centerAlpha:context.getImageData(56,50,1,1).data[3],hollowAlpha:context.getImageData(56,93,1,1).data[3],rimAlpha:Math.max(...Array.from({length:5},(_,i)=>context.getImageData(56,4+i,1,1).data[3])),leftTailAlpha:context.getImageData(42,81,1,1).data[3],rightTailAlpha:context.getImageData(70,81,1,1).data[3]};
   });
   assert.ok(galleryAsset.src.endsWith('/steam-perfect-game-medal-hollow.webp'),'Gallery uses the supplied reference artwork');
   assert.equal(galleryAsset.width,448);assert.equal(galleryAsset.height,448);
   assert.equal(galleryAsset.cornerAlpha,0);assert.ok(galleryAsset.centerAlpha>240);
   assert.equal(galleryAsset.hollowAlpha,0);
   assert.ok(galleryAsset.rimAlpha>180&&galleryAsset.leftTailAlpha>240&&galleryAsset.rightTailAlpha>240,`Source rim and tails: ${JSON.stringify(galleryAsset)}`);
   const galleryBadgeStyle=await galleryEmblem.evaluate(el=>{const box=el.getBoundingClientRect(),img=el.querySelector('img'),art=img.getBoundingClientRect(),style=getComputedStyle(el);return {width:box.width,height:box.height,artRatio:art.width/box.width,border:style.borderTopWidth,background:style.backgroundImage,shadow:style.boxShadow,before:getComputedStyle(el,'::before').display};});
   assert.ok(Math.abs(galleryBadgeStyle.width-galleryBadgeStyle.height)<1,'Steam gallery medal image remains circular');
   assert.equal(galleryBadgeStyle.border,'0px');
   assert.equal(galleryBadgeStyle.background,'none');
   assert.equal(galleryBadgeStyle.shadow,'none');
   assert.equal(galleryBadgeStyle.before,'none');
   assert.ok(galleryBadgeStyle.artRatio>.98,'Gallery displays the complete reference medal without cropping');
   assert.equal(await page.locator('.mythic-showcase-hero h1').innerText(),'纪念墙');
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
