import assert from 'node:assert/strict';
import {decryptVault,encryptVault} from '../src/crypto.ts';
import {createHash} from 'node:crypto';
export async function runPlayStationVisualChecks({browser,envelope,password}){
 const stamp='2026-12-10T09:00:00Z',baseTrophies=[{id:'1',groupId:'default',name:'First trophy',type:'bronze',earned:true,earnedAt:'2026-12-01T00:00:00Z',rarity:12},{id:'2',groupId:'default',name:'Platinum',type:'platinum',earned:true,earnedAt:stamp,rarity:5}];
 const games=['base','full','unfinished'].map((id,i)=>({gameId:'playstation:concept:'+id,title:'PS Fixture '+id,totalPlaytimeSeconds:3600,platforms:['PS5'],lastPlayedAt:stamp,trophyTitleIds:['NPWR'+i],artwork:{}}));
 const trophyTitles=games.map((g,i)=>({communicationId:'NPWR'+i,gameIds:[g.gameId],detailStatus:'complete',total:3,earned:i===0?2:i===1?3:1,groups:[{id:'default',name:'Base'},{id:'001',name:'DLC'}],trophies:[baseTrophies[0],{...baseTrophies[1],earned:i!==2,earnedAt:i!==2?stamp:null},{id:'3',groupId:'001',name:'DLC',type:'gold',earned:i===1,earnedAt:i===1?stamp:null,rarity:6}]}));
 const xboxGames=(await decryptVault(envelope,password)).records[0].games;
 const nintendo=await encryptVault({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:stamp,games:[{gameId:'nintendo:title:overview',titleName:'Switch Fixture',totalPlayedMinutes:6000,firstPlayedAt:'2023-05-11T00:00:00Z',lastPlayedAt:stamp,imageUrl:'https://covers.example.test/square.svg',dailyActivity:[]}],dailyCoverageDates:[],syncHistory:[{at:stamp,games:1,minutes:6000,mechanism:'schedule'}],dailyLedger:[]},password,2);
 const ps=await encryptVault({schemaVersion:1,platform:'PlayStation',fetchedAt:stamp,games,trophyTitles,syncHistory:[{at:stamp,games:3,titleIds:4,mechanism:'schedule'},{at:'2026-12-09T09:00:00Z',games:2,mechanism:'manual'}]},password,2);
 for(const width of [1280,390]){
  const context=await browser.newContext({colorScheme:'dark',viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'no-preference'});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   const fixtureNow=Date.parse(stamp)+30*60000;
   await page.clock.setFixedTime(new Date(fixtureNow));
   await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt:'2026-10-30T00:00:00Z'}}));
   await page.route('**/vault.json*',r=>r.fulfill({json:envelope}));
    await page.route('**/steam-vault.json*',r=>r.fulfill({status:404,body:''}));
   let nintendoReads=0,psReads=0,markerReads=0,psStatusReads=0;
   const digest=raw=>createHash('sha256').update(raw).digest('hex');
   const nRaw=JSON.stringify(nintendo),pRaw=JSON.stringify(ps);
   await page.route('**/nintendo-status.json*',r=>{markerReads++;return r.fulfill({json:{version:1,platform:'nintendo',sha256:digest(nRaw)}});});
   await page.route('**/playstation-status.json*',r=>{markerReads++;return r.fulfill({json:{version:1,platform:'playstation',sha256:digest(pRaw)}});});
   await page.route('**/nintendo-vault.json*',r=>{nintendoReads++;return r.fulfill({json:nintendo});});
   await page.route('**/playstation-vault.json*',r=>{psReads++;return r.fulfill({json:ps});});
   const healthAt=new Date(fixtureNow-60000).toISOString(),psHealthAt=new Date(Date.parse(stamp)-60000).toISOString();
   await page.route('**/actions/runs?branch=main&per_page=50',r=>r.fulfill({json:{workflow_runs:[{id:101,path:'.github/workflows/sync.yml',head_branch:'main',created_at:healthAt,updated_at:healthAt,status:'completed',conclusion:'failure'},{id:102,path:'.github/workflows/nintendo-sync.yml',head_branch:'main',created_at:healthAt,updated_at:healthAt,status:'in_progress',conclusion:null},{id:103,path:'.github/workflows/playstation-sync.yml',head_branch:'main',created_at:psHealthAt,updated_at:psHealthAt,status:'completed',conclusion:'success'}]}}));
   await page.route('**/actions/runs/101/attempts/1/jobs?per_page=30',r=>r.fulfill({json:{jobs:[{steps:[{name:'Record confirmed platform authorization rejection',conclusion:'success'}]}]}}));
   await page.route('https://playlog-worker.example.test/**',r=>r.fulfill({json:{connected:true},headers:{'Access-Control-Allow-Origin':'*'}}));
   await page.route('**/api/psn/auth/status',r=>{psStatusReads++;return r.fulfill({json:{connected:true,games:4,lastVerifiedAt:'2026-12-01T00:00:00Z',refreshTokenExpiresAt:new Date(fixtureNow-60000).toISOString()},headers:{'Access-Control-Allow-Origin':'*'}});});
   await page.route('https://covers.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#222"/></svg>'}));
   await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#library');
   // Real encrypted legacy entries: migration must not require a full network read.
   await page.evaluate(({nRaw,pRaw})=>{localStorage.setItem('playlog-nintendo-encrypted-v1:4285437',nRaw);localStorage.setItem('playlog-playstation-encrypted-v1:4285437',pRaw);},{nRaw,pRaw});
   await page.getByLabel('应用访问密码').fill(password);
   await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
   const cards=page.locator('.game-card[data-platform="playstation"]');
   await cards.first().waitFor();assert.equal(await cards.count(),3);
   const marks=await page.locator('.library-platform-pills button').evaluateAll(els=>Object.fromEntries(els.map(e=>[e.dataset.platform,e.querySelector('svg').innerHTML])));
   await page.evaluate(()=>location.hash='#overview');
   const overview=page.locator('.platform-overview');
   const rowPS=overview.locator('.odyssey-marker[data-platform=playstation]');
   await rowPS.waitFor();
   await overview.locator('.odyssey-marker[data-platform=nintendo]').waitFor();
   await overview.scrollIntoViewIfNeeded();
   assert.equal(await overview.locator('.odyssey-corner').count(),0);
   assert.equal(await overview.locator('.odyssey-honor').count(),0);
   assert.equal(await overview.locator('[data-overview-total="games"]').innerText(),String(xboxGames.length+4));
   const total=((xboxGames.reduce((s,g)=>s+(g.minutes||0),0)+6180)/60).toLocaleString('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1});
   await page.waitForFunction(total=>document.querySelector('[data-overview-total="hours"]')?.textContent===total,total);
   const checkOverview=async(theme)=>{
    assert.deepEqual(await overview.locator('.odyssey-marker svg').evaluateAll(els=>Object.fromEntries(els.map(e=>[e.closest('[data-platform]').dataset.platform,e.innerHTML]))),marks);
    assert.deepEqual(await overview.locator('.odyssey-segment').evaluateAll(els=>els.map(e=>getComputedStyle(e).getPropertyValue('--odyssey-color').trim())),theme==='light'?['#16803c','#dc2626','#2563eb']:['#22c55e','#ef4444','#3b82f6']);
    await rowPS.click();assert.equal(await overview.locator('.odyssey-center [data-metric=games]').innerText(),'3');
    assert.match(await overview.locator('.odyssey-center strong').innerText(),/^3\.0\s*h$/);
    assert.equal(await overview.locator('.odyssey-center [data-metric=honors]').innerText(),'2');
    assert.match(await overview.locator('.odyssey-honor .ps-trophy').getAttribute('src'),/ps-trophy-platinum-hd\.png$/);
    await overview.locator('.odyssey-marker[data-platform=nintendo]').click();assert.equal(await overview.locator('.odyssey-honor').count(),0);
    assert.match(await overview.locator('.odyssey-center strong').innerText(),/^100\.0\s*h$/);
    await overview.locator('.odyssey-hit[aria-label="Xbox 星轨"]').press('Enter');
    assert.match(await overview.locator('.odyssey-honor .mythic-badge-art img').getAttribute('src'),/^data:image\/png;base64,/);
    await overview.locator('.odyssey-center').click();
    assert.ok(await overview.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.odyssey-dial').getBoundingClientRect().width<=el.clientWidth));
   };
   await checkOverview('dark');
   await page.locator('.theme-toggle').click();await checkOverview('light');
   await page.locator('.theme-toggle').click();
   if(width===390){await page.setViewportSize({width:320,height:844});await checkOverview('dark');await page.setViewportSize({width,height:844});}
   await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await overview.locator('.odyssey-ticks').evaluate(el=>getComputedStyle(el).animationName),'none');await page.emulateMedia({reducedMotion:'no-preference'});
   await page.evaluate(()=>location.hash='#manage');
   const manage=page.locator('.platform-sync-card[data-platform="playstation"]');
   const psRows=page.locator('.sync-history-row[data-platform="playstation"]');
   await psRows.first().waitFor();
   assert.equal(await psRows.count(),2);
   assert.deepEqual(await psRows.locator('.history-sync-mechanism').allInnerTexts(),width===390?['PlayStation · 自动同步','PlayStation · 手动同步']:['自动同步','手动同步']);
   assert.equal(await psRows.first().locator('.sync-history-icon').getAttribute('aria-label'),'PlayStation');
   assert.equal(await psRows.first().locator('.history-delta b').innerText(),'3 款');
   if(width===390){
    assert.match(await manage.locator('.platform-card-mobile .platform-card-meta').innerText(),/3 款\s*·\s*17:00 同步/);
   }else{
    assert.equal(await manage.locator('.platform-sync-meta>div').first().locator('span').innerText(),'最近同步');
    assert.equal(await manage.locator('.platform-sync-meta>div').last().locator('strong').innerText(),'3 款');
    assert.match(await manage.locator('.platform-sync-meta>div').first().locator('strong').innerText(),/12\/10.*17:00/);
   }
   assert.ok(await page.locator('.sync-history-row').evaluateAll(rows=>rows.every((r,i)=>!i||Date.parse(rows[i-1].querySelector('time').dateTime)>=Date.parse(r.querySelector('time').dateTime))));
   assert.equal(await page.locator('.sync-history-row[data-platform="nintendo"]').count(),1);
   const statusSelector=width===390?'.platform-card-mobile .platform-card-status':'.platform-card-desktop .platform-health-button';
   await page.locator('.platform-sync-card[data-platform="xbox"] '+(width===390?'.platform-card-status':' .platform-health-button')+'[data-health="expired"]').waitFor();
   await page.locator('.platform-sync-card[data-platform="nintendo"] '+(width===390?'.platform-card-status':' .platform-health-button')+'[data-health="syncing"]').waitFor();
   const psBadge=manage.locator(statusSelector+'[data-health="connected"]');await psBadge.waitFor();
   assert.equal(psStatusReads,0,'Opening management center must not query PSN authorization status');
   assert.equal(await manage.locator('.psn-auth-panel').count(),0,'A healthy published PSN archive must not show an auth panel');
   assert.equal(await manage.locator('.inline-error').count(),0,'A healthy published PSN archive must not show a red error');
   const cardSurface=width===390?manage.locator('.platform-card-mobile'):manage.locator('.platform-card-desktop');
   assert.equal(await cardSurface.getByRole('button',{name:'立即同步'}).count(),1,'PSN exposes the same immediate sync action as other platforms');
   const checkButton=width===390?cardSurface.getByRole('button',{name:'检查连接'}):cardSurface.getByRole('button',{name:'重新检查连接'});
   assert.equal(await checkButton.count(),1,'Authorization status remains available as an explicit action');
   if(process.env.VITE_NINTENDO_AUTH_WORKER_URL){
    await checkButton.click();
    await manage.locator(statusSelector+'[data-health="expired"]').waitFor();
    assert.equal(psStatusReads,1,'PSN status is fetched only after the user requests it');
    if(width===390){
     const authSheet=page.getByRole('dialog',{name:'PlayStation 重新连接'});await authSheet.waitFor();
     assert.equal(await authSheet.getByRole('button',{name:'手动粘贴'}).count(),1);
     await page.keyboard.press('Escape');
    }else{
     const expiredBadge=manage.locator('.platform-health-button[data-health="expired"]');
     await expiredBadge.click();assert.match(await manage.locator('.platform-health-detail').innerText(),/有效期/);
     assert.equal(await manage.getByRole('button',{name:'手动粘贴'}).count(),1);
     await expiredBadge.click();
    }
   }else{
    assert.equal(await manage.locator('.inline-error').count(),0,'Missing optional Worker config is not shown as an initial red error');
   }
   await page.waitForFunction(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('playlog-encrypted-history-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=reject;});try{const tx=db.transaction('snapshots','readonly'),s=tx.objectStore('snapshots');const get=k=>new Promise(resolve=>{const r=s.get(k);r.onsuccess=()=>resolve(r.result);});const [n,p]=await Promise.all([get('aux:nintendo:4285437'),get('aux:playstation:4285437')]);return typeof n==='string'&&typeof p==='string'&&JSON.parse(n).algorithm==='AES-GCM'&&JSON.parse(p).algorithm==='AES-GCM';}finally{db.close();}});
   assert.ok(markerReads>=2);assert.equal(nintendoReads+psReads,0,'Unchanged archives on cached startup require only markers');
   console.log('PLATFORM_CACHE_BENCH '+JSON.stringify({width,markerReads,fullReads:nintendoReads+psReads,avoidedBytes:Buffer.byteLength(nRaw)+Buffer.byteLength(pRaw),legacyMigrated:true}));
   const check=page.getByRole('button',{name:'检查云端更新'});
   await check.waitFor();const beforeN=nintendoReads,beforePS=psReads;
   await check.click();
   await page.waitForFunction(()=>!document.querySelector('#sync-history .text-button')?.disabled);
   assert.ok(nintendoReads>beforeN&&psReads>beforePS,'Cloud refresh requests both independent platform archives');
   await page.evaluate(()=>location.hash='#library');await cards.first().waitFor();
   const row=page.locator('.library-filter-row'),heading=page.locator('.library-page-heading'),entry=heading.getByRole('button',{name:'打开纪念墙',exact:true});
   await entry.waitFor();
   assert.equal(await entry.innerText(),'纪念卡');
   assert.deepEqual(await entry.locator('svg').evaluateAll(els=>els.map(el=>el.dataset.collectionMark)),['mythic','platinum','perfect-game']);
   assert.equal(await entry.locator('[data-collection-mark="platinum"] circle').count(),1);
   assert.equal(await entry.locator('[data-collection-mark="platinum"] path').count(),1);
   const checkEntry=async(theme)=>{
    await page.waitForFunction(theme=>{const el=document.querySelector('.library-page-heading .library-collection-entry');return document.documentElement.dataset.theme===theme&&el&&getComputedStyle(el.querySelector('svg')).stroke===(theme==='light'?'rgb(140, 109, 63)':'rgb(229, 207, 163)')&&getComputedStyle(el).backgroundColor===(theme==='light'?'rgb(251, 248, 241)':'rgba(217, 178, 108, 0.12)');},theme);
    const g=await heading.evaluate(el=>{const box=s=>el.querySelector(s).getBoundingClientRect();const b=el.querySelector('.library-mythic-wall-entry'),style=getComputedStyle(b),a=box('.page-heading-actions'),m=box('.library-mythic-wall-entry'),p=box('.page-account'),h=el.getBoundingClientRect(),t=box('.theme-toggle');return {ink:[...b.querySelectorAll('svg')].map(s=>getComputedStyle(s).stroke),background:style.backgroundColor,shadow:style.boxShadow,fit:a.right<=p.left+1&&p.right<=h.right+1,ordered:t.right<=m.left+1,aligned:Math.abs(m.top+m.height/2-t.top-t.height/2)<2};});
    assert.deepEqual(g.ink,Array(3).fill(theme==='light'?'rgb(140, 109, 63)':'rgb(229, 207, 163)'));
    assert.equal(g.background,theme==='light'?'rgb(251, 248, 241)':'rgba(217, 178, 108, 0.12)');
    assert.equal(g.shadow,'none');assert.ok(g.fit&&g.ordered&&g.aligned,JSON.stringify(g));
   };
   await checkEntry('dark');
   if(width===390){await page.setViewportSize({width:320,height:844});await checkEntry('dark');await page.setViewportSize({width,height:844});}
   await entry.click();await page.waitForFunction(()=>location.hash==='#library/mythic');
   await page.evaluate(()=>history.back());await page.waitForFunction(()=>location.hash==='#library');
   await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();assert.equal(await entry.count(),0);
   await row.getByRole('button',{name:'PlayStation',exact:true}).click();await entry.waitFor();
   const card=cards.filter({hasText:'PS Fixture base'});
   const complete=cards.filter({hasText:'PS Fixture full'});
   const unfinished=cards.filter({hasText:'PS Fixture unfinished'});
   const readTitle=el=>{const s=getComputedStyle(el);return {background:s.backgroundImage,fill:s.webkitTextFillColor,color:s.color,animation:s.animationName,clip:s.webkitBackgroundClip,duration:s.animationDuration};};
   for(const theme of ['dark','light']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle').click();
    await checkEntry(theme);
    // Both collection renderers must use the same bounded inline PS signature,
    // never the SVG default intrinsic size (which clips into a gold wedge).
    await entry.click();
    const gallery=page.getByRole('region',{name:'Mythic纪念墙展示柜'});
    const preview=gallery.locator('.mythic-showcase-item[data-platform="playstation"]').first();
    await preview.waitFor();
    const checkBrand=async(brand)=>{
     const m=await brand.evaluate(el=>{
      const svg=el.querySelector('svg'),word=el.querySelector('span'),r=svg.getBoundingClientRect(),p=el.getBoundingClientRect(),w=word.getBoundingClientRect(),font=parseFloat(getComputedStyle(el).fontSize);
      return {text:word.textContent,mark:svg.innerHTML,cls:svg.getAttribute('class'),ratio:r.width/font,heightRatio:r.height/font,visible:r.width>0&&r.height>0&&r.left>=p.left-1&&r.right<=w.left+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1,fill:getComputedStyle(svg).fill,color:getComputedStyle(svg).color};
     });
     assert.equal(m.text,'GameTime');assert.equal(m.mark,marks.playstation);assert.equal(m.cls,'mythic-ps-mark');
     assert.ok(Math.abs(m.ratio-1.36)<.1&&Math.abs(m.heightRatio-1.36)<.1&&m.visible,JSON.stringify(m));
     assert.equal(m.fill,m.color);
    };
    await checkBrand(preview.locator('.mythic-showcase-signature'));
    const checkTitleType=async(loc)=>assert.ok(await loc.evaluate(el=>{const s=getComputedStyle(el);return s.fontFamily.includes('Playfair Display')&&s.fontWeight==='900';}));
    const checkLongTitle=async(loc)=>assert.ok(await loc.evaluate(el=>{
     const text=el.querySelector(':scope > span')||el,original=text.textContent;
     try{
      text.textContent='Lonely Mountains: Snow Riders — Ultimate Deluxe Complete Edition';
      const bounds=text.getBoundingClientRect(),container=el.getBoundingClientRect(),s=getComputedStyle(text);
      return bounds.height<=2*parseFloat(s.lineHeight)+1&&bounds.height>0&&
       bounds.top>=container.top-1&&bounds.bottom<=container.bottom+1&&
       bounds.width<=container.width+1&&s.webkitLineClamp==='2'&&s.overflow==='hidden';
     }finally{text.textContent=original;}
    }), 'Long game title stays in the two-line title zone');
    await checkTitleType(preview.locator('.mythic-showcase-game-name'));
    await checkTitleType(preview.locator('.mythic-showcase-meta-title'));
    await checkLongTitle(preview.locator('.mythic-showcase-game-name'));
    const ink=loc=>loc.evaluate(el=>getComputedStyle(el).color);
    assert.equal(await ink(preview.locator('.mythic-showcase-greeting')),theme==='light'?'rgb(57, 91, 118)':'rgb(203, 229, 251)');
    assert.equal(await ink(preview.locator('.mythic-showcase-game-name')),theme==='light'?'rgb(48, 74, 100)':'rgb(255, 246, 231)');
    await preview.click();
    const poster=page.locator('.mythic-poster.is-active[data-platform="playstation"]');
    await poster.waitFor();
    await page.waitForFunction(()=>document.querySelector('.mythic-poster.is-active:not(.is-type-loading)'));
    await checkBrand(poster.locator('.mythic-poster-brand'));
    await checkTitleType(poster.locator('.mythic-poster-title'));
    await checkLongTitle(poster.locator('.mythic-poster-title'));
    const posterTitle=await poster.locator('.mythic-poster-title').evaluate(readTitle);
    assert.equal(posterTitle.color,theme==='light'?'rgb(48, 74, 100)':'rgb(227, 241, 255)');
    assert.equal(posterTitle.fill,posterTitle.color);
    assert.equal(await ink(poster.locator('.mythic-poster-congratulations strong')),theme==='light'?'rgb(57, 91, 118)':'rgb(203, 229, 251)');
    await page.getByRole('button',{name:'返回展示柜'}).click();
    await poster.waitFor({state:'detached'});
    await gallery.getByRole('button',{name:'返回游戏库'}).click();
    await gallery.waitFor({state:'detached'});
    await cards.first().waitFor();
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
   await unfinished.click();
   const unfinishedDialog=page.getByRole('dialog',{name:'PS Fixture unfinished · 游戏详情'});await unfinishedDialog.waitFor();
   await unfinishedDialog.getByRole('button',{name:'成就墙',exact:true}).click();
   const unfinishedHonor=unfinishedDialog.locator('.achievement-wall-signature');
   assert.equal(await unfinishedDialog.locator('.achievement-wall-frame').getAttribute('data-state'),'incomplete');
   assert.equal(await unfinishedHonor.locator('.achievement-wall-signature-label').innerText(),'最稀有 12% · First trophy');
   assert.equal(await unfinishedHonor.locator('.achievement-wall-signature-date').innerText(),'2026.12.01');
   assert.equal(await unfinishedHonor.locator('.achievement-wall-signature-dot').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(194, 142, 44)');
   await page.keyboard.press('Escape');
    await unfinishedDialog.waitFor({state:'detached'});
    await page.waitForFunction(()=>location.hash==='#library');

    await card.click();const dialog=page.getByRole('dialog',{name:'PS Fixture base · 游戏详情'});await dialog.waitFor();
   assert.equal(await dialog.locator('.progress>span').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(40, 93, 192)');
   const detailTitle=await dialog.locator('.detail-heading h2').evaluate(readTitle);
   assert.match(detailTitle.background,/linear-gradient/);assert.equal(detailTitle.clip,'text');assert.equal(detailTitle.fill,'rgba(0, 0, 0, 0)');
   const psMark=dialog.locator('.detail-platform-mark[data-platform="playstation"]');
   assert.equal(await psMark.count(),1);
   assert.equal(await psMark.evaluate(el=>getComputedStyle(el).color),'rgb(40, 93, 192)');
   assert.equal(await psMark.evaluate(el=>getComputedStyle(el).display),'inline-flex');
   assert.equal(await psMark.evaluate(el=>el.parentElement.tagName),'H2','PlayStation mark remains inline with the title');
   const psMarkSize=await psMark.evaluate(el=>{const r=el.getBoundingClientRect(),font=parseFloat(getComputedStyle(el.parentElement).fontSize);return r.width/font;});
   assert.ok(psMarkSize>=.9&&psMarkSize<=1.1,'PlayStation mark scales with title typography');
   const wallToggle=dialog.getByRole('button',{name:'成就墙',exact:true});
   await wallToggle.click();
   const wall=dialog.locator('.achievement-wall');
   await wall.waitFor();
   assert.equal(await wall.getAttribute('data-platform'),'playstation');
   assert.equal(await wall.getAttribute('data-art-ratio'),'1','PlayStation achievements retain square cells');
   assert.equal(await wall.locator('.achievement-wall-tile').count(),3);
   const platinumHonor=dialog.locator('.achievement-wall-signature');
   assert.equal(await dialog.locator('.achievement-wall-frame').getAttribute('data-state'),'platinum');
   assert.equal(await platinumHonor.locator('.achievement-wall-signature-label').innerText(),'白金已达成 · 跨越 9 天');
   assert.equal(await platinumHonor.locator('.achievement-wall-signature-date').innerText(),'2026.12.10');
   assert.equal(await platinumHonor.locator('.achievement-wall-signature-dot').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(26, 95, 208)');
   assert.equal(await platinumHonor.locator('svg,.ps-trophy,img').count(),0,'The inscription contains no repeated trophy or artwork');
   await wall.locator('.achievement-wall-tile').first().click();
   const wallInspect=dialog.locator('.achievement-wall-inspect');
   await wallInspect.waitFor();
   assert.equal(await wallInspect.locator('.achievement-wall-inspect-points').count(),0,'PlayStation detail has no Xbox Gamerscore badge');
   assert.equal(await wallInspect.locator('.ps-trophy').count(),1,'PlayStation detail uses the native trophy medal');
   const frameSurfaces=[];
   for(const theme of ['light','dark']){
    await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
    frameSurfaces.push(await dialog.locator('.achievement-wall-frame').evaluate(el=>getComputedStyle(el).backgroundColor));
   }
   assert.notEqual(frameSurfaces[0],frameSurfaces[1],'PlayStation wall frame adapts to both detail themes');
   await wallInspect.getByRole('button',{name:'关闭成就详情'}).click();
   await wallToggle.click();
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
