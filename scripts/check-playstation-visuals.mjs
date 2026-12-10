import assert from 'node:assert/strict';
import {encryptVault} from '../src/crypto.ts';
export async function runPlayStationVisualChecks({browser,envelope,password}){
 const stamp='2026-12-10T09:00:00Z',baseTrophies=[{id:'1',groupId:'default',name:'First trophy',type:'bronze',earned:true,earnedAt:'2026-12-01T00:00:00Z',rarity:12},{id:'2',groupId:'default',name:'Platinum',type:'platinum',earned:true,earnedAt:stamp,rarity:5}];
 const games=['base','full','unfinished'].map((id,i)=>({gameId:'playstation:concept:'+id,title:'PS Fixture '+id,totalPlaytimeSeconds:3600,platforms:['PS5'],lastPlayedAt:stamp,trophyTitleIds:['NPWR'+i],artwork:{}}));
 const trophyTitles=games.map((g,i)=>({communicationId:'NPWR'+i,gameIds:[g.gameId],detailStatus:'complete',total:3,earned:i===0?2:i===1?3:1,groups:[{id:'default',name:'Base'},{id:'001',name:'DLC'}],trophies:[baseTrophies[0],{...baseTrophies[1],earned:i!==2,earnedAt:i!==2?stamp:null},{id:'3',groupId:'001',name:'DLC',type:'gold',earned:i===1,earnedAt:i===1?stamp:null,rarity:6}]}));
 const ps=await encryptVault({schemaVersion:1,platform:'PlayStation',fetchedAt:stamp,games,trophyTitles},password,2);
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'no-preference'});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt:'2026-10-30T00:00:00Z'}}));
   await page.route('**/vault.json*',r=>r.fulfill({json:envelope}));
   await page.route('**/nintendo-vault.json*',r=>r.fulfill({status:404,body:''}));
   await page.route('**/playstation-vault.json*',r=>r.fulfill({json:ps}));
   await page.route('https://covers.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#222"/></svg>'}));
   await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#library');
   await page.getByLabel('应用访问密码').fill(password);
   await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
   const cards=page.locator('.game-card[data-platform="playstation"]');
   await cards.first().waitFor();assert.equal(await cards.count(),3);
   await page.locator('.library-platform-pills button[data-platform="playstation"]').click();
   const card=cards.filter({hasText:'PS Fixture base'});
   const complete=cards.filter({hasText:'PS Fixture full'});
   const unfinished=cards.filter({hasText:'PS Fixture unfinished'});
   const readTitle=el=>{const s=getComputedStyle(el);return {background:s.backgroundImage,fill:s.webkitTextFillColor,color:s.color,animation:s.animationName,clip:s.webkitBackgroundClip,duration:s.animationDuration};};
   for(const theme of ['dark','light']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.getByRole('button',{name:theme==='light'?'切换至浅色模式':'切换至深色模式'}).click();
    for(const c of [card,complete,unfinished]){
     const title=c.locator('.game-title'),t=await title.evaluate(readTitle);
     if(c===unfinished){
      assert.equal(t.background,'none','Incomplete games keep ordinary text in '+theme);
      assert.equal(t.animation,'none');assert.equal(t.fill,t.color);
     }else{
      assert.match(t.background,/linear-gradient/,'Platinum reuses Xbox gold foil in '+theme);
      assert.equal(t.clip,'text','Gold is clipped to glyphs, never a rectangular background');
      assert.equal(t.fill,'rgba(0, 0, 0, 0)');
      if(c===card)assert.equal(t.animation,'none','Base-only Platinum uses the same static foil as Mythic');
      else assert.match(t.animation,/^mythic-title-continuous-/,'Full completion uses the existing Apex sweep');
     }
     assert.equal(await title.locator('.platform-badge,svg').count(),0);
     assert.equal(await c.locator('.progress>span').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(40, 93, 192)');
    }
    const panel=page.locator('.library-games-panel');
    const saved=await panel.getAttribute('data-title-foil');
    for(const foil of ['satin','ember']){
     await panel.evaluate((el,foil)=>el.setAttribute('data-title-foil',foil),foil);
     for(const c of [card,complete]){
      const t=await c.locator('.game-title').evaluate(readTitle);
      assert.equal(t.clip,'text');assert.equal(t.fill,'rgba(0, 0, 0, 0)');assert.match(t.background,/linear-gradient/);
      if(c===complete)assert.equal(t.duration,foil==='satin'?'2.6s':'4.5s');
     }
    }
    await panel.evaluate((el,value)=>el.setAttribute('data-title-foil',value),saved);
    await card.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('.game-card[data-game-id="playstation:concept:base"]')?.getAttribute('data-progress-visible')==='true');
    const flow=await card.locator('.progress>span').evaluate(el=>getComputedStyle(el,'::after').backgroundImage);
    assert.match(flow,/rgb\(40, 93, 192\)/,'Platinum animated fill must be blue');
    assert.doesNotMatch(flow,/rgb\(16, 124, 16\)/);
   }
   await page.emulateMedia({reducedMotion:'reduce'});
   assert.equal(await card.locator('.progress>span').evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
   await card.click();const dialog=page.getByRole('dialog',{name:'PS Fixture base · 游戏详情'});await dialog.waitFor();
   assert.equal(await dialog.locator('.progress>span').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(40, 93, 192)');
   const detailTitle=await dialog.locator('.detail-heading h2').evaluate(readTitle);
   assert.match(detailTitle.background,/linear-gradient/);assert.equal(detailTitle.clip,'text');assert.equal(detailTitle.fill,'rgba(0, 0, 0, 0)');
   await dialog.getByRole('button',{name:/打开 PS Fixture base 的Platinum纪念卡/}).click();
   const emblem=page.locator('.mythic-poster.is-active .ps-poster-emblem img');await emblem.waitFor();
   await emblem.evaluate(img=>img.decode());
   assert.equal(await emblem.evaluate(img=>img.naturalWidth),400);
   assert.equal(await emblem.evaluate(img=>img.naturalHeight),503);
   assert.equal(await emblem.evaluate(img=>getComputedStyle(img).borderRadius),'0px');
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
}
