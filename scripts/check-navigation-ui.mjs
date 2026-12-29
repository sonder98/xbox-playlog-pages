import {focusModal} from '../src/modal-focus.ts';
import assert from 'node:assert/strict';
import {encryptVault,decryptVault} from '../src/crypto.ts';
export async function runNavigationChecks({browser,games,envelope,password,FIXTURE_TIME,suite,incompleteWallGame,incompleteEnvelope}){
  for(const mobile of suite==='mobile'?[true]:suite==='desktop'?[false]:[true,false]){
    const context=await browser.newContext({colorScheme:'dark',viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:2,serviceWorkers:'block'});
    const page=await context.newPage();
    // Keep fixed October 2026 achievement fixtures inside the recent 30-day calendar.
    // Date-only mocking preserves the application's real timers and polling behavior.
    await page.clock.setFixedTime(new Date(FIXTURE_TIME));
    let activeEnvelope=envelope;
    let simulatedStatusAt=null;
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://covers.example.test/**',route=>{
      const original=route.request().url().endsWith('original.svg'),medium=route.request().url().endsWith('medium.svg');
      const wide=route.request().url().endsWith('/wide.svg'),landscape=route.request().url().endsWith('/landscape.svg'),preview=route.request().url().endsWith('/preview.svg');
      // Slightly rectangular originals simulate the Cyberpunk 2077 Mythic frame gap.
      const width=original||landscape?1920:medium||preview?480:wide?160:64,height=landscape?1080:preview?270:wide?90:original?1800:width;
      return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#789"/></svg>`});
    });
    // Use the real, committed first-party PNG; a regression must not silently
    // reintroduce a request to the unrelated third-party XCT image host.
    const externalMythicRequests=[];
    page.on('request',req=>{
      if(req.url().startsWith('https://xct.live/'))externalMythicRequests.push(req.url());
    });
    await page.route('**/status.json*',route=>route.fulfill({json:{initialized:true,...(simulatedStatusAt?{latestAt:simulatedStatusAt}:{})}}));
    await page.route('**/vault.json*',route=>route.fulfill({json:activeEnvelope}));
    await page.route('**/steam-vault.json*',r=>r.fulfill({status:404,body:''}));
    // Xbox-only fixture: the independent archives are not published yet.
    // Vite's SPA fallback otherwise returns HTML with HTTP 200 for these URLs.
    await page.route('**/nintendo-vault.json*',route=>route.fulfill({status:404,body:''}));
    await page.route('**/playstation-vault.json*',route=>route.fulfill({status:404,body:''}));
    await page.route('**/actions/runs?branch=main&per_page=50',route=>route.fulfill({json:{workflow_runs:[]}}));
    // Most visual regressions inject a fresh network fixture on each login.
    // Clear only the encrypted local snapshot before those fixture resets.
    async function clearCachedEnvelope(){
      if(!page.url().startsWith('http://127.0.0.1:4173/xbox-playlog-pages/'))return;
      await page.evaluate(()=>new Promise((resolve,reject)=>{
        const request=indexedDB.open('playlog-encrypted-history-v1',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
        request.onsuccess=()=>{
          const db=request.result,tx=db.transaction('snapshots','readwrite');
          tx.objectStore('snapshots').delete('latest');
          tx.oncomplete=()=>{db.close();resolve(true);};
          tx.onerror=()=>{db.close();reject(tx.error);};
        };
        request.onerror=()=>reject(request.error);
      }));
    }
    async function unlock(hash=''){
      await clearCachedEnvelope();
      await page.goto('about:blank');
      await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/'+hash);
      await page.getByRole('checkbox',{name:'在此设备记住我（30天）',exact:true}).uncheck();
      if(mobile)assert.ok(await page.locator('input[type="password"]').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16),'Password text avoids iOS focus zoom');
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
    }
    async function switchMainTab(name){
      if(mobile){
        await page.mouse.wheel(0,130);
        await page.waitForFunction(()=>document.querySelector('.mobile-nav')?.classList.contains('is-visible'));
      }
      await page.getByRole('button',{name,exact:true}).click();
    }
    // On a new device, network failure is not evidence that the site awaits its first sync.
    const simulatedOutage=route=>route.abort('failed');
    await page.route('**/vault.json*',simulatedOutage);
    await page.route('**/status.json*',simulatedOutage);
    await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/');
    await page.getByRole('heading',{name:'暂时无法连接游戏档案'}).waitFor();
    assert.equal(await page.getByText('等待首次同步').count(),0,
      'A failed network request never masquerades as a first synchronization');
    await page.unroute('**/vault.json*',simulatedOutage);
    await page.unroute('**/status.json*',simulatedOutage);
    await page.getByRole('button',{name:'重新读取游戏档案'}).click();
    await page.getByRole('heading',{name:'欢迎回到 GameTime'}).waitFor();
    const scoreFixture=await encryptVault({scores:(await decryptVault(envelope,password)).records[0].games.map((game,i)=>[game.id,70+i%25])},password);
    const labModule=/\/score-preview-data[^/]*\.js/;
    await page.route(labModule,route=>route.fulfill({contentType:'text/javascript',body:'export default '+JSON.stringify(scoreFixture)}));
    await unlock('#library');
    const labCards=page.locator('.game-card');
    await labCards.first().waitFor();
    assert.equal(await page.locator('.score-audit-panel').count(),0,'Normal library does not show the score audit');
    assert.equal(await labCards.locator('.dust-score').count(),0,'Recent-play sorting retains original card metadata');
    assert.ok(await labCards.locator('.game-time-span').count()>0);
    const productionSort=page.getByRole('button',{name:'游戏排序',exact:true});
    await productionSort.click();
    const productionMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.equal(await productionMenu.getByRole('menuitemradio',{checked:true}).innerText(),'最近游玩');
    await productionMenu.getByRole('menuitemradio',{name:'Metacritic 评分',exact:true}).click();
    await labCards.first().locator('.dust-score strong').waitFor({timeout:12000});
    const ratings=await page.locator('.game-card .dust-score strong').allTextContents();
    assert.ok(ratings.length>1);
    assert.deepEqual(ratings,ratings.slice().sort((a,b)=>Number(b)-Number(a)));
    assert.equal(await labCards.locator('.game-time-span').count(),0);
    assert.equal(await labCards.locator('.game-progress .dust-score').count(),0);
    assert.equal(await labCards.locator('.game-copy .game-last > .dust-score').count(),ratings.length);
    const switchRows=await labCards.locator('.nintendo-game-metrics').evaluateAll(rows=>rows.map(row=>{
      const card=row.closest('.game-card');
      const date=row.querySelector('.nintendo-game-last-played').getBoundingClientRect();
      const time=row.querySelector('.game-playtime').getBoundingClientRect();
      const score=card.querySelector('.dust-score')?.getBoundingClientRect();
      return date.right<=time.left+1&&Math.abs(date.top+date.height/2-time.top-time.height/2)<1&&
        (!score||Math.abs(score.right-card.querySelector('.game-copy').getBoundingClientRect().right)<1);
    }));
    assert.ok(switchRows.every(Boolean),'Switch keeps the date beside playtime and right-aligns the score');
    const trailingAlignment=await labCards.locator('.game-last:has(>.dust-score):has(>.game-last-played)').evaluateAll(rows=>rows.map(row=>{
      const badge=row.querySelector('.dust-score'),date=row.querySelector('.game-last-played');
      const r=row.getBoundingClientRect(),b=badge.getBoundingClientRect(),d=date.getBoundingClientRect();
      return {right:Math.abs(r.right-b.right),left:Math.abs(r.left-d.left),overlap:d.right>b.left+1,sameRow:d.top<b.bottom&&b.top<d.bottom};
    }));
    assert.ok(trailingAlignment.length>0&&trailingAlignment.every(a=>a.right<1&&a.left<1&&!a.overlap&&a.sameRow),'Scores sit at the right edge of the same metadata row: '+JSON.stringify(trailingAlignment));
    if(mobile){
      const alignment=await labCards.locator('.game-last:has(>.dust-score):has(>.game-last-played)').evaluateAll(rows=>rows.map(row=>{
        const date=row.querySelector('.game-last-played'),badge=row.querySelector('.dust-score'),mark=badge.querySelector('.dust-score-mark'),value=badge.querySelector('strong');
        const center=el=>{const rect=el.getBoundingClientRect();return rect.top+rect.height/2;};
        const font=Number.parseFloat(getComputedStyle(date).fontSize);
        return {align:getComputedStyle(row).alignItems,offset:Math.abs(center(date)-center(badge)),markHeight:mark.getBoundingClientRect().height,valueHeight:value.getBoundingClientRect().height,font,valueFont:Number.parseFloat(getComputedStyle(value).fontSize),overflow:badge.getBoundingClientRect().right>row.getBoundingClientRect().right+1};
      }));
      assert.ok(alignment.length>0);
      assert.ok(alignment.every(a=>a.align==='center'&&a.offset<=1&&a.markHeight<=a.font*1.2+0.1&&a.valueHeight<=a.font*1.35+0.1&&a.valueFont===a.font&&!a.overflow),'Mobile score matches the date row scale and vertical center: '+JSON.stringify(alignment));
    }
    const scoreAppearance=el=>{
      const mark=el.querySelector('.dust-score-mark'),value=el.querySelector('strong'),style=getComputedStyle(value);
      return {tier:el.dataset.scoreTier,mark:mark.innerHTML,markSize:mark.getBoundingClientRect().width,valueHeight:value.getBoundingClientRect().height,font:style.fontSize,color:style.color,background:style.backgroundColor,radius:style.borderRadius,gap:getComputedStyle(el).gap};
    };
    const cardAppearance=await labCards.first().locator('.dust-score').evaluate(scoreAppearance);
    await labCards.first().click();
    const detailBadge=page.locator('.detail-summary .lab-score');
    await detailBadge.waitFor({timeout:6000});
    assert.equal((await detailBadge.innerText()).trim(),ratings[0]);
    assert.deepEqual(await detailBadge.evaluate(scoreAppearance),cardAppearance,'Detail score uses the same colored mark, typography and dimensions as the library');
    assert.ok(await detailBadge.evaluate(el=>{
      const b=el.getBoundingClientRect(),row=el.closest('.detail-summary').getBoundingClientRect(),metrics=el.parentElement.querySelector('.detail-metrics').getBoundingClientRect();
      return b.left>=metrics.right-1&&b.right<=row.right+1&&Math.abs(b.top+b.height/2-row.top-row.height/2)<1;
    }),'Detail score fits in the original summary row');
    await page.goBack();
    await detailBadge.waitFor({state:'hidden'});
    await productionSort.click();
    await productionMenu.getByRole('menuitemradio',{name:'最近游玩',exact:true}).click();
    assert.equal(await labCards.locator('.dust-score').count(),0,'Changing sort restores ordinary card metadata');
    await labCards.first().click();
    await page.locator('.detail-summary .lab-score').waitFor({timeout:6000});
    await page.unroute(labModule);
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    await page.locator('[data-pull-refresh="done"]').waitFor();
    const shelfFixture=await page.evaluateHandle(()=>{
      const panel=document.createElement('section');
      panel.id='switch-focus-fixture';
      panel.innerHTML='<div tabindex="0" style="width:180px;overflow:auto;white-space:nowrap">'+
        ['Zelda','Mario','Kirby','Hades','Stardew','Pokémon'].map(name=>'<button tabindex="-1" style="width:180px">'+name+'</button>').join('')+'</div>';
      panel.style.cssText='position:fixed;top:0;left:0';
      document.body.append(panel);
      panel.firstElementChild.scrollLeft=720;
      return panel;
    });
    await shelfFixture.evaluate(focusModal);
    await page.waitForTimeout(180);
    assert.deepEqual(await shelfFixture.evaluate(panel=>{
      const rail=panel.firstElementChild;
      const result=[document.activeElement===rail,rail.scrollLeft];
      panel.remove();
      return result;
    }),[true,720],'Switch detail focus preserves the fifth cartridge instead of scrolling to Zelda');
    await shelfFixture.dispose();
    const nintendoMetaLayout=await page.evaluate(()=>{
      const parent=document.createElement('div');
      parent.className='game-detail nintendo-game-detail';
      parent.style.cssText='position:fixed;left:-10000px;top:0;width:280px;visibility:hidden;';
      parent.innerHTML='<div class="nintendo-detail-meta"><span class="nintendo-detail-played-range"><svg width="16" height="16"></svg><span>2026/10/16 – 2026/12/10</span></span><span class="nintendo-detail-playtime"><svg width="16" height="16"></svg><span>150.3 小时</span></span></div>';
      document.body.append(parent);
      const meta=parent.querySelector('.nintendo-detail-meta'),range=meta.querySelector('.nintendo-detail-played-range'),hours=meta.querySelector('.nintendo-detail-playtime');
      const result={direction:getComputedStyle(meta).flexDirection,wrap:getComputedStyle(meta).flexWrap,
        rangeOverflow:getComputedStyle(range.lastElementChild).textOverflow,
        hoursFlex:getComputedStyle(hours).flex,overflow:meta.scrollWidth>meta.clientWidth+1};
      parent.remove();return result;
    });
    assert.deepEqual(nintendoMetaLayout,{direction:'row',wrap:'nowrap',rangeOverflow:'ellipsis',hoursFlex:'0 0 auto',overflow:false},
      'Switch detail keeps the date range and playtime on one line without horizontal overflow');

    assert.equal(await page.locator('.overview-refresh').count(),0,'Overview does not expose manual sync');
    await page.locator('.pull-refresh-indicator').waitFor({state:'hidden'});
    assert.equal(await page.locator('.alert.success').count(),0,'Startup feedback automatically disappears');
    assert.equal(await page.locator('.particle-lab').count(),0,'Particle lab is not mounted on ordinary pages');
    // Separate mixed-tier fixture: only base, complete DLC, unfinished DLC.
    const tierArchive=await decryptVault(envelope,password);
    const [baseOnly,allContent,mythicOnly]=tierArchive.records[0].games;
    mythicOnly.achievements=mythicOnly.achievements.map((a,i)=>({...a,unlocked:i<2,rarity:i===0?.5:i===1?5:40+i,unlockedAt:i===0?'2026-10-27T12:24:00.000Z':i===1?'2026-10-28T12:24:00.000Z':null}));
    mythicOnly.earned=2;
    mythicOnly.groups=[
      {id:'base',name:'本体',kind:'base',achievementIds:['1','2'],earned:2,total:2},
      {id:'dlc',name:'追加故事',kind:'dlc',achievementIds:['3','4'],earned:0,total:2}
    ];
    mythicOnly.groupStatus='verified';
    baseOnly.achievements=baseOnly.achievements.slice(0,2);
    baseOnly.groups=baseOnly.groups.slice(0,1);baseOnly.total=2;baseOnly.earned=2;
    allContent.achievements=allContent.achievements.map(a=>({...a,unlocked:true,unlockedAt:a.unlockedAt||'2026-10-30T12:24:00Z'}));
    allContent.groups=allContent.groups.map(g=>({...g,earned:g.total}));allContent.earned=allContent.total;
    // Exercise actual DLC and update awards in the rare gallery, without altering the shared fixture.
    const rareArchive=structuredClone(tierArchive);
    const expanded=rareArchive.records[0].games.find(g=>g.id===allContent.id);
    expanded.groups[1]={...expanded.groups[1],achievementIds:['3'],total:1,earned:1};
    expanded.groups.push({id:'update',name:'更新',kind:'update',achievementIds:['4'],total:1,earned:1});
    expanded.achievements[3].rarity=0.2;
    activeEnvelope=await encryptVault(rareArchive,password);
    await unlock('#achievements/showcase');
    const contentFilters=page.getByRole('group',{name:'稀有成就筛选'});
    await contentFilters.getByRole('button',{name:'DLC',exact:true}).waitFor();
    await contentFilters.getByRole('button',{name:'DLC',exact:true}).click();
    const extraCards=page.locator('.ah-showcase-detail .ah-achievement-card');
    assert.equal(await extraCards.count(),2);
    assert.deepEqual(await extraCards.evaluateAll(cards=>cards.map(card=>card.dataset.achievementId)),['4','3']);
    assert.deepEqual(await extraCards.locator('.ah-game-group').allTextContents(),['DLC','DLC']);
    assert.equal(await page.locator('.ah-showcase-detail-count strong').innerText(),'TOP 2');
    activeEnvelope=await encryptVault(tierArchive,password);
    await unlock('#library');
    const tierCards=page.locator('.library-games-panel .game-card');
    await tierCards.first().waitFor();
    const mythicWallEntry=page.locator('.library-mythic-wall-entry');
    assert.equal(await mythicWallEntry.count(),1,'Xbox and All views expose the Mythic wall entry');
    await page.locator('.library-platform-pills').getByRole('button',{name:'Nintendo Switch'}).click();
    assert.equal(await mythicWallEntry.count(),0,'Switch-only view hides the Xbox Mythic wall entry');
    await page.locator('.library-platform-pills').getByRole('button',{name:'Xbox'}).click();
    assert.equal(await mythicWallEntry.count(),1,'Returning to Xbox restores the Mythic wall entry');
    await page.locator('.library-platform-pills').getByRole('button',{name:'Xbox'}).click();
    const baseCard=page.locator('.library-games-panel .game-card[data-game-id="'+baseOnly.id+'"]');
    const allCard=page.locator('.library-games-panel .game-card[data-game-id="'+allContent.id+'"]');
    const mythicCard=page.locator('.library-games-panel .game-card[data-game-id="'+mythicOnly.id+'"]');
    for(const card of [allCard]){
      assert.equal(await card.getAttribute('data-apex'),'true');
      assert.equal(await card.locator('.apex-corner').count(),0);
      assert.equal(await card.locator('.completion-ornament').count(),1);
      assert.equal(await card.locator('.completion-ornament path[fill="#fff3bf"]').count(),1,'Apex retains its gold-white star core');
      assert.equal(await card.locator('.game-title').evaluate(el=>getComputedStyle(el).animationName.startsWith('mythic-title-continuous-')),true);
    }
    assert.equal(await baseCard.getAttribute('data-apex'),null,'Base-only Apex retains original art');
    assert.equal(await baseCard.locator('.completion-ornament path[fill="#fff3bf"]').count(),0);
    assert.equal(await mythicCard.getAttribute('data-apex'),null);
    assert.equal(await mythicCard.locator('.apex-corner').count(),0);
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      assert.equal(await mythicCard.locator('.game-title').evaluate(el=>getComputedStyle(el).animationName),'none');
      assert.ok((await mythicCard.locator('.game-title').evaluate(el=>getComputedStyle(el).backgroundImage)).includes('linear-gradient'));
      assert.equal(await baseCard.locator('.game-title').evaluate(el=>getComputedStyle(el).animationName),'none');
      assert.equal(await allCard.locator('.game-title').evaluate(el=>getComputedStyle(el).animationName.startsWith('mythic-title-continuous-')),true);
    }
    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'全成就',exact:true}).click();
    assert.equal(await tierCards.count(),2);
    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'本体达成',exact:true}).click();
    assert.equal(await tierCards.count(),12,'Apex remains included in the Mythic collection');
    for(const [card,isApex] of [[baseCard,false],[allCard,true],[mythicCard,false]]){
      await card.click();
      const detail=page.locator('.game-detail .detail-heading h2');
      await detail.waitFor();
      assert.equal(await page.locator('.game-detail .detail-cover .apex-corner').count(),0);
      assert.equal(await page.locator('.game-detail .detail-cover .completion-ornament path[fill="#fff3bf"]').count(),isApex?1:0);
      assert.equal(await detail.evaluate(el=>getComputedStyle(el).animationName.startsWith('mythic-title-continuous-')),isApex);
      if(card===mythicCard){
        const wallToggle=page.getByRole('button',{name:'成就墙',exact:true});
        await wallToggle.click();
        const wall=page.locator('.game-detail .achievement-wall');
        const honor=page.locator('.game-detail .achievement-wall-signature');
        const frame=page.locator('.game-detail .achievement-wall-frame');
        await wall.waitFor();
        assert.equal(await wall.getAttribute('data-platform'),'xbox');
        assert.equal(await wall.getAttribute('data-art-ratio'),'1');
        const wallArt=await wall.locator('.achievement-wall-art img').first().evaluate(img=>{
          const r=img.parentElement.getBoundingClientRect();
          return {ratio:r.width/r.height,fit:getComputedStyle(img).objectFit,position:getComputedStyle(img).objectPosition};
        });
        assert.ok(Math.abs(wallArt.ratio-1)<.06,'Xbox wall artwork has square geometry');
        assert.equal(wallArt.fit,'cover','Only Xbox wall tiles crop their source artwork');
        assert.equal(wallArt.position,'50% 50%','Crop is centered');
        assert.equal(await wall.locator('.achievement-wall-tile').count(),4);
        assert.equal(await frame.getAttribute('data-state'),'complete');
        assert.equal(await honor.locator('.achievement-wall-signature-label').innerText(),'Mythic · 全成就达成');
        assert.equal(await honor.locator('.achievement-wall-signature-date').innerText(),'2026.10.28');
        assert.equal(await honor.locator('.achievement-wall-signature-dot').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(22, 128, 60)');
        assert.equal(await honor.evaluate(el=>getComputedStyle(el).height),'27px');
        assert.equal(await frame.locator('.achievement-wall').count(),1);
        assert.equal(await frame.locator('.achievement-wall-honor,.achievement-wall-honor-art,svg').count(),0);
        await page.evaluate(()=>document.documentElement.dataset.theme='light');
        const frameStyle=await frame.evaluate(el=>({background:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderTopWidth,radius:getComputedStyle(el).borderTopLeftRadius,padding:getComputedStyle(el).padding}));
        assert.equal(frameStyle.background,'rgb(245, 247, 246)');assert.equal(frameStyle.border,'1px');assert.equal(frameStyle.radius,'14px');assert.equal(frameStyle.padding,'6px 8px 8px');
        const rareTiles=wall.locator('.achievement-wall-tile.is-rare:not(.is-locked)');
        assert.equal(await rareTiles.count(),2,'The fixture exposes both rare and ultra-rare unlocked tiles');
        for(const [theme,color] of [['light','rgb(196, 138, 29)'],['dark','rgb(237, 195, 91)']]){
          await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
          const rareFrames=await rareTiles.evaluateAll(els=>els.map(el=>{
            const style=getComputedStyle(el,'::after');
            return {width:style.borderTopWidth,color:style.borderTopColor,highlight:style.boxShadow,flow:style.animationName,paint:style.borderImageSource};
          }));
          const reduced=await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
          assert.ok(rareFrames.every(frame=>reduced?frame.flow==="none":frame.flow==="rare-frame-orbit"&&frame.paint.includes("conic-gradient")));
          assert.ok(rareFrames.every(frame=>parseFloat(frame.width)>=2),theme+' theme keeps rare frames at least 2 CSS px thick');
          assert.ok(rareFrames.every(frame=>frame.color===color),theme+' theme uses a high-contrast gold');
          assert.ok(rareFrames.every(frame=>frame.highlight.includes('inset')),theme+' theme retains the inner metallic highlight');
        }
        await page.evaluate(()=>document.documentElement.dataset.theme='light');
        await page.getByRole('button',{name:'成就筛选'}).click();
        await page.getByRole('menuitemradio',{name:'未解锁',exact:true}).click();
        assert.equal(await wall.locator('.achievement-wall-tile').count(),4,'Unlock filtering does not remove greyed-out wall tiles');
        assert.equal(await wall.locator('.achievement-wall-tile.is-locked').count(),2);
        await page.getByRole('tab',{name:'本体成就'}).click();
        assert.equal(await wall.locator('.achievement-wall-tile').count(),2,'The wall follows the base-game category');
        assert.equal(await wall.locator('.achievement-wall-tile.is-locked').count(),0);
        await page.getByRole('tab',{name:'DLC成就'}).click();
        assert.equal(await wall.locator('.achievement-wall-tile').count(),2,'The wall follows the DLC category');
        assert.equal(await wall.locator('.achievement-wall-tile.is-locked').count(),2);
        await wall.locator('[data-achievement-id="3"]').click();
        const inspect=page.locator('.game-detail .achievement-wall-inspect');
        await inspect.waitFor();
        assert.equal(await inspect.locator('h3').innerText(),'Achievement 2');
        assert.ok((await inspect.locator('.achievement-wall-inspect-secondary p').innerText()).length>30);
        assert.equal(await inspect.locator('.achievement-wall-inspect-secondary p').evaluate(el=>getComputedStyle(el).whiteSpace),'normal');
        const frameBackgrounds=[];
        for(const theme of ['light','dark']){
          await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
          frameBackgrounds.push(await frame.evaluate(el=>({background:getComputedStyle(el).backgroundColor,label:getComputedStyle(el.querySelector('.achievement-wall-signature-label')).color,date:getComputedStyle(el.querySelector('.achievement-wall-signature-date')).color})));
        }
        assert.notEqual(frameBackgrounds[0].background,frameBackgrounds[1].background,'The unified frame adapts to light and dark themes');
        assert.equal(frameBackgrounds[0].label,'rgb(75, 85, 99)');assert.equal(frameBackgrounds[0].date,'rgb(107, 114, 128)');
        await honor.click();        await honor.click();
        await inspect.waitFor({state:'detached'});
        await wall.locator('[data-achievement-id="4"]').click();
        await inspect.waitFor();
        assert.equal(await inspect.locator('h3').innerText(),'Achievement 3','Selecting another tile replaces the previous inspect panel');
        await honor.click();
        await inspect.waitFor({state:'detached'});
        await wall.locator('[data-achievement-id="3"]').click();
        await inspect.waitFor();
        await inspect.getByRole('button',{name:'关闭成就详情'}).click();
        await page.getByRole('tab',{name:'全部成就'}).click();
        await wallToggle.click();
        assert.equal(await page.locator('.game-detail .achievement-list .achievement').count(),2,'The unlock filter remains active in list mode');
        await page.getByRole('button',{name:'成就墙',exact:true}).click();
        assert.equal(await page.locator('.game-detail .achievement-wall-tile').count(),4,'The wall continues to show every achievement');
        await page.getByRole('button',{name:'成就筛选'}).click();
        await page.getByRole('menuitemradio',{name:'全部',exact:true}).click();
        await page.getByRole('button',{name:'成就墙',exact:true}).click();
      }
      await page.getByRole('button',{name:/打开.*的Mythic纪念卡/}).click();
      const poster=page.locator('.mythic-poster.is-active .mythic-poster-title');
      await poster.waitFor();
      assert.equal(await poster.evaluate(el=>getComputedStyle(el).animationName.startsWith('mythic-title-continuous-')),isApex);
      const activePoster=page.locator('.mythic-poster.is-active');
      const stats=activePoster.locator('.mythic-poster-stats');
      assert.equal(await stats.locator(':scope > div').count(),isApex?4:3,'Only fully completed games with additional content get a fourth counter');
      assert.equal(await stats.getAttribute('data-stats'),isApex?'4':'3');
      assert.equal(await stats.locator(':scope > div').nth(2).locator('strong').innerText(),'2','Base count is unchanged');
      assert.equal(await stats.getByText('DLC成就数',{exact:true}).count(),isApex?1:0);
      if(isApex){
        assert.equal(await stats.locator(':scope > div').nth(3).locator('strong').innerText(),'2');
        const originalSize=page.viewportSize();
        for(const width of mobile?[320,390]:[originalSize.width]){
          await page.setViewportSize({width,height:originalSize.height});
          await page.waitForFunction(()=>document.querySelector('.mythic-poster.is-active:not(.is-type-loading) .mythic-poster-stats'));
          const bounds=await stats.evaluate(el=>{
            const p=el.getBoundingClientRect();
            const footer=el.parentElement.querySelector('.mythic-poster-footer').getBoundingClientRect();
            const children=[...el.children];
            return {columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,
              fits:children.every(cell=>{
                const r=cell.getBoundingClientRect();
                return [...cell.children].every(n=>{const b=n.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1&&b.top>=p.top-1&&b.bottom<=p.bottom+1;});
              }),footerClear:p.bottom<=footer.top+1};
          });
          assert.deepEqual(bounds,{columns:4,fits:true,footerClear:true},'Four counters fit the original stats zone at '+width+'px');
        }
        await page.setViewportSize(originalSize);
      }
      const duration=activePoster.locator('.mythic-poster-stats>div').nth(1);
      const isFull=card===baseCard||card===allCard;
      assert.equal(await duration.locator('span').innerText(),'累计跨越');
      assert.equal(await duration.locator('strong').innerText(),card===allCard?'3':'1','Duration ends at the last full unlock for Apex and the last base unlock otherwise');
      assert.ok(await duration.evaluate(el=>{
        const panel=el.parentElement.getBoundingClientRect(),label=el.querySelector('span').getBoundingClientRect();
        return label.bottom<=panel.bottom+1&&el.scrollWidth<=el.clientWidth+1;
      }),'Duration label fits in its original stats panel');
      assert.equal(await activePoster.locator('.mythic-poster-achievement').count(),isApex?3:2);
      assert.equal(await activePoster.getByText('全成就达成',{exact:true}).count(),isApex?1:0);
      assert.equal(await activePoster.getByText('Mythic 达成',{exact:true}).count(),1);
      assert.equal((await activePoster.locator('.mythic-poster-congratulations strong').innerText()).trim(),'恭喜 MYTHIC');
      assert.equal(await activePoster.locator('.apex-medal-laurel').count(),isApex?1:0);
      assert.equal(await activePoster.locator('.apex-medal-center').count(),isApex?1:0);
      const ring=await activePoster.locator('.mythic-poster-emblem').evaluate(el=>({
        background:getComputedStyle(el).backgroundColor,
        inner:getComputedStyle(el.querySelector('.mythic-badge-art')).backgroundColor,
        cutout:getComputedStyle(el.parentElement.querySelector('.mythic-poster-portrait')).maskImage
      }));
      assert.equal(ring.background,'rgba(0, 0, 0, 0)');
      assert.equal(ring.inner,'rgba(0, 0, 0, 0)');
      assert.ok(ring.cutout.includes('radial-gradient'));
      if(isApex){
        assert.ok((await activePoster.locator('.apex-medal-center').evaluate(el=>getComputedStyle(el).maskImage)).includes('radial-gradient'));
        const fits=await activePoster.evaluate(el=>{
          const pair=el.querySelector('.mythic-poster-achievement-pair').getBoundingClientRect();
          return [...el.querySelectorAll('.mythic-poster-achievement-datetime')].every(n=>n.getBoundingClientRect().bottom<=pair.bottom+1);
        });
        assert.ok(fits,'All three milestone dates fit within the original panel');
      }
      await page.getByRole('button',{name:'关闭Mythic纪念卡',exact:true}).click();
      await page.keyboard.press('Escape');
    }
    activeEnvelope=incompleteEnvelope;
    await unlock('#library');
    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'全部',exact:true}).click();
    const incompleteCard=page.locator('.library-games-panel .game-card[data-game-id="'+incompleteWallGame.id+'"]');
    await incompleteCard.click();
    await page.getByRole('button',{name:'成就墙',exact:true}).click();
    const incompleteWall=page.locator('.game-detail .achievement-wall');
    const incompleteHonor=page.locator('.game-detail .achievement-wall-signature');
    const incompleteFrame=page.locator('.game-detail .achievement-wall-frame');
    await incompleteWall.waitFor();
    const starfruitTile=incompleteWall.locator('[data-achievement-id="2"]');
    const anglerTile=incompleteWall.locator('[data-achievement-id="angler"]');
    const starfruitSize=Number(await starfruitTile.getAttribute('data-size'));
    const anglerSize=Number(await anglerTile.getAttribute('data-size'));
    const mobileGeometry=await Promise.all([starfruitTile,anglerTile].map(tile=>tile.evaluate(el=>{
      const rect=el.getBoundingClientRect();return {width:rect.width,height:rect.height};
    })));
    assert.ok(starfruitSize>anglerSize,
      'The 0.69% Starfruit Mystery must be assigned a larger tile than the 21.13% Angler');
    assert.ok(mobileGeometry[0].width>mobileGeometry[1].width&&mobileGeometry[0].height>mobileGeometry[1].height,
      'The rare achievement must render visibly larger in the actual '+(mobile?'mobile':'desktop')+' browser layout');
    assert.equal(await incompleteFrame.getAttribute('data-state'),'incomplete');
    assert.equal(await incompleteHonor.locator('.achievement-wall-signature-label').innerText(),'最稀有 0.69% · 星之果实的神秘');
    assert.equal(await incompleteHonor.locator('.achievement-wall-signature-date').innerText(),'2026.10.28');
    assert.equal(await incompleteHonor.locator('.achievement-wall-signature-dot').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(194, 142, 44)');
    assert.equal(await incompleteHonor.evaluate(el=>getComputedStyle(el).height),'27px');
    assert.equal(await incompleteFrame.locator('.achievement-wall').count(),1);
    assert.equal(await incompleteFrame.locator('.achievement-wall-honor,.achievement-wall-honor-art').count(),0);
    const incompleteThemes=[];
    for(const theme of ['light','dark']){
      await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
      incompleteThemes.push(await incompleteFrame.evaluate(el=>getComputedStyle(el).backgroundColor));
    }
    assert.notEqual(incompleteThemes[0],incompleteThemes[1],'The unified frame adapts to both themes');
    await incompleteWall.locator('[data-achievement-id="2"]').click();
    const incompleteInspect=page.locator('.game-detail .achievement-wall-inspect');
    await incompleteInspect.waitFor();
    assert.equal(await incompleteInspect.locator('h3').innerText(),'星之果实的神秘');
    const nextAchievementId=await incompleteWall.locator('.achievement-wall-tile').evaluateAll(tiles=>{
      const panel=document.querySelector('.achievement-wall-inspect').getBoundingClientRect();
      return tiles.find(tile=>{
        if(tile.dataset.achievementId==='2')return false;
        const rect=tile.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
        return x<panel.left||x>panel.right||y<panel.top||y>panel.bottom;
      })?.dataset.achievementId;
    });
    assert.ok(nextAchievementId,'Another achievement remains clickable outside the inspect panel');
    await incompleteWall.locator('[data-achievement-id="'+nextAchievementId+'"]').click();
    await incompleteInspect.waitFor();
    assert.equal(await incompleteInspect.locator('h3').innerText(),incompleteWallGame.achievements.find(a=>a.id===nextAchievementId)?.name,
      'Clicking another visible achievement closes the old panel and opens the new selection');
    await incompleteHonor.click();
    await incompleteInspect.waitFor({state:'detached'});
    await page.keyboard.press('Escape');
    activeEnvelope=envelope;
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS Apex criteria, gold ornament without corner caps and title motion exclusive to DLC-complete Apex');

    await unlock('?mythic-particle-lab=1');
    const lab=page.getByRole('dialog',{name:'Mythic 粒子实验室'});
    await lab.waitFor();
    const roster=JSON.parse(await lab.getByLabel('游戏名单 JSON').inputValue());
    assert.ok(roster.length>0);
    assert.ok(roster.every(g=>Object.keys(g).sort().join(',')==='id,name'),'Export contains only title IDs and names');
    assert.equal(await lab.getByLabel('选择 Mythic 游戏').locator('option').count(),roster.length);
    await lab.getByLabel('粒子模板').selectOption('petals');
    await lab.getByLabel('粒子密度').fill('60');
    assert.equal(await lab.locator('.particle-layer').count(),3,'All three surfaces preview particles');
    await lab.getByRole('button',{name:'保存当前配置'}).click();
    const config=JSON.parse(await lab.getByLabel('动效配置 JSON').inputValue());
    assert.equal(config[roster[0].id].kind,'petals');
    assert.equal(config[roster[0].id].density,60);
    await lab.getByRole('button',{name:'暂停动画'}).click();
    assert.equal(await lab.locator('.particle-layer[data-paused="true"]').count(),3);
    await lab.getByRole('button',{name:'恢复推荐方案'}).click();
    assert.equal(await lab.getByLabel('粒子模板').inputValue(),'dust','Unknown fixture title resets to trial dust');
    await lab.getByRole('button',{name:'静态对照'}).click();
    assert.equal(await lab.locator('.particle-layer i').count(),0);
    await lab.getByRole('button',{name:'关闭详情'}).click();
    assert.ok(!page.url().includes('mythic-particle-lab'));
    await page.locator('.recent-game-card').first().waitFor();
    await unlock('?detail-page-lab=1');
    await page.locator('.recent-game-card').first().click();
    const fullDetail=page.locator('.dialog.game-detail.detail-page-full');
    await fullDetail.waitFor();
    const geometry=await fullDetail.evaluate(el=>{
      const p=el.getBoundingClientRect(),cover=el.querySelector('.detail-cover').getBoundingClientRect(),heading=el.querySelector('.detail-heading').getBoundingClientRect(),summary=el.querySelector('.detail-summary').getBoundingClientRect();
      return {left:p.left,top:p.top,w:p.width,h:p.height,vw:innerWidth,vh:innerHeight,radius:getComputedStyle(el).borderRadius,coverLeft:cover.left,coverRight:cover.right,coverBottom:cover.bottom,headingTop:heading.top,headingBottom:heading.bottom,summaryTop:summary.top};
    });
    assert.ok(Math.abs(geometry.w-geometry.vw)<2&&Math.abs(geometry.h-geometry.vh)<2&&geometry.left===0&&geometry.top===0,'Preview occupies the entire app viewport');
    assert.equal(geometry.radius,'0px');
    assert.ok(geometry.coverLeft>=0&&geometry.coverRight<=geometry.vw&&geometry.coverBottom<=geometry.headingTop+1&&geometry.headingBottom<=geometry.summaryTop+1,'Existing cover/title/summary order and horizontal fit');
    const previewTitle=await fullDetail.locator('.detail-heading h2').innerText();
    await fullDetail.getByRole('button',{name:'成就墙',exact:true}).click();
    const previewWall=fullDetail.locator('.achievement-wall');
    await previewWall.waitFor();
    const tileIds=await previewWall.locator('[data-achievement-id]').evaluateAll(els=>els.map(el=>el.dataset.achievementId));
    await fullDetail.getByRole('button',{name:'切换卡片模式'}).click();
    const cardDetail=page.locator('.dialog.game-detail:not(.detail-page-full)');
    await cardDetail.waitFor();
    assert.equal(await cardDetail.locator('.detail-heading h2').innerText(),previewTitle);
    assert.deepEqual(await cardDetail.locator('.achievement-wall [data-achievement-id]').evaluateAll(els=>els.map(el=>el.dataset.achievementId)),tileIds,'Presentation switch retains the selected wall and achievement state');
    await cardDetail.getByRole('button',{name:'切换全屏模式'}).click();
    await fullDetail.waitFor();
    assert.equal(await fullDetail.locator('button.close').count(),0,'Full-page lab has no visible back arrow');
    await page.keyboard.press('Escape');
    await fullDetail.waitFor({state:'hidden'});
    await page.locator('.recent-game-card').first().waitFor();
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS isolated full-page detail preview, viewport geometry, live presentation switching and return navigation');
    // A successful decrypt persists ONLY the existing AES-GCM envelope in IndexedDB.
    const savedEncrypted=async()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('playlog-encrypted-history-v1',1);
      request.onsuccess=()=>{
        const db=request.result,read=db.transaction('snapshots').objectStore('snapshots').get('latest');
        read.onsuccess=()=>{const value=read.result;db.close();resolve(value?{
          version:value.version,algorithm:value.algorithm,hasCiphertext:typeof value.ciphertext==='string',
          exposedRecords:'records' in value,hasGameName:JSON.stringify(value).includes('Test Game 1')
        }:null);};
        read.onerror=()=>reject(read.error);
      };
      request.onerror=()=>reject(request.error);
    }));
    await page.waitForFunction(async()=>{
      const request=indexedDB.open('playlog-encrypted-history-v1',1);
      return await new Promise(resolve=>{
        request.onsuccess=()=>{
          const db=request.result,read=db.transaction('snapshots').objectStore('snapshots').get('latest');
          read.onsuccess=()=>{db.close();resolve(!!read.result?.ciphertext);};
          read.onerror=()=>{db.close();resolve(false);};
        };
        request.onerror=()=>resolve(false);
      });
    });
    assert.deepEqual(await savedEncrypted(),{version:envelope.version,algorithm:'AES-GCM',hasCiphertext:true,exposedRecords:false,hasGameName:false},
      'Only the encrypted envelope, never decrypted records, is saved for offline use');
    // The app now opens historic records even when both cloud endpoints are unreachable.
    await page.route('**/vault.json*',simulatedOutage);
    await page.route('**/status.json*',simulatedOutage);
    await page.reload();
    await page.getByRole('heading',{name:'欢迎回到 GameTime'}).waitFor();
    assert.equal(await page.locator('.entry-screen').getByText('等待首次同步').count(),0);
    await page.getByRole('checkbox',{name:'在此设备记住我（30天）',exact:true}).uncheck();
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
    await page.locator('.recent-game-card').first().waitFor();
    await page.locator('[data-pull-refresh="error"]').waitFor();
    assert.equal(await page.locator('.alert.success').count(),0,'Startup errors never create a persistent success banner');
    assert.equal(await page.locator('.stats').count(),1,
      'Historical game records remain readable while cloud refresh fails in the background');
    await page.unroute('**/vault.json*',simulatedOutage);
    await page.unroute('**/status.json*',simulatedOutage);
    // A newer encrypted cloud snapshot replaces the local history without hiding the archive.
    const newerPayload=await decryptVault(envelope,password);
    newerPayload.records[0].at='2026-11-02T00:00:00.000Z';
    newerPayload.records[0].games[0].name='Updated Test Game 0';
    newerPayload.records[0].games[0].lastPlayed='2026-11-02T00:00:00.000Z';
    activeEnvelope=await encryptVault(newerPayload,password);
    // A lagging public marker previously caused the PWA to falsely conclude
    // that a new vault was unavailable, even though the encrypted vault changed.
    simulatedStatusAt='2026-10-30T00:00:00Z';
    await page.reload();
    await page.getByRole('heading',{name:'欢迎回到 GameTime'}).waitFor();
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole('checkbox',{name:'在此设备记住我（30天）',exact:true}).uncheck();
    await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
    // Other tests cover scroll-triggered mobile nav. Here focus on the
    // vault-reload behavior, including while the mobile tab bar is hidden.
    await page.locator(mobile?'.mobile-nav':'.sidebar').getByRole('button',{name:'管理',exact:true}).evaluate(el=>el.click());
    await page.locator('.history-row').filter({hasText:'11/2'}).waitFor();
    assert.equal(await page.locator('.alert.success').count(),0,'Automatic updates no longer show a dismissible banner');
    assert.equal(await page.locator('.history-row').count(),1,'The newest encrypted record appears in Manage history');
    assert.ok((await page.locator('.history-row').first().innerText()).includes('11/2'),'The newest published timestamp appears in sync history');
    await page.locator(mobile?'.mobile-nav':'.sidebar').getByRole('button',{name:'概览',exact:true}).evaluate(el=>el.click());
    assert.ok((await page.locator('.recent-game-card').first().innerText()).includes('Updated Test Game 0'),
      'Latest cloud history refreshes the archive after cached records are already visible');
    activeEnvelope=envelope;
    simulatedStatusAt=null;
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS offline-first encrypted history, network outage versus first sync, retry, background newer-snapshot refresh');
    // Xbox visibility is a game-library filter, never an achievement-history filter.
    const xboxArchive=await decryptVault(envelope,password);
    const xboxVisible={...structuredClone(xboxArchive.records[0].games[0]),officialHidden:false};
    const makePrivate=(id,name,visibility,awardName,rarity)=>{
      const g=structuredClone(xboxArchive.records[0].games[1]);
      g.id=id;g.name=name;g.lastPlayed='2026-10-29T13:00:00Z';
      if(visibility===undefined)delete g.officialHidden;else g.officialHidden=visibility;
      g.achievements=[{...g.achievements[0],id:'private-earned',name:awardName,
        unlocked:true,unlockedAt:'2026-10-29T12:24:00Z',rarity},
        {...g.achievements[2],id:'private-locked',unlocked:false,unlockedAt:null}];
      g.total=2;g.earned=1;g.groups=[];g.groupStatus='unavailable';
      return g;
    };
    const hiddenArchive=makePrivate('900','Xbox Hidden Archive',true,'Private Hidden Unlock',0.5);
    const unknownArchive=makePrivate('901','Xbox Unknown Archive',undefined,'Unknown Visibility Unlock',0.9);
    xboxArchive.metacriticScores={'901':{score:78,platform:'PC',checkedAt:'2026-11-01'}};
    xboxArchive.records[0].source='Xbox';
    xboxArchive.records[0].games=[xboxVisible,hiddenArchive,unknownArchive];
    xboxArchive.records[0].at='2026-11-03T00:00:00.000Z';
    activeEnvelope=await encryptVault(xboxArchive,password);
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    const recentArchiveNames=await page.locator('.recent-game-card').allTextContents();
    assert.ok(recentArchiveNames.every(t=>!t.includes('Xbox Hidden Archive')&&!t.includes('Xbox Unknown Archive')),
      'Official hidden and unknown games never appear in Recently Played');
    const hiddenDay=page.locator('.ah-preview-cell[data-day="2026-10-29"]');
    assert.match(await hiddenDay.getAttribute('aria-label'),/解锁 2 个成就/,
      'The overview achievement heatmap counts unlocks from hidden and unknown Xbox games');
    await hiddenDay.click();
    const hiddenDaySheet=page.getByRole('dialog',{name:'2026 年 10 月 29 日 成就摘要'});
    await hiddenDaySheet.waitFor();
    assert.ok((await hiddenDaySheet.innerText()).includes('Xbox Hidden Archive'));
    assert.ok((await hiddenDaySheet.innerText()).includes('Xbox Unknown Archive'));
    await hiddenDaySheet.getByRole('button',{name:'查看当天全部成就'}).click();
    await page.locator('.ah-day-detail').waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    assert.equal(await page.locator('.ah-day-detail .ah-achievement-card').count(),2,
      'The daily achievement detail includes both private and unknown-visibility records');
    assert.ok((await page.locator('.ah-day-detail').innerText()).includes('Private Hidden Unlock'));
    assert.ok((await page.locator('.ah-day-detail').innerText()).includes('Unknown Visibility Unlock'));
    await page.getByRole('button',{name:'打开 Xbox Hidden Archive 的游戏详情'}).click();
    await page.getByRole('dialog',{name:'Xbox Hidden Archive · 游戏详情'}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.ah-day-detail').waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Closing the game returns to its day detail');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.locator('.recent-game-card').first().waitFor();
    await switchMainTab('游戏库');
    await page.locator('.game-card').first().waitFor();
    assert.deepEqual(await page.locator('.game-card').evaluateAll(els=>els.map(el=>el.dataset.gameId)),[xboxVisible.id],
      'All Games remains restricted to Xbox titles explicitly marked visible');
    await switchMainTab('概览');
    await page.locator('.dusty-preview').waitFor();
    assert.equal(await page.locator('.dusty-preview .dust-card').count(),1,
      'Xbox titles without an explicit visibility flag appear in the dusty preview');
    const dustyPreviewCard=page.locator('.dusty-preview .dust-card[data-game-id="901"]');
    await dustyPreviewCard.scrollIntoViewIfNeeded();
    const compactDustyGeometry=await dustyPreviewCard.evaluate(el=>{
      const cover=el.querySelector('.dust-cover'),rail=el.closest('.dusty-rail'),labels=el.querySelector('.dust-timeline-labels');
      const c=cover.getBoundingClientRect();
      return {width:c.width,height:c.height,railWidth:rail.clientWidth,cardWidth:el.getBoundingClientRect().width, titleFont:parseFloat(getComputedStyle(el.querySelector('.dust-title')).fontSize),labelFont:parseFloat(getComputedStyle(labels).fontSize), centered:Math.abs(c.left+c.width/2-(el.getBoundingClientRect().left+el.getBoundingClientRect().width/2))<2, labelsFit:labels.scrollWidth<=labels.clientWidth+1};
    });
    assert.ok(Math.abs(compactDustyGeometry.width-compactDustyGeometry.height)<2,'Dusty overview artwork remains square');
    assert.ok(compactDustyGeometry.width<=109,'Dusty overview artwork is compact');
    assert.ok(compactDustyGeometry.width/compactDustyGeometry.cardWidth<=.82&&compactDustyGeometry.centered,'Artwork is inset and centered independently of the timeline width');
    assert.ok(compactDustyGeometry.titleFont<=(mobile?11:12)&&compactDustyGeometry.labelFont<=(mobile?9.5:10),'Overview typography is compact');
    if(mobile)assert.ok(compactDustyGeometry.width/compactDustyGeometry.railWidth<.38,'Phone overview fits about three dusty covers across');
    assert.ok(compactDustyGeometry.labelsFit,'Compact timeline labels stay inside the card');
    assert.equal(await dustyPreviewCard.locator('.dust-timeline').count(),1,'Dusty overview has a two-row timeline');
    assert.match(await dustyPreviewCard.locator('.dust-timeline-labels time').innerText(),/^\d{4}\.\d{2}$/);
    assert.equal(await dustyPreviewCard.locator('.dust-cover .dust-cover-score .dust-score strong').innerText(),'78','Score is embedded in the cover');
    assert.equal(await dustyPreviewCard.locator('.dust-timeline .dust-score,.dust-timeline-hours').count(),0);
    const coverScore=await dustyPreviewCard.locator('.dust-cover-score').evaluate(el=>{
      const b=el.getBoundingClientRect(),c=el.closest('.dust-cover').getBoundingClientRect();
      return {right:c.right-b.right,bottom:c.bottom-b.bottom,height:b.height,width:b.width};
    });
    assert.ok(coverScore.right>=0&&coverScore.right<=4&&coverScore.bottom>=0&&coverScore.bottom<=4&&coverScore.height<=20&&coverScore.width<=45,'Score is a compact bottom-right overlay');
    assert.match(await dustyPreviewCard.locator('.dust-timeline-labels strong').innerText(),/^\d[\d,]* 天$/);
    const metaGeometry=await dustyPreviewCard.locator('.dust-timeline').evaluate(el=>{
      const cover=el.closest('.dust-card').querySelector('.dust-cover').getBoundingClientRect();
      const track=el.querySelector('.dust-timeline-track').getBoundingClientRect();
      const labels=el.querySelector('.dust-timeline-labels'),b=labels.getBoundingClientRect();
      const [month,days]=[...labels.children].map(x=>x.getBoundingClientRect());
      return {aligned:Math.abs(track.left-cover.left)<1&&Math.abs(track.right-cover.right)<1&&Math.abs(b.left-cover.left)<1&&Math.abs(b.right-cover.right)<1, separateRows:b.top>=track.bottom-.5,labelsFit:labels.scrollWidth<=labels.clientWidth+1&&month.right<=days.left+.5};
    });
    assert.ok(metaGeometry.aligned&&metaGeometry.separateRows&&metaGeometry.labelsFit,'Dashed track and date/days labels form separate rows aligned exactly with cover edges');
    const dustyCardScroll=await page.evaluate(()=>window.scrollY);
    await dustyPreviewCard.click();
    await page.getByRole('dialog',{name:'Xbox Unknown Archive · 游戏详情'}).waitFor();
    assert.ok(page.url().endsWith('#overview/game/901'),'Dusty preview opens the selected game detail route');
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    assert.equal(await page.locator('.ah-full-history .ah-back').count(),0,'Overview heatmap entry relies on native browser back, not a visible button');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.getByRole('dialog',{name:'Xbox Unknown Archive · 游戏详情'}).waitFor({state:'hidden'});
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,dustyCardScroll);
    await page.locator('.dusty-preview').waitFor();
    const dustyLink=page.locator('.dusty-preview .overview-module-link');
    await dustyLink.scrollIntoViewIfNeeded();
    const dustyScroll=await page.evaluate(()=>window.scrollY);
    await dustyLink.click();
    await page.locator('[data-dusty="detail"]').waitFor();
    assert.ok(page.url().endsWith('#dusty'),'The preview heading action still opens the full dusty list');
    assert.equal(await page.locator('.dusty-detail .eyebrow').count(),0);
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    const dustyDetailRow=page.locator('.dust-detail-row[data-game-id="901"]');
    assert.equal(await dustyDetailRow.evaluate(el=>el.tagName),'BUTTON','Every full-list game row is a semantic button');
    const dustyRing=dustyDetailRow.locator('.dust-achievement-ring');
    assert.equal(await dustyRing.getAttribute('aria-valuenow'),'50','Dusty list progress is earned achievements divided by total achievements');
    assert.equal((await dustyRing.locator('text').textContent())?.trim(),'50%','The ring percentage is shown in its center');
    assert.equal(await dustyRing.locator('.dust-achievement-ring-progress').evaluate(el=>getComputedStyle(el).stroke),
      'rgb(16, 124, 16)','Circular achievement progress matches official Xbox green');
    assert.equal(await dustyDetailRow.evaluate(el=>el.lastElementChild?.classList.contains('dust-detail-progress')),true,
      'The achievement ring is placed at the far right of each row');
    assert.equal(await page.locator('.dusty-detail .ah-back').count(),0,'Dusty detail relies on native return');
    assert.equal(await dustyDetailRow.locator('.dust-detail-cover .dust-cover-score .dust-score strong').innerText(),'78','The same score badge is on the full-list cover');
    assert.equal(await dustyDetailRow.locator('.dust-timeline .dust-score,.dust-cover-hours').count(),0,'Score and playtime are no longer in their previous positions');
    const detailHours=dustyDetailRow.locator('.dust-timeline-track .dust-timeline-hours');
    assert.equal(await detailHours.count(),1,'Playtime is centered in the full-list timeline');
    assert.equal(await detailHours.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','Timeline playtime has no background');
    assert.ok(await detailHours.evaluate(el=>{const b=el.getBoundingClientRect(),t=el.closest('.dust-timeline-track').getBoundingClientRect();return Math.abs((b.left+b.right-t.left-t.right)/2)<1&&b.width<t.width;}),'Playtime remains centered with room for both dashed segments');
    assert.equal(await dustyDetailRow.locator('.dust-achievement-count').count(),1,'Exact earned/total accompanies the ring');
    assert.match(await dustyDetailRow.locator('.dust-timeline-labels time').innerText(),/^\d{4}\.\d{2}$/,'Activity date uses year and month');
    assert.equal(await dustyDetailRow.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Dusty detail fits viewport');
    await dustyDetailRow.click();
    await page.getByRole('dialog',{name:'Xbox Unknown Archive · 游戏详情'}).waitFor();
    assert.ok(page.url().endsWith('#dusty/game/901'),'Full dusty list opens the selected game detail route');
    await page.keyboard.press('Escape');
    await page.locator('[data-dusty="detail"]').waitFor();
    assert.ok(page.url().endsWith('#dusty'),'Closing a game detail returns to the full dusty list');
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Internal game detail navigation keeps the linked parent');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,dustyScroll);
    await page.locator('.dusty-preview').waitFor();
    assert.ok(page.url().endsWith('#overview'),'Full dusty list returns to the overview');
    activeEnvelope=envelope;
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS hidden/unknown Xbox achievements in heatmap and daily detail, without exposure in recent/all games, plus dusty game detail navigation');
    // Manual sync is fully client-side, and the scoped Actions credential never reaches Playlog hosting.
    let manualDispatches=0,requestedId='',forceArtwork=false,manualComplete=false;
    await page.route('https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/**',route=>{
      const req=route.request();
      if(req.method()==='POST'){
        manualDispatches++;
        assert.equal(req.headers().authorization,'Bearer github_pat_fixture_only');
        const body=req.postDataJSON();
        assert.equal(body.ref,'main');
        requestedId=body.inputs.request_id;forceArtwork=body.inputs.force_artwork==='true';
        return route.fulfill({status:204,body:''});
      }
      assert.equal(req.headers().authorization,'Bearer github_pat_fixture_only',
        'Manual sync status polling uses the existing Actions token instead of anonymous requests');
      return route.fulfill({json:{workflow_runs:requestedId?[{id:123,display_title:'Xbox sync (workflow_dispatch · '+requestedId+')',name:'Sync Xbox records',event:'workflow_dispatch',status:manualComplete?'completed':'queued',conclusion:manualComplete?'success':null,html_url:'https://github.com/sonder98/xbox-playlog-pages/actions/runs/123',created_at:FIXTURE_TIME,updated_at:FIXTURE_TIME}]:[]}});
    });
    await switchMainTab('管理');
    const manualSyncSelector=mobile?'.xbox-sync-card .platform-card-mobile .platform-card-sync':'.xbox-sync-card .platform-card-desktop .overview-refresh';
    const manualSyncButton=page.locator(manualSyncSelector);
    await manualSyncButton.waitFor();
    await page.waitForFunction(selector=>!document.querySelector(selector)?.disabled,manualSyncSelector);
    assert.equal(await manualSyncButton.getAttribute('aria-label'),'立即同步');
    assert.equal(await manualSyncButton.locator('svg.spin').count(),0,'Automatic checks do not animate the manual sync button');
    if(mobile){
      const refresh=await manualSyncButton.evaluate(button=>{
        const a=button.getBoundingClientRect();
        return {height:a.height,minHeight:parseFloat(getComputedStyle(button).minHeight)};
      });
      assert.ok(refresh.height>=44&&refresh.minHeight>=44,'Mobile Xbox sync remains a comfortable tap target');
    }
    await manualSyncButton.click();
    const syncDialog=page.getByRole('dialog',{name:'手动同步 Xbox 游戏记录'});
    await syncDialog.waitFor();
    await syncDialog.locator('input[aria-label="GitHub fine-grained token"]').fill('github_pat_fixture_only');
    await syncDialog.getByRole('button',{name:'保存授权并立即同步'}).click();
    await syncDialog.getByText('已提交，等待 GitHub 排队').waitFor();
    assert.equal(manualDispatches,1,'Connected browser dispatches exactly one authenticated workflow');
    const encryptedToken=await page.evaluate(()=>localStorage.getItem('xbox-playlog-manual-sync-token-v1'));
    assert.ok(encryptedToken&&!encryptedToken.includes('github_pat_fixture_only'),'Scoped Actions token is encrypted in browser storage');
    await syncDialog.getByRole('button',{name:'关闭详情'}).click();
    await manualSyncButton.click();
    await syncDialog.waitFor();
    assert.equal(manualDispatches,1,'Reopening an unfinished sync never dispatches a duplicate run');
    await syncDialog.getByRole('button',{name:'关闭详情'}).click();
    const artworkButton=page.getByRole('button',{name:mobile?'刷新封面':'刷新游戏封面',exact:true});
    await artworkButton.click();
    await syncDialog.getByText('已提交，等待 GitHub 排队').waitFor();
    assert.equal(manualDispatches,1,'An active data sync is resumed, not duplicated by the artwork entry');
    await syncDialog.getByRole('button',{name:'关闭详情'}).click();
    // Simulate the previous job having finished; the token remains authorized.
    await page.evaluate(()=>sessionStorage.removeItem('playlog-manual-sync-session-v1'));
    await artworkButton.click();
    const artworkDialog=page.getByRole('dialog',{name:'手动刷新游戏封面'});
    const confirm=artworkDialog.getByRole('button',{name:'确认刷新',exact:true});
    await confirm.waitFor();
    await page.waitForFunction(()=>!document.querySelector('.artwork-confirm-actions .primary')?.disabled);
    assert.equal(manualDispatches,1,'Opening artwork confirmation never dispatches');
    await artworkDialog.getByRole('button',{name:'取消',exact:true}).click();
    assert.equal(manualDispatches,1,'Cancelling artwork confirmation never dispatches');
    await artworkButton.click();
    await confirm.waitFor();
    await artworkDialog.getByRole('button',{name:'关闭详情'}).click();
    assert.equal(manualDispatches,1,'Closing artwork confirmation never dispatches');
    await artworkButton.click();
    await confirm.click();
    await artworkDialog.getByText('已提交，等待 GitHub 排队').waitFor();
    assert.equal(manualDispatches,2);assert.equal(forceArtwork,true,'Artwork button dispatches the forced refresh input');
    assert.equal(await artworkDialog.locator('input[aria-label="GitHub fine-grained token"]').count(),0,'Artwork refresh uses existing authorization');
    await artworkDialog.getByRole('button',{name:'关闭详情'}).click();
    await artworkButton.click();
    await artworkDialog.getByText('已提交，等待 GitHub 排队').waitFor();
    assert.equal(manualDispatches,2,'Reopening a pending artwork refresh never dispatches again');
    await artworkDialog.getByRole('button',{name:'关闭详情'}).click();
    const artPayload=await decryptVault(envelope,password);
    artPayload.records[0].at=FIXTURE_TIME;
    artPayload.records[0].artworkRefresh={at:FIXTURE_TIME,requestId:requestedId,catalogResolved:11,catalogTotal:12,pendingImages:1};
    activeEnvelope=await encryptVault(artPayload,password);manualComplete=true;
    await artworkButton.click();
    await artworkDialog.getByText('封面刷新任务已完成').waitFor();
    await artworkDialog.getByText('部分图片未能重新获取',{exact:false}).waitFor();
    assert.equal(manualDispatches,2);
    await artworkDialog.getByRole('button',{name:'移除此设备授权'}).click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('xbox-playlog-manual-sync-token-v1')),null,'Disconnect removes the local token');
    await artworkDialog.getByRole('button',{name:'关闭详情'}).click();
    await artworkButton.click();
    await confirm.click();
    await artworkDialog.locator('input[aria-label="GitHub fine-grained token"]').waitFor();
    assert.equal(manualDispatches,2,'Unauthorised artwork confirmation opens authorization without dispatching');
    await artworkDialog.getByRole('button',{name:'关闭详情'}).click();
    activeEnvelope=envelope;
    await unlock();
    await page.locator('.recent-game-card').first().waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS scoped one-click Xbox sync, encrypted credentials, job resume and disconnect');
    const pwa=await page.evaluate(async()=>{
      const link=document.querySelector('link[rel="manifest"]');
      return {href:link?.getAttribute('href'),manifest:link?await (await fetch(link.href)).json():null};
    });
    assert.equal(pwa.manifest?.display,'standalone','Production manifest enables standalone PWA');
    assert.ok(pwa.href?.endsWith('/xbox-playlog-pages/manifest.webmanifest'),'PWA links follow GitHub Pages base path');
    const versionResponse=await page.request.get('http://127.0.0.1:4173/xbox-playlog-pages/version.json');
    assert.ok(versionResponse.ok(),'Every release publishes an uncached build version manifest');
    assert.ok((await versionResponse.json()).version,'Build manifest has a real build revision');
    assert.equal(pwa.manifest.name,'GameTime','Installed app uses the exact requested brand name');
    assert.equal(pwa.manifest.short_name,'GameTime','Home screen label matches the brand');
    assert.equal(await page.title(),'GameTime','Website title matches installed brand');
    assert.ok((await page.locator('aside .brand').innerText()).includes('GameTime'),'Sidebar uses the new brand');
    const iconHref=await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
    assert.ok(iconHref?.endsWith('/xbox-playlog-pages/apple-touch-icon-v4.png'),
      'iOS home screen icon uses the explicit updated subpath URL');
    for(const [file,size] of [['pwa-192-v4.png',192],['pwa-512-v4.png',512],['apple-touch-icon-v4.png',180],
      ['pwa-maskable-192-v4.png',192],['pwa-maskable-512-v4.png',512]]){
      const image=await page.request.get('http://127.0.0.1:4173/xbox-playlog-pages/'+file);
      assert.ok(image.ok(),file+' must be available after deployment');
      assert.ok(image.headers()['content-type']?.includes('image/png'),file+' must return a real PNG');
      const bytes=await image.body();
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a',file+' has a valid PNG signature');
      assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[size,size],
        file+' has the exact dimensions that iOS or the PWA manifest requests');
    }
    if(mobile){
      const mobileBar=page.getByRole('navigation',{name:'主导航'});
      assert.equal(await mobileBar.locator('button').count(),4,'Mobile navigation retains four tabs');
      const hiddenNav=await page.waitForFunction(()=>{const el=document.querySelector('.mobile-nav');if(!el)return false;const style=getComputedStyle(el);return style.pointerEvents==='none'&&style.opacity==='0'?{pointerEvents:style.pointerEvents,opacity:style.opacity}:false;},null,{timeout:7000});
      assert.deepEqual(await hiddenNav.jsonValue(),{pointerEvents:'none',opacity:'0'},'Bottom navigation starts hidden, transparent and cannot intercept touches');
      await page.mouse.wheel(0,240);
      await page.waitForFunction(()=>document.querySelector('.mobile-nav')?.classList.contains('is-visible'));
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).pointerEvents),'auto',
        'Vertical page movement reveals the navigation for tapping');
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).transitionDuration.split(',')[0]),'0.25s','Showing the bar stays responsive');
      assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overscrollBehaviorY),'none','Mobile root suppresses native vertical rubber-banding');
      // Replay the negative viewport scroll captured at 18:02:41 on iPhone.
      // Chromium cannot generate Safari's native rubber-band geometry, so inject its measured offsets.
      await page.evaluate(()=>{
        window.__originalNavScrollY=Object.getOwnPropertyDescriptor(window,'scrollY');
        Object.defineProperty(window,'scrollY',{configurable:true,get:()=>-64});
        window.dispatchEvent(new Event('scroll'));
      });
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.mobile-nav')).bottom==='64px');
      assert.equal(await mobileBar.evaluate(el=>el.classList.contains('is-visible')),true,'Bounce compensation does not hide the visible bar');
      await page.evaluate(()=>{const descriptor=window.__originalNavScrollY;if(descriptor)Object.defineProperty(window,'scrollY',descriptor);else delete window.scrollY;delete window.__originalNavScrollY;window.dispatchEvent(new Event('scroll'));});
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.mobile-nav')).bottom==='0px');
      console.log('Mobile: PASS measured -64px root bounce inset and restoration without changing navigation animation');
      await page.waitForTimeout(1400);
      assert.ok(await mobileBar.evaluate(el=>el.classList.contains('is-visible')),'Navigation remains visible beyond the former 1-second idle delay');
      await page.waitForFunction(()=>!document.querySelector('.mobile-nav')?.classList.contains('is-visible'),null,{timeout:4000});
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).pointerEvents),'none',
        'Navigation automatically hides again when scrolling stops');
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).transitionDuration.split(',')[0]),'0.8s','Only the idle exit animation is slower');
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).transitionDuration.split(',')[1].trim()),'0.75s','Exit opacity fades gradually instead of vanishing early');
      await page.evaluate(()=>{
        const target=document.createElement('div');
        target.style.cssText='position:fixed;left:-100px;top:-100px;width:1px;height:1px';
        target.addEventListener('touchstart',event=>event.stopPropagation());
        target.addEventListener('touchmove',event=>event.stopPropagation());
        document.body.append(target);
        const touchEvent=(type,x,y)=>{
          const event=new Event(type,{bubbles:true,cancelable:true});
          Object.defineProperty(event,'touches',{value:[{clientX:x,clientY:y}]});
          return event;
        };
        target.dispatchEvent(touchEvent('touchstart',20,20));
        target.dispatchEvent(touchEvent('touchmove',20,48));
        target.remove();
      });
      await page.waitForFunction(()=>document.querySelector('.mobile-nav')?.classList.contains('is-visible'));
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).pointerEvents),'auto',
        'A vertical touch gesture still reveals navigation when page components stop event bubbling');
      await page.waitForFunction(()=>!document.querySelector('.mobile-nav')?.classList.contains('is-visible'),null,{timeout:4000});
      await switchMainTab('游戏库');
      await page.locator('.toolbar').waitFor();
      assert.equal(await page.locator('.mobile-nav.is-visible').count(),1,
        'Tapping a tab keeps mobile navigation visible after the route changes');
      await page.waitForTimeout(1700);
      assert.equal(await page.locator('.mobile-nav.is-visible').count(),1,
        'Bottom nav must remain visible during the 2.5-second post-tap grace period');
      await mobileBar.getByRole('button',{name:'游戏库',exact:true}).click();
      await page.waitForTimeout(1700);
      assert.equal(await page.locator('.mobile-nav.is-visible').count(),1,
        'Tapping the current tab restarts the full 2.5-second visibility timer');
      await page.waitForFunction(()=>!document.querySelector('.mobile-nav')?.classList.contains('is-visible'),null,{timeout:4000});
      assert.equal(await mobileBar.evaluate(el=>getComputedStyle(el).pointerEvents),'none',
        'Bottom nav hides again and stops intercepting touches once the grace period expires');
      await switchMainTab('概览');
      await page.locator('[data-overview-section="recent"]').waitFor();
    // Official Xbox App #107C10 drives the site theme and progress.
    // Mythic collector frames remain independently minted #A6F3C8.
    const siteTheme=await page.evaluate(()=>{
      const root=getComputedStyle(document.documentElement);
      const draw=(cls)=>{
        const el=document.createElement('div');el.className=cls;document.body.append(el);
        const style=getComputedStyle(el),result={background:style.backgroundColor,color:style.color};
        el.remove();return result;
      };
      const pill=document.createElement('div');pill.className='filter-pills';
      const btn=document.createElement('button');btn.className='active';pill.append(btn);document.body.append(pill);
      const selected=getComputedStyle(btn).backgroundColor;
      pill.remove();
      const level=[0,1,2,3,4].map(n=>draw('ah-level-'+n).background);
      return {accent:root.getPropertyValue('--accent').trim().toUpperCase(),
        progress:root.getPropertyValue('--progress-mint').trim().toUpperCase(),
        primary:draw('primary'),selected,level};
    });
    assert.equal(siteTheme.accent,'#107C10','The site uses the exact Xbox app icon green');
    assert.equal(siteTheme.progress,'#107C10','Progress matches the sampled official Xbox green');
    assert.equal(siteTheme.primary.background,'rgb(16, 124, 16)','Primary CTAs use Xbox official green');
    assert.equal(siteTheme.primary.color,'rgb(255, 255, 255)','CTA text is white for 5.37:1 contrast on official green');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent-text').trim().toUpperCase()),
      '#62D56B','Small labels use a readable green derived from the official hue');
    assert.equal(await page.locator('.odyssey-marker[data-platform=xbox]').evaluate(el=>getComputedStyle(el).getPropertyValue('--odyssey-color').trim()),'#22c55e','Odyssey uses its dedicated dark Xbox token');
    assert.equal(siteTheme.selected,'rgb(16, 124, 16)','Active filters use Xbox official green');
    assert.deepEqual(siteTheme.level,['rgb(48, 48, 48)','rgb(28, 58, 30)',
      'rgb(28, 87, 31)','rgb(34, 109, 44)','rgb(16, 124, 16)'],
      'Achievement heatmap uses the darker Xbox green intensity scale');
    console.log((mobile?'Mobile':'Desktop')+': PASS official Xbox App green theme and heatmap');

      assert.equal(await page.locator('.mobile-nav.is-visible').count(),1,
        'Tab switching back to overview also preserves navigation for 2.5 seconds');
      console.log('Mobile: PASS four tabs, scroll auto-hide and resettable 2.5-second post-tap navigation visibility');
    }
    // All four root tabs share a title and stationary profile position.
    let profilePosition;
    for(const name of ['概览','游戏库','成就','管理']){
      await page.locator(mobile?'nav.mobile-nav':'aside.sidebar nav').getByRole('button',{name,exact:true}).evaluate(button=>button.click());
      await page.locator('.app-page-heading .page-account .avatar').waitFor();
      await page.evaluate(()=>window.scrollTo(0,0));
      const geometry=await page.locator('.app-page-heading').evaluate(row=>{
        const a=row.querySelector('.avatar').getBoundingClientRect(),h=row.querySelector('h1').getBoundingClientRect(),p=row.querySelector('.page-account').getBoundingClientRect();
        return {x:a.right,y:a.top,headingRight:h.right,profileLeft:p.left};
      });
      if(profilePosition){assert.ok(Math.abs(geometry.x-profilePosition.x)<2&&Math.abs(geometry.y-profilePosition.y)<2,'Profile avatar stays fixed across root tab headings');}
      else profilePosition=geometry;
      assert.ok(geometry.headingRight<=geometry.profileLeft+1,'Page title never overlaps profile');
      assert.equal(await page.locator('main > header,.breadcrumb').count(),0,'Legacy top strip is removed');
      assert.equal(await page.getByRole('button',{name:'锁定档案',exact:true}).count(),0,'Manual lock action is no longer displayed');
    }
    // Bottom/sidebar navigation: heatmap is a first-class third tab; the fourth
    // combines previously separate connection/data and snapshot history screens.
    const navSurface=page.locator(mobile?'nav.mobile-nav':'aside.sidebar nav');
    assert.deepEqual(await navSurface.locator('button').allTextContents(),['概览','游戏库','成就','管理'],
      'Both mobile and desktop have exactly four tabs in their new order');
    await switchMainTab('成就');
    await page.locator('.ah-month-card').first().waitFor();
    assert.ok(page.url().endsWith('#achievements'),'Third tab opens the full heatmap directly');
    assert.equal(await page.evaluate(()=>history.state.depth),0,'Direct Achievements tab selection adds no return entry');
    assert.equal(await page.locator('.ah-full-history').count(),1,'Third tab has full monthly heatmap rather than overview preview');
    assert.equal(await navSurface.locator('button').nth(2).getAttribute(mobile?'aria-current':'class'),mobile?'page':'active');
    assert.equal(await page.locator('.ah-full-history .ah-back').count(),0,'Root heatmap has no return-to-overview button');
    await switchMainTab('概览');
    await page.locator('[data-overview-section="recent"]').waitFor();
    await switchMainTab('管理');
    await page.locator('[data-page="manage"]').waitFor();
    assert.ok(page.url().endsWith('#manage'),'Fourth tab opens combined management screen');
    assert.equal(await navSurface.locator('button').nth(3).getAttribute(mobile?'aria-current':'class'),mobile?'page':'active');
    assert.equal(await page.locator('.manage-section-heading p').count(),0,
      'Management headings no longer duplicate their meaning in explanatory paragraphs');
    assert.equal(await page.locator('#sync-history > .panel > p.muted').count(),0,
      'Sync methodology is not displayed as a permanent paragraph');
    assert.equal(await page.locator('.title-row p').count(),0,
      'Manage heading no longer has a repetitive subtitle');
    assert.deepEqual(await page.locator('.manage-section-heading h2').allTextContents(),['同步历史'],
      'Only sync history retains a separate section heading');
    assert.equal(await page.locator('.visibility-panel').count(),1,'Display management has its own cross-platform entry');
    assert.equal(await page.locator('.manage-page').getByRole('button',{name:'管理展示',exact:true}).count(),1,
      'Display management remains available as a shared entry');
    const fontEntry=page.getByRole('button',{name:'纪念卡字体',exact:true});
    const pairedEntries=async()=>page.locator('.display-management-section').evaluate(el=>{
      const [a,b]=[...el.querySelectorAll('button')].map(n=>n.getBoundingClientRect());
      return Math.abs(a.top-b.top)<1&&a.right<=b.left&&Math.abs(a.width-b.width)<1&&el.scrollWidth<=el.clientWidth+1;
    });
    assert.ok(await pairedEntries());
    const nintendoPair=()=>mobile
      ?page.locator('.nintendo-sync-card .platform-card-mobile .platform-card-footer').evaluate(el=>{
        const a=el.querySelector('.platform-card-action').getBoundingClientRect(),b=el.querySelector('.platform-card-more-trigger').getBoundingClientRect();
        return Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<1&&a.right<=b.left&&b.height>=44&&el.scrollWidth<=el.clientWidth+1;
      })
      :page.locator('.nintendo-sync-card .nintendo-secondary-actions').evaluate(el=>{
        const [a,b]=[...el.querySelectorAll('button')].map(n=>n.getBoundingClientRect());
        return Math.abs(a.top-b.top)<1&&a.right<=b.left&&Math.abs(a.width-b.width)<1&&el.scrollWidth<=el.clientWidth+1;
      });
    assert.ok(await nintendoPair());
    if(mobile){const size=page.viewportSize();await page.setViewportSize({width:320,height:size.height});assert.ok(await pairedEntries());assert.ok(await nintendoPair());await page.setViewportSize(size);}
    assert.equal(await page.locator('link[data-mythic-title-font]').count(),0);
    await page.route(/fonts\.googleapis\.com\/css2\?family=(Cinzel|Libre|Fraunces)/,route=>route.fulfill({contentType:'text/css',body:''}));
    await fontEntry.click();
    const fontDialog=page.getByRole('dialog',{name:'纪念卡字体'});
    await fontDialog.waitFor();
    if(mobile){
      const sheet=await fontDialog.evaluate(el=>{const r=el.getBoundingClientRect(),close=el.querySelector('.dialog-toolbar .close').getBoundingClientRect(),title=el.querySelector('.dialog-toolbar-title').getBoundingClientRect();return {left:r.left,bottom:r.bottom,width:r.width,topRadius:getComputedStyle(el).borderTopLeftRadius,bottomRadius:getComputedStyle(el).borderBottomLeftRadius,titleTop:title.top,closeTop:close.top,titleVisible:title.width>0&&title.height>0,closeVisible:close.width>0&&close.height>0};});
      assert.ok(sheet.left===0&&sheet.width===page.viewportSize().width&&Math.abs(sheet.bottom-page.viewportSize().height)<1&&sheet.topRadius!=='0px'&&sheet.bottomRadius==='0px','Management dialogs use a full-width bottom sheet');
      assert.ok(sheet.titleVisible&&sheet.closeVisible&&Math.abs(sheet.titleTop-sheet.closeTop)<10,'Bottom-sheet title and close action share one header row');
    }
    assert.equal(await fontDialog.locator('button[aria-pressed]').count(),4);
    assert.equal(await fontDialog.getByRole('button',{name:'Playfair Display Black'}).getAttribute('aria-pressed'),'true');
    const fontOptions=[['Cinzel Black','A','Cinzel','900'],['Libre Baskerville Bold','C','Libre Baskerville','700'],['Fraunces 800','D','Fraunces','800'],['Playfair Display Black','B','Playfair Display','900']];
    for(const [label,id,family,weight] of fontOptions){
      const choice=fontDialog.getByRole('button',{name:label,exact:true});
      await choice.click();
      await page.waitForFunction(id=>localStorage.getItem('playlog-mythic-title-font')===id,id);
      assert.equal(await choice.getAttribute('aria-pressed'),'true');
      assert.deepEqual(await page.evaluate(()=>[document.documentElement.style.getPropertyValue('--mythic-title-family'),document.documentElement.style.getPropertyValue('--mythic-title-weight')]),['"'+family+'"',weight]);
    }
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>document.fonts.status),'loaded');
    assert.equal(await page.evaluate(()=>document.fonts.check('900 26px "Playfair Display"','WUCHANG Fallen Feathers Ghost of Yōtei 0123456789')),true);
    await fontDialog.getByRole('button',{name:'关闭详情'}).click();
    await fontDialog.waitFor({state:'detached'});
    for(const removed of ['微软 自动同步','备份与本机导入','统计口径']){
      assert.equal(await page.locator('.manage-page').getByText(removed,{exact:true}).count(),0,
        'Unused management card was removed: '+removed);
    }
    assert.equal(await page.locator('#sync-history .history-sync-mechanism').first().innerText(),mobile?'Xbox · Cloudflare 自动同步':'Cloudflare 自动同步',
      'Xbox snapshot provenance remains visible in the combined history');
    assert.equal(await page.locator('#sync-history .history-row').count(),1,
      'The combined history retains the Xbox snapshot');
    assert.equal(await page.locator('.manage-page .platform-sync-card').count(),4,
      'Xbox, Nintendo, PlayStation and Steam have separate, consistently structured sync cards');
    assert.equal(await page.locator('[data-platform="playstation"]').count(),1);
    assert.equal(await page.locator('.xbox-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
    assert.equal(await page.locator('.xbox-sync-card').getByRole('button',{name:mobile?'刷新封面':'刷新游戏封面'}).count(),1);
    assert.equal(await page.locator('.nintendo-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
    assert.equal(await page.locator('.sync-history-panel').count(),1,'One combined sync history panel replaces the separated platform histories');
    assert.equal(await page.locator('.platform-sync-identity>span,.xbox-sync-card .platform-sync-meta small,.nintendo-sync-card .platform-sync-meta small,.manage-section-heading .eyebrow,.manage-page .psn-report,.sync-history-heading>strong').count(),0,'No redundant captions or debug report');
    assert.doesNotMatch(await page.locator('.manage-page').innerText(),/说明：|非公开接口|独立加密档案|Nintendo Switch 游戏数据|Microsoft Xbox 官方数据|每小时自动检查|已保存游玩记录/);
    assert.equal(await page.locator('.sync-history-row .sync-history-icon[aria-label="Xbox"]').count(),1);
    assert.equal(await page.locator('.sync-history-copy>small:not(.sync-history-warning)').count(),0);
    assert.equal(await page.locator('.manage-action-panel').count(),0,'Legacy shortcut cards are removed');
    const groups=await page.locator('.manage-section').evaluateAll(sections=>sections.map(section=>{const r=section.getBoundingClientRect();return {top:r.top,left:r.left,right:r.right,bottom:r.bottom,width:r.width};}));
    assert.equal(groups.length,6,'Management has four platform cards, a shared display entry and history');
    const diagToggle=page.getByRole('button',{name:/底部导航故障诊断/});
    assert.equal(await diagToggle.getAttribute('aria-pressed'),'true');
    await diagToggle.click();
    assert.equal(await diagToggle.getAttribute('aria-pressed'),'false');
    assert.equal(await page.evaluate(()=>localStorage.getItem('playlog-nav-diagnostics-enabled')),'0');
    await diagToggle.click();
    assert.equal(await diagToggle.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.platform-sync-card').getByRole('button',{name:'管理展示',exact:true}).count(),0);
    if(mobile){
      const originalSize=page.viewportSize();
      for(const width of [320,360,375,390,originalSize.width]){
       await page.setViewportSize({...originalSize,width});
       const rows=await page.locator('.platform-card-mobile:visible').evaluateAll(els=>els.map(el=>{
        const rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
        const name=el.querySelector('.platform-row-name'),meta=el.querySelector('.platform-card-meta');
        return {row:rect(el),nameFits:name.scrollWidth<=name.clientWidth+1,metaFits:meta.scrollWidth<=meta.clientWidth+1,controls:[...el.querySelector('.platform-card-footer').children].map(rect)};
       }));
       assert.equal(rows.length,4);
       assert.ok(rows.every((r,i)=>Math.abs(r.row.x-rows[0].row.x)<1&&Math.abs(r.row.w-rows[0].row.w)<1&&Math.abs(r.row.h-rows[0].row.h)<1&&(!i||r.row.y>=rows[i-1].row.bottom)&&r.nameFits&&r.metaFits),'Four equal, unclipped mobile rows at '+width+': '+JSON.stringify(rows));
       assert.ok(rows.every(r=>r.controls.every((c,i)=>Math.abs(c.x-rows[0].controls[i].x)<1&&Math.abs(c.w-rows[0].controls[i].w)<1)),'All three action columns align at '+width);
      }
      await page.setViewportSize(originalSize);
      assert.ok(await page.locator('.platform-management-list').evaluate(el=>getComputedStyle(el).borderTopWidth==='1px'&&getComputedStyle(el).display==='flex'));
      assert.ok(groups[4].top>=groups[3].bottom&&Math.abs(groups[5].width-groups[4].width)<2,'Shortcuts and history remain full-width below the platform list');
      assert.equal(await page.locator('.platform-card-more-placeholder:visible').count(),2);
      assert.equal(await page.locator('.sync-history-mobile-label').innerText(),'同步历史');
      assert.match(await page.locator('.sync-history-mobile-count').innerText(),/^共 \d+ 次$/);
      assert.equal(await page.locator('.platform-card-mobile:visible').count(),4,'All four compact platform cards are rendered on mobile');
      assert.equal(await page.locator('.platform-card-desktop:visible').count(),0,'Desktop card markup stays hidden on mobile');
      const switchMore=page.locator('.nintendo-sync-card .platform-card-more-trigger');
      await switchMore.click();
      const switchMenu=page.getByRole('menu',{name:'更多操作'});
      assert.deepEqual(await switchMenu.getByRole('menuitem').allTextContents(),['刷新封面','重新连接账号'],'Switch low-frequency actions are grouped in its local popover');
      await page.keyboard.press('Escape');
      await switchMenu.waitFor({state:'detached'});
      const steamMore=page.locator('.steam-sync-card .platform-card-more-trigger');
      await steamMore.click();
      assert.equal(await page.getByRole('menuitem',{name:'刷新封面'}).count(),1,'Steam cover refresh is tucked into its more menu');
      await page.keyboard.press('Escape');
    }else{
      assert.ok(Math.abs(groups[0].top-groups[1].top)<2&&groups[0].right<=groups[1].left,'Xbox and Nintendo sync cards sit side by side');
      assert.ok(Math.abs(groups[0].width-groups[1].width)<2,'Platform sync cards use equal-width columns');
      assert.ok(groups[2].top>=Math.max(groups[0].bottom,groups[1].bottom)&&Math.abs(groups[2].left-groups[0].left)<2&&Math.abs(groups[2].width-groups[0].width)<2,'PlayStation card starts the second row below Xbox and Nintendo');
      assert.ok(Math.abs(groups[3].top-groups[2].top)<2&&groups[2].right<=groups[3].left&&Math.abs(groups[3].width-groups[2].width)<2,'Steam and PlayStation sit side by side');
      assert.ok(groups[4].top>=Math.max(groups[2].bottom,groups[3].bottom)&&Math.abs(groups[4].left-groups[0].left)<2&&Math.abs(groups[4].right-groups[1].right)<2,'Shared display entry spans both columns below the platform cards');
      assert.ok(groups[5].top>=groups[4].bottom&&Math.abs(groups[5].width-groups[4].width)<2,'Sync history spans both columns');
    }
    assert.ok(await page.locator('.platform-sync-card').evaluateAll(cards=>cards.every(card=>card.scrollWidth<=card.clientWidth+1)),'Platform sync cards do not overflow');
    for(const legacy of ['#settings','#history']){
      await page.evaluate(hash=>{location.hash=hash;},legacy);
      await page.locator('[data-page="manage"]').waitFor();
      assert.equal(await navSurface.locator('button').nth(3).getAttribute(mobile?'aria-current':'class'),mobile?'page':'active',
        'Old bookmark '+legacy+' resolves to the new fourth tab');
    }
    await switchMainTab('概览');
    await page.locator('[data-overview-section="recent"]').waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS direct achievement tab, merged management hierarchy, legacy bookmarks and four-tab navigation');
    // Light/dark is an icon-only Overview heading control. Keep the selected
    // visual mode across normal PWA reopening; it never changes Xbox data.
    const themeSwitcher=page.locator('.theme-toggle');
    await themeSwitcher.waitFor();
    assert.equal(await themeSwitcher.locator('svg.lucide-moon').count(),1,
      'Dark mode displays a moon icon');
    const getThemeAppearance=()=>page.evaluate(()=>{
      const bg=(selector)=>getComputedStyle(document.querySelector(selector)).backgroundColor;
      const root=getComputedStyle(document.documentElement);
      const symbol=document.querySelector('.game-cover.completion-frame');
      const heat=document.createElement('span');heat.className='ah-level-2';
      document.body.append(heat);const level=getComputedStyle(heat).backgroundColor;heat.remove();
      return {mode:document.documentElement.dataset.theme,
        page:root.backgroundColor,panel:bg('[data-overview-section="recent"]'),
        title:root.color,progress:bg('.recent-game-progress-track>span'),
        heat:level,collector:symbol?getComputedStyle(symbol).borderTopColor:null,
        status:document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
        statusStyle:document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content'),
        edgeColor:bg('.pwa-top-edge'),
        edgeEvents:getComputedStyle(document.querySelector('.pwa-top-edge')).pointerEvents,
        stored:localStorage.getItem('xbox-playlog-theme-override')};
    });
    const darkAppearance=await getThemeAppearance();
    assert.equal(darkAppearance.mode,'dark','System dark preference applies on startup');
    assert.equal(darkAppearance.page,'rgb(15, 15, 15)');
    assert.equal(darkAppearance.panel,'rgb(24, 24, 24)');
    assert.equal(darkAppearance.status,'#0F0F0F');
    assert.equal(darkAppearance.statusStyle,'default');
    assert.equal(darkAppearance.edgeColor,darkAppearance.page);
    assert.equal(darkAppearance.edgeEvents,'none');
    await page.emulateMedia({colorScheme:'light'});
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
    await page.emulateMedia({colorScheme:'dark'});
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await page.evaluate(()=>{
      document.documentElement.dataset.theme='light';
      window.dispatchEvent(new Event('pageshow'));
    });
    assert.equal((await getThemeAppearance()).mode,'dark');
    await themeSwitcher.click();
    await page.emulateMedia({colorScheme:'light'});
    await page.waitForFunction(()=>localStorage.getItem('xbox-playlog-theme-override')==='system');
    assert.equal((await getThemeAppearance()).mode,'light');
    await page.emulateMedia({colorScheme:'dark'});
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await themeSwitcher.click();
    const lightAppearance=await getThemeAppearance();
    assert.equal(lightAppearance.mode,'light','Sun icon selects light mode');
    assert.equal(lightAppearance.page,'rgb(244, 246, 243)');
    assert.equal(lightAppearance.panel,'rgb(255, 255, 255)');
    assert.equal(lightAppearance.title,'rgb(25, 39, 29)');
    assert.equal(lightAppearance.progress,'rgb(16, 124, 16)',
      'Original Xbox green remains the same in light mode');
    assert.equal(lightAppearance.heat,'rgb(158, 212, 166)');
    assert.equal(darkAppearance.collector,'rgb(45, 140, 98)',
      'Dark mode now uses the same collector green as light mode');
    assert.equal(lightAppearance.collector,'rgb(45, 140, 98)',
      'The light collector frame matches the dark-mode green');
    assert.equal(lightAppearance.status,'#F4F6F3');
    assert.equal(lightAppearance.statusStyle,'default');
    assert.equal(lightAppearance.edgeColor,lightAppearance.page);
    assert.equal(lightAppearance.edgeEvents,'none');
    assert.equal(lightAppearance.stored,'light');
    // Dark-image badges must be recast for light chrome; even with no Dusty
    // fixtures, a mounted sample verifies the real selector and cascade.
    const lightBadgeStyles=await page.evaluate(()=>{
      const wrap=document.createElement('div');
      wrap.innerHTML='<div class="ah-showcase-ranked-art"><span class="ah-showcase-rank">#02</span></div>';
      wrap.style.cssText='position:absolute;left:-9999px;top:0';
      document.body.append(wrap);
      const rare=getComputedStyle(wrap.querySelector('.ah-showcase-rank'));
      const result={rareBackground:rare.backgroundColor,rareText:rare.color};
      wrap.remove();
      return result;
    });
    assert.deepEqual(lightBadgeStyles,{
      rareBackground:'rgb(247, 250, 245)',rareText:'rgb(36, 67, 46)'
    },'Rarity ranking chips use readable light-mode labels');
    // Unlike image-backed daily hero art, the summary's game rows are normal
    // content and must not retain the old charcoal + white copy treatment.
    const lightHeatDay=page.locator('.ah-preview-cell[data-day="2026-10-27"]');
    const lightHeatStyle=()=>lightHeatDay.evaluate(el=>{
      const dot=getComputedStyle(el.querySelector('.ah-dot')),button=getComputedStyle(el);
      return {background:dot.backgroundColor,color:dot.color,filter:button.filter};
    });
    await lightHeatDay.scrollIntoViewIfNeeded();
    const normalHeatStyle=await lightHeatStyle();
    assert.equal(normalHeatStyle.filter,'none');
    if(mobile)await lightHeatDay.tap();
    else{
      await lightHeatDay.hover();
      await page.waitForTimeout(200);
      assert.deepEqual(await lightHeatStyle(),normalHeatStyle,'Light desktop hover must not wash out a heatmap level');
      await lightHeatDay.click();
    }
    const lightDaySheet=page.getByRole('dialog',{name:'2026 年 10 月 27 日 成就摘要'});
    await lightDaySheet.waitFor();
    const lightSheetColors=await lightDaySheet.evaluate(el=>{
      const get=(selector,property)=>getComputedStyle(el.querySelector(selector))[property];
      return {sheet:getComputedStyle(el).backgroundColor,
        backdrop:getComputedStyle(el.parentElement).backgroundColor,
        dateBar:get('.ah-sheet-heading','backgroundColor'),
        dateText:get('.ah-sheet-heading strong','color'),
        row:get('.ah-sheet-game','backgroundColor'),
        name:get('.ah-sheet-game-name','color'),
        sub:get('.ah-sheet-game-sub','color'),
        hours:get('.ah-sheet-game-hours','color'),
        numbers:get('.ah-sheet-game-achievements b','color')};
    });
    assert.deepEqual(lightSheetColors,{
      sheet:'rgb(255, 255, 255)',backdrop:'rgba(27, 42, 30, 0.27)',
      dateBar:'rgba(0, 0, 0, 0)',dateText:'rgb(25, 39, 29)',
      row:'rgb(247, 250, 246)',name:'rgb(24, 53, 35)',
      sub:'rgb(52, 79, 61)',hours:'rgb(52, 79, 61)',numbers:'rgb(24, 53, 35)'
    },'Daily heatmap summary rows and text render in light mode');
    await page.keyboard.press('Escape');
    await lightDaySheet.waitFor({state:'hidden'});
    await page.waitForTimeout(200);
    assert.deepEqual(await lightHeatStyle(),normalHeatStyle,'After dismissing a day summary, its heatmap dot keeps exactly the original color and brightness');
    // Check the real hover state even on touch browsers with sticky :hover.
    // CDP forces only the pseudo-class, not CSS or application state.
    const hoverSession=await context.newCDPSession(page);
    try{
      await hoverSession.send('DOM.enable');await hoverSession.send('CSS.enable');
      const {root}=await hoverSession.send('DOM.getDocument');
      const {nodeId}=await hoverSession.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.ah-preview-cell[data-day="2026-10-27"]'});
      assert.ok(nodeId);
      await hoverSession.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});
      await page.waitForTimeout(200);
      assert.deepEqual(await lightHeatStyle(),normalHeatStyle,'Even retained hover cannot whiten a light heatmap date');
      await hoverSession.send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});
    }finally{await hoverSession.detach();}
    await switchMainTab('成就');
    const lightYearNav=await page.locator('.ah-year-jump').evaluate(el=>({
      color:getComputedStyle(el).backgroundColor,border:getComputedStyle(el).borderTopColor
    }));
    assert.equal(lightYearNav.color,'rgba(248, 250, 247, 0.94)',
      'Sticky heatmap year toolbar must not stay dark over the light calendar');
    await switchMainTab('概览');

    // Regression: the game's details must not sit inside a black modal scrim
    // and the light-mode collectible has its own ivory/gold background.
    await page.locator('.recent-game-card').first().click();
    const lightGameDialog=page.getByRole('dialog',{name:'Test Game 0 · 游戏详情'});
    await lightGameDialog.waitFor();
    const dialogColors=await lightGameDialog.evaluate(el=>{
      const read=sel=>getComputedStyle(sel).backgroundColor;
      return {dialog:read(el),
        backdrop:read(el.closest('.modal-backdrop')),
        toolbar:el.querySelector('.dialog-toolbar')?read(el.querySelector('.dialog-toolbar')):null,
        achievement:read(el.querySelector('.achievement')),
        text:getComputedStyle(el).color};
    });
    assert.deepEqual(dialogColors,{
      dialog:'rgb(255, 255, 255)',backdrop:'rgb(255, 255, 255)',
      toolbar:null,achievement:'rgb(251, 252, 250)',
      text:'rgb(25, 39, 29)'
    },'Game detail modal, background and achievement rows all use the light scheme');
    await page.keyboard.press('Escape');
    await page.locator('[data-overview-section="recent"]').waitFor();
    await switchMainTab('游戏库');
    await page.getByRole('button',{name:'打开Mythic纪念墙'}).click();
    const lightGallery=page.getByRole('region',{name:'Mythic纪念墙展示柜'});
    await lightGallery.waitFor();
    assert.equal(await lightGallery.locator('.mythic-showcase-hero p').count(),0,
      'Mythic collection no longer displays inspirational filler');
    assert.equal(await lightGallery.locator('.mythic-showcase-toolbar .mythic-showcase-label').count(),0,
      'Mythic cabinet removes the duplicated private-collection English label');
    assert.equal(await lightGallery.locator('.mythic-showcase-eyebrow').count(),0,
      'Mythic cabinet removes THE MYTHIC COLLECTION eyebrow');
    assert.equal(await lightGallery.locator('.mythic-showcase-counter small').count(),0,
      'The collectible count has no redundant subtitle');
    const galleryMetaAlignment=await lightGallery.locator('.mythic-showcase-meta').first().evaluate(el=>({
      title:getComputedStyle(el.querySelector('.mythic-showcase-meta-title')).textAlign,
      date:getComputedStyle(el.querySelector('.mythic-showcase-meta-date')).textAlign
    }));
    assert.deepEqual(galleryMetaAlignment,{title:'center',date:'center'},
      'Game names and Mythic dates below each card are centered');
    assert.equal(await lightGallery.locator('.mythic-showcase-bottom').count(),0,
      'Empty bottom motto no longer occupies vertical space');
    assert.equal(await lightGallery.locator('.mythic-showcase-section-heading>span').count(),0,
      'Cabinet sorting and enlargement are not repeated in helper copy');
    const galleryColors=await lightGallery.evaluate(el=>{
      const css=sel=>getComputedStyle(el.querySelector(sel));
      return {backdrop:getComputedStyle(el).backgroundImage,
        surface:css('.mythic-showcase-seat').backgroundImage,
        poster:css('.mythic-showcase-poster').backgroundImage,
        label:css('.mythic-showcase-meta-title').color,
        name:css('.mythic-showcase-game-name').color,
        badge:css('.mythic-showcase-emblem').backgroundColor};
    });
    assert.ok(galleryColors.backdrop.includes('rgb(250, 248, 242)') &&
      galleryColors.surface.includes('rgba(255, 255, 255, 0.88)') &&
      galleryColors.poster.includes('rgb(218, 214, 190)'),
      'Light Mythic gallery has ivory backdrop and warm collectible seats');
    assert.equal(galleryColors.label,'rgb(48, 47, 37)',
      'Gallery labels use readable dark ink rather than the dark theme white');
    assert.equal(galleryColors.name,'rgb(59, 49, 35)',
      'The miniature itself has dark text on a light parchment background');
    assert.equal(galleryColors.badge,'rgba(0, 0, 0, 0)',
      'Mythic medallion still reveals the game artwork through its center');
    await lightGallery.getByRole('button',{name:'放大 Test Game 0 纪念卡'}).click();
    const lightWall=page.getByRole('dialog',{name:'Mythic纪念墙'});
    await lightWall.waitFor();
    assert.equal(await lightWall.locator('.mythic-wall-eyebrow').count(),0,
      'Mythic cards never display YOUR MYTHIC LEGACY');
    assert.equal(await lightWall.locator('.mythic-wall-controls').count(),0,
      'The gallery poster has no visible arrow or swipe-hint footer');
    assert.equal(await lightWall.locator('.mythic-wall-bottom-spacer').count(),1,
      'The gallery poster keeps its reserved footer geometry without visible controls');
    const mythicCloseShape=await lightWall.locator('.mythic-wall-close').evaluate(el=>{
      const b=el.getBoundingClientRect(),theme=document.querySelector('.theme-toggle').getBoundingClientRect();
      return {width:b.width,height:b.height,themeWidth:theme.width,themeHeight:theme.height,
        radius:getComputedStyle(el).borderRadius,minHeight:getComputedStyle(el).minHeight};
    });
    assert.ok(Math.abs(mythicCloseShape.width-mythicCloseShape.height)<.5&&
      Math.abs(mythicCloseShape.themeWidth-mythicCloseShape.themeHeight)<.5&&
      mythicCloseShape.radius==='50%'&&mythicCloseShape.minHeight===mythicCloseShape.height+'px',
      'Mythic close and compact library theme controls remain circular');
    const posterColors=await lightWall.evaluate(el=>{
      const card=el.querySelector('.mythic-poster.is-active');
      return {wall:getComputedStyle(el).backgroundImage,
        paper:getComputedStyle(card).backgroundImage,
        frame:!!card.querySelector('.mythic-poster-ornament'),
        badge:getComputedStyle(card.querySelector('.mythic-poster-emblem')).backgroundColor,
        heading:getComputedStyle(card.querySelector('.mythic-poster-title')).color,
        headingGradient:getComputedStyle(card.querySelector('.mythic-poster-title')).backgroundImage,
        headingFill:getComputedStyle(card.querySelector('.mythic-poster-title')).webkitTextFillColor,
        captionBackground:getComputedStyle(card.querySelector('.mythic-poster-caption')).backgroundColor,
        captionBorder:getComputedStyle(card.querySelector('.mythic-poster-caption')).borderBottomWidth,
        shade:getComputedStyle(card.querySelector('.mythic-poster-backdrop-shade')).backgroundImage};
    });
    assert.ok(posterColors.wall.includes('rgb(255, 253, 247)') &&
      posterColors.paper.includes('rgb(218, 210, 183)') &&
      posterColors.shade.includes('rgb(244, 235, 217)'),
      'Full-size Mythic poster uses the light parchment artwork treatment');
    assert.equal(posterColors.heading,'rgba(0, 0, 0, 0)');
    assert.ok(posterColors.headingGradient.includes('linear-gradient')&&
      posterColors.headingFill==='rgba(0, 0, 0, 0)',
      'Light-theme Mythic title uses gradient-clipped bronze lettering, not solid ink');
    assert.equal(posterColors.captionBackground,'rgba(0, 0, 0, 0)',
      'MYTHIC NO. caption must not inherit the main header light background');
    assert.equal(posterColors.captionBorder,'0px',
      'The collectible serial-number row has no page-header divider');
    assert.equal(posterColors.badge,'rgba(0, 0, 0, 0)');
    assert.equal(posterColors.frame,true,
      'Existing original frame and Mythic badge decoration remain intact');
    await lightWall.getByRole('button',{name:'返回展示柜'}).click();
    await lightGallery.getByRole('button',{name:'返回游戏库'}).click();
    await switchMainTab('概览');
    await page.locator('.theme-toggle').waitFor();

    const moon=page.locator('.theme-toggle');
    assert.equal(await moon.locator('svg.lucide-sun').count(),1,
      'Light mode displays a moon icon to switch back');
    const toggleBounds=await page.locator('.title-row').evaluate(row=>{
      const head=row.querySelector('.page-heading-actions h1').getBoundingClientRect();
      const icon=row.querySelector('.theme-toggle').getBoundingClientRect();
      return {headingRight:head.right,iconLeft:icon.left,iconRight:icon.right,rowRight:row.getBoundingClientRect().right};
    });
    assert.ok(toggleBounds.iconLeft>=toggleBounds.headingRight,
      'Theme icon is immediately after the Overview title');
    assert.ok(toggleBounds.iconRight<=toggleBounds.rowRight,'Theme icon remains inside the title row');
    assert.equal(await page.locator('.overview-refresh').count(),0,'Light Overview has no manual sync button');
    assert.equal((await getThemeAppearance()).stored,'light','Manual override retained before reload');
    // The first browser paint also respects localStorage before React starts.
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light',
      'Persisted light theme applies before unlocking on a subsequent launch '+await page.evaluate(()=>[localStorage.getItem('xbox-playlog-theme-override'),matchMedia('(prefers-color-scheme: light)').matches,document.scripts[0]?.textContent.slice(0,140)]));
    assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#F4F6F3');
    if(await page.locator('input[type="password"]').count()){
      await page.getByRole('checkbox',{name:'在此设备记住我（30天）',exact:true}).uncheck();
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
    }
    await page.locator('.app-page-heading').first().waitFor();
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.locator('.theme-toggle').waitFor();
    await page.locator('.theme-toggle').click();
    const backToDark=await getThemeAppearance();
    assert.equal(backToDark.mode,'dark');
    assert.equal(backToDark.page,darkAppearance.page);
    assert.equal(backToDark.panel,darkAppearance.panel);
    assert.equal(backToDark.progress,darkAppearance.progress);
    assert.equal(backToDark.collector,darkAppearance.collector);
    assert.equal(backToDark.stored,'system');
    assert.equal(await page.locator('.theme-toggle svg.lucide-moon').count(),1);
    const tabTitles=[['概览','我的游戏档案'],['游戏库','全部游戏'],['成就','成就热力图'],['管理','管理中心']];
    const headingGaps=[];
    for(const [tabName,title] of tabTitles){
      await switchMainTab(tabName);
      const heading=page.locator('.app-page-heading');
      await heading.getByRole('heading',{name:title,exact:true}).waitFor();
      assert.equal(await heading.locator('.theme-toggle').count(),1,tabName+' tab has its own theme control');
      const geometry=await heading.evaluate(row=>{
        const actions=row.querySelector('.page-heading-actions'),title=actions.querySelector('h1'),toggle=actions.querySelector('.theme-toggle');
        const a=title.getBoundingClientRect(),b=toggle.getBoundingClientRect();
        return {gap:getComputedStyle(actions).columnGap,titleRight:a.right,toggleLeft:b.left,toggleRight:b.right,rowRight:row.getBoundingClientRect().right};
      });
      assert.ok(geometry.toggleLeft>=geometry.titleRight,tabName+' theme control follows its title');
      assert.ok(geometry.toggleRight<=geometry.rowRight,tabName+' theme control stays within the heading');
      if(tabName!=='游戏库')headingGaps.push(geometry.gap);
    }
    assert.equal(new Set(headingGaps).size,1,'Unchanged top-level tabs retain identical title-to-theme spacing');
    await switchMainTab('游戏库');
    await page.locator('.theme-toggle').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light','Theme can be changed from the Library tab');
    await switchMainTab('管理');
    await page.locator('.theme-toggle').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','Theme can be changed from the Manage tab');
    await switchMainTab('概览');
    console.log((mobile?'Mobile':'Desktop')+': PASS matching light/dark controls beside all four tab titles, cross-tab switching and persisted launch');
    const recent=page.locator('[data-overview-section="recent"]');
    assert.equal(await recent.locator('.recent-game-card').count(),10,'Overview renders ten latest games in one horizontal rail');
    assert.equal(await recent.locator('.game-card').count(),0,'Recent games are not the old multi-line list');
    assert.equal(await recent.locator('.recent-game-card').first().locator('.recent-game-title').innerText(),'Test Game 0');
    assert.equal(await recent.locator('.recent-game-card').first().locator('.recent-game-progress strong').innerText(),'50%',
      'Combined base + DLC progress displays 2 / 4 = 50%, not base-only Mythic 100%');
    assert.equal(await recent.locator('.recent-game-card').first().locator('.recent-game-progress-track').getAttribute('aria-valuenow'),'50');
    assert.equal(await recent.locator('.recent-game-progress-track>span').first().evaluate(el=>getComputedStyle(el).backgroundColor),
      'rgb(16, 124, 16)','Overview recent-game progress matches official Xbox green');
    assert.equal((await recent.locator('.recent-game-card').first().locator('.recent-game-hours').innerText()).trim(),'累计游玩 1 h',
      'Lifetime hours appear on their own line beneath the title');
    assert.equal(await recent.locator('.recent-game-card .recent-game-hours').count(),10,
      'Every recent game, including unmeasured ones, keeps a separate hours row');
    assert.equal(await recent.locator('.recent-game-progress .recent-game-hours').count(),0,
      'No hours label is allowed to shorten the achievement progress bar');
    const recentGeometry=await recent.locator('.recent-game-card').first().evaluate(card=>{
      const box=(selector)=>card.querySelector(selector).getBoundingClientRect();
      const title=box('.recent-game-title'),hours=box('.recent-game-hours');
      const progress=box('.recent-game-progress'),track=box('.recent-game-progress-track');
      const percent=box('.recent-game-progress strong');
      return {titleBottom:title.bottom,hoursTop:hours.top,hoursBottom:hours.bottom,
        progressTop:progress.top,trackRatio:track.width/progress.width,
        trackRight:track.right,percentLeft:percent.left,
        progressWidth:progress.width,cardWidth:card.clientWidth};
    });
    assert.ok(recentGeometry.titleBottom<=recentGeometry.hoursTop&&recentGeometry.hoursBottom<=recentGeometry.progressTop,
      'Title, cumulative hours and progress are three distinct vertically ordered rows');
    assert.ok(recentGeometry.trackRatio>.55,
      'Progress bar recovers at least 55% of its dedicated row on both mobile and desktop');
    assert.ok(recentGeometry.trackRight<=recentGeometry.percentLeft,
      'Percentage sits to the right of the full progress track');
    assert.equal(await recent.locator('.recent-game-card').first().locator('.recent-game-progress').evaluate(el=>getComputedStyle(el).display),'flex',
      'Completion percentage and progress track share a row');
    assert.equal(await recent.locator('.recent-games-rail').evaluate(el=>getComputedStyle(el).overflowX),'auto',
      'Recent games scroll as one cover-first horizontal row');
    assert.equal(await page.locator('.overview-refresh').count(),0,'Dark Overview has no manual sync button');
    const statsBeforeHiding=await page.locator('.stats').innerText();
    assert.equal(await page.locator('.stats [data-overview-total]').count(),2);
    assert.equal(await page.locator('.stats .odyssey-corner').count(),0);
    assert.equal(await page.locator('.stats .odyssey-heading').innerText(),'游戏生涯星盘');
    assert.equal(await page.locator('.stats .odyssey-heading h2 + svg').count(),1);
    const headingStyles=await page.locator('.stats .odyssey-heading h2,.dusty-preview .overview-section-heading h2').evaluateAll(els=>els.map(el=>{const s=getComputedStyle(el);return [s.fontSize,s.fontWeight,s.lineHeight,el.getBoundingClientRect().left];}));
    assert.equal(headingStyles.length,2);
    assert.deepEqual(headingStyles[0],headingStyles[1],'Odyssey heading matches the dusty card typography and left axis');
    await page.locator('.stats .odyssey-marker[data-platform=xbox]').click();
    await page.locator('.stats .odyssey-honor .mythic-badge-art img.is-ready').waitFor();
    await page.locator('.stats .odyssey-center').click();
    assert.equal(await page.locator('.stats').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    assert.equal(await page.locator('.stats .stat-note').count(),0,
      'Metric cards no longer display bottom helper notes');
    assert.equal(await page.locator('.overview-moment').count(),0,
      'Entire since-last-sync playtime panel has been removed');
    assert.equal(await page.locator('.title-row p').count(),0,
      'Overview page title has no explanatory paragraph');
    assert.equal(await page.locator('.ah-showcase-heading p').count(),0,
      'Rare, longest-gap and dusty preview headings show no helper subtitles');
    assert.equal(await page.locator('.title-row .eyebrow').count(),0,
      'Marketing eyebrow above the Overview heading is removed');
    assert.equal(await page.locator('.brand small').count(),0,
      'Brand uses GameTime without the redundant English tagline');
    assert.equal(await page.locator('.nav-caption,.side-bottom').count(),0,
      'Sidebar no longer repeats personal archive descriptions');
    assert.ok(!(await page.locator('footer').innerText()).includes('只属于你的游戏旅程'),
      'Footer no longer adds a personal-journey slogan');
    assert.deepEqual(await page.locator('[data-overview-section]').evaluateAll(els=>els.map(el=>el.dataset.overviewSection)),['recent','heatmap','showcases','dusty','stats']);
    assert.equal(await page.locator('.dusty-preview').count(),1,'Dusty preview belongs after achievements-gap showcase');
    assert.equal(await page.locator('.dusty-preview .dust-card').count(),0,'Non-Xbox fixtures must not invent official missing-visibility games');
    const overviewHeadings=page.locator('.overview-section-heading:has(.overview-module-link)');
    assert.equal(await overviewHeadings.count(),5,'All five navigable Overview modules share one heading component');
    assert.deepEqual(await overviewHeadings.evaluateAll(els=>els.map(el=>[
      el.querySelector('h2')?.textContent?.trim(),
      el.querySelector('.overview-section-badge')?.textContent?.trim()
    ])),[
      ['最近游玩','10'],['成就热力图','最近 30 天'],['稀有成就展柜','TOP 100'],
      ['间隔最久成就','TOP 100'],['吃灰游戏','TOP 5']
    ],'Overview module headings use a single title-and-neutral-badge hierarchy');
    const overviewHeadingStyle=await overviewHeadings.first().evaluate(el=>{
      const title=el.querySelector('h2'),badge=el.querySelector('.overview-section-badge'),arrow=el.querySelector('.overview-module-link svg');
      return {titleSize:getComputedStyle(title).fontSize,titleWeight:getComputedStyle(title).fontWeight,
        titleLineHeight:getComputedStyle(title).lineHeight,badgeHeight:badge.getBoundingClientRect().height,
        badgeSize:getComputedStyle(badge).fontSize,badgeRadius:getComputedStyle(badge).borderRadius,
        arrowSize:arrow.getBoundingClientRect().width};
    });
    assert.deepEqual(overviewHeadingStyle,{titleSize:'18px',titleWeight:'700',titleLineHeight:'24px',
      badgeHeight:22,badgeSize:'12px',badgeRadius:'9999px',arrowSize:18},
      'Shared Overview typography, capsule and arrow dimensions are consistent');
    assert.equal(await page.locator('.ah-showcase-trophy,.ah-gap-icon,.dusty-section-icon').count(),0,
      'Overview cabinet and dusty headings have no leading icon containers');
    assert.equal(await page.locator('.ah-preview-heading small').count(),0,
      'The heatmap no longer repeats a second-line date-range subtitle');
    assert.equal(await page.locator('.ah-month-played-title svg').count(),0,
      'The monthly played subheading has no leading gamepad icon');
    assert.equal(await page.locator('.ah-month-played-title .overview-section-badge').innerText(),'1 款',
      'Monthly played count uses the same neutral capsule');
    const overviewAxes=await page.evaluate(()=>{
      const left=selector=>document.querySelector(selector)?.getBoundingClientRect().left??null;
      return {
        recent:Math.abs(left('[data-overview-section="recent"] .overview-section-heading-main')-left('[data-overview-section="recent"] .recent-game-card')),
        heatmap:Math.abs(left('[data-overview-section="heatmap"] .overview-section-heading-main')-left('[data-overview-section="heatmap"] .ah-preview-grid')),
        rare:Math.abs(left('[data-achievement-showcase="preview"] .overview-section-heading-main')-left('[data-achievement-showcase="preview"] .ah-showcase-rail')),
        gap:Math.abs(left('[data-achievement-gap="preview"] .overview-section-heading-main')-left('[data-achievement-gap="preview"] .ah-gap-rail'))
      };
    });
    assert.ok(Object.values(overviewAxes).every(value=>value!==null&&value<=1.5),
      'Recent, heatmap and achievement rails align with their module heading left axis: '+JSON.stringify(overviewAxes));

    assert.equal(await page.locator('.ah-preview-grid .ah-preview-cell').count(),30,'Overview shows only 30 days');
    assert.equal(await page.locator('.ah-preview-weekdays span').count(),7,'Overview has explicit Monday-Sunday weekday labels');
    assert.equal(await page.locator('.ah-preview-axis').count(),0,'Overview omits explanatory direction text');
    assert.equal(await page.locator('[data-overview-section="heatmap"] .ah-month-played').count(),1,
      'Overview heatmap has the monthly played section beneath its calendar');
    assert.equal((await page.locator('[data-overview-section="heatmap"] .ah-month-played-title').innerText()).replace(/\s+/g,' ').trim(),'本月在玩 1 款',
      'November shows only the one game with a recorded positive playtime increase');
    const previewDot=await page.locator('.ah-preview-cell .ah-dot').first().evaluate(el=>{
      const button=el.parentElement.getBoundingClientRect(),dot=el.getBoundingClientRect();
      return {ratio:dot.width/dot.height,relative:dot.width/button.width,radius:getComputedStyle(el).borderRadius};
    });
    assert.ok(Math.abs(previewDot.ratio-1)<.04&&previewDot.relative<.69&&previewDot.relative>.6,'Circular heatmap dots are slightly smaller than tap targets');
    assert.equal(previewDot.radius,'50%','Overview heatmap dots are circular');
    const previewDates=await page.locator('.ah-preview-cell').evaluateAll(els=>els.map(el=>({day:el.dataset.day,date:el.querySelector('.ah-dot')?.textContent?.trim()})));
    assert.equal(previewDates.length,30,'Every recent activity date has its own circle');
    assert.ok(previewDates.every(({day,date})=>date===String(Number(day.slice(-2)))),'Recent activity circles show day-of-month numbers');
    const weightedPreview=await page.locator('.ah-preview-cell[data-day^="2026-11-"]').evaluateAll(els=>els.map(el=>({day:el.dataset.day,source:el.dataset.heatSource,level:[...el.querySelector('.ah-dot').classList].find(x=>x.startsWith('ah-level-')),score:el.dataset.heatScore,minutes:el.dataset.heatMinutes})));
    assert.deepEqual(weightedPreview.filter(x=>['2026-11-07','2026-11-08','2026-11-09'].includes(x.day)),[
      {day:'2026-11-07',source:'playtime-only',level:'ah-level-2',score:'0.3333',minutes:'60'},
      {day:'2026-11-08',source:'playtime-only',level:'ah-level-4',score:'1.0000',minutes:'180'},
      {day:'2026-11-09',source:'playtime-only',level:'ah-level-1',score:'0.1667',minutes:'30'}
    ],'Overview heatmap uses daily measured playtime for dates after November 7');
    const legacyPreview=await page.locator('.ah-preview-cell[data-day="2026-11-01"]').evaluate(el=>({source:el.dataset.heatSource,level:[...el.querySelector('.ah-dot').classList].find(x=>x.startsWith('ah-level-'))}));
    assert.deepEqual(legacyPreview,{source:'legacy',level:'ah-level-1'},'Dates before November 7 keep their original achievement-only color');
    const previewSquare=await page.locator('.ah-preview-cell').first().evaluate(el=>{
      const r=el.getBoundingClientRect();return r.width/r.height;
    });
    assert.ok(Math.abs(previewSquare-1)<.04,'Recent 30-day preview tiles are square');
    await page.locator('.ah-preview-cell[data-day="2026-10-27"]').click();
    const overviewSheet=page.getByRole('dialog',{name:'2026 年 10 月 27 日 成就摘要'});
    await overviewSheet.waitFor();
    const placement=await overviewSheet.evaluate(el=>{
      const games=el.querySelector('.ah-sheet-games').getBoundingClientRect();
      const summary=el.querySelector('.ah-day-recap').getBoundingClientRect();
      const art=el.querySelector('.ah-sheet-game-cover').getBoundingClientRect();
      const shell=el.getBoundingClientRect();
      return {summaryBottom:summary.bottom,gamesTop:games.top,artWidth:art.width,
       overflows:el.scrollWidth>el.clientWidth+1,viewHeight:shell.height,
       summaryMetrics:el.querySelectorAll('.ah-day-recap-stat').length};
    });
    assert.ok(placement.summaryBottom<placement.gamesTop,'Photo activity recap precedes the game rows');
    assert.ok(placement.artWidth>=49,'Game cover artwork has a prominent square thumbnail');
    assert.equal(placement.summaryMetrics,3,'Daily summary has achievements, hours, and games');
    assert.equal(placement.overflows,false,'Redesigned day sheet does not overflow narrow screens');
    assert.equal(await overviewSheet.locator('.ah-sheet-game-count').count(),3,
      'Game list keeps the first three compact tappable cards');
    assert.ok((await overviewSheet.locator('.ah-sheet-game-count').first().innerText()).includes('— 小时'),
      'An old day must show unknown time, not invent 0 hours');
    assert.equal(await overviewSheet.locator('.ah-day-recap-stat').nth(1).locator('strong').innerText(),'—',
      'No trustworthy playtime samples means no fictitious daily total');
    assert.equal(await overviewSheet.locator('.ah-day-recap').getAttribute('data-hero-game-id'),'101',
      'Largest daily achievement count selects the first stable game on a tie');
    const recapHero=await overviewSheet.locator('.ah-day-recap').evaluate(el=>{
      const img=el.querySelector('.ah-day-recap-backdrop img');
      const styles=img&&getComputedStyle(img);
      const veil=getComputedStyle(el,'::before').backgroundImage;
      const veilAlphas=(veil.match(/rgba?\([^)]+\)/g)||[]).map(value=>Number(value.replace(')','').split(',').at(-1)));
      return {src:img?.getAttribute('src'),brightness:styles?.filter,
        veilAlphas,shadow:getComputedStyle(el.querySelector('.ah-day-recap-content')).textShadow,
        overflow:getComputedStyle(el).overflow};
    });
    assert.ok(recapHero.src?.endsWith('/landscape.svg'),'Day recap uses the same cached detail hero art');
    assert.ok(recapHero.brightness?.includes('brightness(0.92)')&&recapHero.brightness.includes('blur(1.25px)'),
      "Winning game cover stays legible at 92% brightness with only slight blur");
    assert.ok(recapHero.veilAlphas.length>=2&&Math.max(...recapHero.veilAlphas)<=.5,
      'Atmospheric overlay stays <=50% opacity, not the previous nearly opaque 68-83%');
    assert.ok(recapHero.shadow&&recapHero.shadow!=='none',
      'Metric labels stay readable with a dark text shadow over brighter art');
    assert.equal(recapHero.overflow,'hidden','Background image stays inside the rounded recap card');
    assert.equal(await page.locator('.ah-day-detail .ah-sheet-game-hours').count(),0,
      'Full achievement detail does not inherit summary sheet metrics');
    const headerGeometry=await overviewSheet.evaluate(el=>{
      const header=el.querySelector('.ah-sheet-heading'),date=header.querySelector('strong');
      const arrows=[...header.querySelectorAll('.ah-sheet-date-arrow')];
      const bounds=x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
      return {date:bounds(date),arrows:arrows.map(bounds),extraButtons:header.querySelectorAll('button').length,closeButtons:el.querySelectorAll('.ah-sheet-close').length,subtitle:el.textContent.includes('当天解锁记录'),visibleLabels:arrows.map(x=>x.textContent.trim())};
    });
    assert.equal(headerGeometry.subtitle,false,'No redundant unlock subtitle');
    assert.equal(headerGeometry.closeButtons,0,'Sheet has no X; close through backdrop');
    assert.equal(headerGeometry.extraButtons,2,'Only previous and next controls in the header');
    assert.deepEqual(headerGeometry.visibleLabels,['',''],'Date controls use icons without text');
    assert.ok(headerGeometry.arrows[0].right<=headerGeometry.date.x&&headerGeometry.date.right<=headerGeometry.arrows[1].x,'Date is between previous and next icons');
    assert.ok(Math.abs(headerGeometry.arrows[0].y-headerGeometry.arrows[1].y)<2&&Math.abs(headerGeometry.date.y-headerGeometry.arrows[0].y)<14,'Date and arrows share one horizontal row');
    if(mobile){
      const rect=await overviewSheet.boundingBox();
      assert.ok(rect&&rect.y>70&&rect.y<650,'Home preview remains a bottom-anchored mobile sheet despite richer content');
    }
    await overviewSheet.getByRole('button',{name:/前一天 2026 年 10 月 26 日/}).click();
    await page.getByRole('dialog',{name:'2026 年 10 月 26 日 成就摘要'}).waitFor();
    assert.ok((await page.getByRole('dialog',{name:'2026 年 10 月 26 日 成就摘要'}).innerText()).includes('0'));
    await page.getByRole('dialog',{name:'2026 年 10 月 26 日 成就摘要'}).getByRole('button',{name:/后一天 2026 年 10 月 27 日/}).click();
    await overviewSheet.waitFor();
    await page.locator('.ah-sheet-backdrop').click({position:{x:10,y:10}});
    await overviewSheet.waitFor({state:'hidden'});
    // Both TOP100 galleries and the dusty games preview sit between Recent Games and summary statistics.
    const overviewOrder=await page.locator('[data-overview-section]').evaluateAll(els=>els.map(el=>el.dataset.overviewSection));
    assert.deepEqual(overviewOrder,['recent','heatmap','showcases','dusty','stats'],
      'Overview starts with recent games, followed by heatmap, galleries and statistics');
    assert.equal(await page.locator('.ah-home-showcases > .ah-showcase').count(),2,
      'Overview contains exactly two achievement cabinets');
    assert.equal(await page.locator('[data-achievement-showcase="preview"] .ah-showcase-tile').count(),24,'Showcase previews each eligible earned achievement in one horizontal rail');
    assert.equal(await page.locator('[data-achievement-showcase="preview"] .ah-showcase-rarity-value').count(),24,
      'Every rare achievement thumbnail includes its global unlock percentage beneath the picture');
    assert.equal((await page.locator('.ah-showcase-rarity-value').first().innerText()).trim(),'0%',
      'Rarest visible achievement displays 0% unlock rate');
    const rareTiles=page.locator('[data-achievement-showcase="preview"] .ah-showcase-tile');
    assert.equal(await rareTiles.locator('.ah-showcase-name').count(),24,
      'Every rare achievement has a visible name below its artwork');
    assert.equal(await rareTiles.locator('.ah-showcase-unlock-time').count(),24,
      'Every rare achievement shows its unlock time on a separate third row');
    assert.equal(await rareTiles.first().locator('.ah-showcase-name').innerText(),'Achievement 0');
    assert.equal(await rareTiles.first().locator('time').innerText(),'2026.11.01 20:24',
      'Unlock time is rendered in Beijing time');
    assert.equal(await rareTiles.first().locator('time').getAttribute('datetime'),'2026-11-01T12:24:00.000Z');
    const rarePreviewLayout=await rareTiles.first().evaluate(el=>{
      const art=el.querySelector('.ah-showcase-art').getBoundingClientRect();
      const rarity=el.querySelector('.ah-showcase-rarity-value').getBoundingClientRect();
      const name=el.querySelector('.ah-showcase-name');
      const label=name.getBoundingClientRect();
      const time=el.querySelector('.ah-showcase-unlock-time');
      const date=time.getBoundingClientRect();
      const tile=el.getBoundingClientRect();
      const centered=box=>Math.abs(box.x+box.width/2-(tile.x+tile.width/2))<2;
      return {
        cardWidth:tile.width,
        imageHeight:art.height,
        artCentered:centered(art),
        rarityCentered:centered(rarity),
        labelCentered:centered(label)&&getComputedStyle(name).textAlign==='center',
        dateCentered:centered(date)&&getComputedStyle(time).textAlign==='center',
        threeRows:art.bottom<rarity.top&&rarity.bottom<=label.top&&label.bottom<=date.top,
        noOverflow:el.scrollWidth<=el.clientWidth+1
      };
    });
    assert.ok(rarePreviewLayout.artCentered&&rarePreviewLayout.rarityCentered&&
      rarePreviewLayout.labelCentered&&rarePreviewLayout.dateCentered&&
      rarePreviewLayout.threeRows&&rarePreviewLayout.noOverflow,
      'Artwork and all three caption rows are centered, with rarity first, name second, date third');
    assert.equal(rarePreviewLayout.cardWidth,mobile?156:164,'Rare preview uses compact card widths');
    assert.ok(Math.abs(rarePreviewLayout.imageHeight-(mobile?72:88))<1,
      'Rare showcase image height matches the original smaller size');
    const longRareName=rareTiles.locator('.ah-showcase-name').filter({hasText:'Very long achievement name'}).first();
    assert.ok(await longRareName.evaluate(el=>el.scrollWidth>el.clientWidth&&getComputedStyle(el).textOverflow==='ellipsis'),
      'Long achievement names are truncated, never forcing wider tiles');
    assert.equal(await page.locator('[data-achievement-showcase="preview"] .overview-section-badge').innerText(),'TOP 100',
      'Rarity display shows the expanded TOP 100 capacity');
    assert.equal(await page.locator('[data-achievement-showcase="preview"] .ah-showcase-foot').locator('span').count(),0,
      'Rarity showcase footer has no redundant explanation');
    if(mobile){
      assert.equal(await page.locator('[data-achievement-showcase="preview"] .ah-showcase-foot').evaluate(el=>getComputedStyle(el).display),'none',
        'Mobile rarity gallery hides redundant pagination buttons');
    }else{
      assert.ok(['flex-end','flow-end'].includes(await page.locator('[data-achievement-showcase="preview"] .ah-showcase-foot').evaluate(el=>getComputedStyle(el).justifyContent)),
        'Desktop rarity showcase arrows stay right-aligned');
    }

    await page.locator('.ah-showcase-art img').first().waitFor();
    const wideArt=page.locator('.ah-showcase-art').filter({has:page.locator('img[src*="wide.svg"]')}).first();
    await wideArt.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('.ah-showcase-art img[src*="wide.svg"]')?.naturalWidth>0);
    const firstFrame=await page.locator('.ah-showcase-art').first().evaluate(el=>{
      const rect=el.getBoundingClientRect(),img=el.querySelector('img');
      return {ratio:rect.width/rect.height,fit:getComputedStyle(img).objectFit};
    });
    const wideFrame=await wideArt.evaluate(el=>{
      const rect=el.getBoundingClientRect(),img=el.querySelector('img');
      return {ratio:rect.width/rect.height,fit:getComputedStyle(img).objectFit};
    });
    assert.ok(Math.abs(firstFrame.ratio-1)<.04,'Square Xbox art remains square');
    assert.ok(Math.abs(wideFrame.ratio-16/9)<.04,'Wide Xbox art keeps its source proportions');
    assert.equal(firstFrame.fit,'contain','Square showcase art is not cropped');
    assert.equal(wideFrame.fit,'contain','Wide showcase art is not cropped');
    const goldFrame=page.locator('.ah-showcase-art.ah-rarity-gold').first();
    const foil=await goldFrame.evaluate(el=>{
      const style=getComputedStyle(el),highlight=getComputedStyle(el,'::after');
      return {border:style.borderTopWidth,background:style.backgroundImage,shine:highlight.animationName};
    });
    assert.equal(foil.border,'2px','Rare achievement has a refined gold outline');
    assert.ok(foil.background.includes('gradient'),'Gold frame uses a layered metallic finish');
    assert.ok(foil.shine.includes('ah-foil-orbit'),'Gold shine animates around the art frame');
    assert.equal(await page.locator('.ah-showcase-tile[data-rarity-tier="ultra"]').count(),12,'Below 1 percent is ultra rare');
    assert.equal(await page.locator('.ah-showcase-tile[data-rarity-tier="rare"]').count(),12,'Under 10 percent gets the rare gold frame');

    const rareLink=page.getByRole('button',{name:'查看稀有成就展柜详情'});
    await rareLink.scrollIntoViewIfNeeded();
    const rareScroll=await page.evaluate(()=>window.scrollY);
    await rareLink.click();
    await page.locator('[data-achievement-showcase="detail"]').waitFor();
    assert.ok(page.url().endsWith('#achievements/showcase'),'Rarity detail supports a deep link');
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-card').count(),24,'Rarity detail shows the same ranked items');
    assert.equal(await page.locator('.ah-showcase-detail .eyebrow,.ah-showcase-detail .ah-intro').count(),0);
    const rareFilters=page.getByRole('group',{name:'稀有成就筛选'});
    await rareFilters.getByRole('button',{name:'本体',exact:true}).click();
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-card').count(),24);
    assert.equal(await rareFilters.getByRole('button',{name:'本体',exact:true}).getAttribute('aria-pressed'),'true');
    await rareFilters.getByRole('button',{name:'DLC',exact:true}).click();
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-card').count(),0);
    assert.equal(await page.locator('.ah-showcase-detail-count strong').innerText(),'TOP 0');
    await rareFilters.getByRole('button',{name:'全部',exact:true}).click();
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-card').count(),24);
    assert.equal(await page.locator('.ah-showcase-rank').first().innerText(),'#01','Showcase cards are rank numbered');
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-card[data-rarity-tier="ultra"]').count(),12,'Detail cards retain the ultra rarity finish');
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-card[data-rarity-tier="rare"]').count(),12,'Detail cards retain their gold rarity frames');
    const detailFoil=await page.locator('.ah-showcase-detail .ah-achievement-art.ah-rarity-gold').first().evaluate(el=>
      ({fit:getComputedStyle(el.querySelector('img')).objectFit,shine:getComputedStyle(el,'::after').animationName}));
    assert.equal(detailFoil.fit,'contain','Detail gilt never crops achievement art');
    assert.ok(detailFoil.shine.includes('ah-foil-orbit'),'Detail also has animated border shimmer');

    assert.ok((await page.locator('.ah-showcase-detail .ah-achievement-meta').first().innerText()).includes('0%'),'Rarest eligible item is ranked first');
    assert.equal(await page.locator('.ah-showcase-detail .ah-achievement-meta svg.lucide-gem').count(),24,'Rare showcase detail uses the shared diamond icon');
    await page.locator('.ah-showcase-detail .ah-game-source').first().click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    await page.keyboard.press('Escape');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.locator('[data-achievement-showcase="preview"]').waitFor();
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,rareScroll);
    assert.ok(['','#overview'].includes(await page.evaluate(()=>location.hash)),'Rare gallery detail returns to overview');
    assert.equal(await page.locator('[data-achievement-gap="preview"] .ah-gap-tile').count(),12,
      'Each of the 12 games contributes a single chronological adjacent unlock pair');
    assert.equal(await page.locator('[data-achievement-gap="preview"] .overview-section-badge').innerText(),'TOP 100',
      'Gap preview also uses TOP 100');
    assert.equal(await page.locator('[data-achievement-gap="preview"] .ah-showcase-foot').locator('span').count(),0,
      'Gap showcase footer has no count/ranking explanation');
    if(mobile){
      assert.equal(await page.locator('[data-achievement-gap="preview"] .ah-showcase-foot').evaluate(el=>getComputedStyle(el).display),'none',
        'Mobile gap gallery hides redundant pagination buttons');
    }else{
      assert.ok(['flex-end','flow-end'].includes(await page.locator('[data-achievement-gap="preview"] .ah-showcase-foot').evaluate(el=>getComputedStyle(el).justifyContent)),
        'Desktop gap showcase arrows stay right-aligned');
    }

    assert.equal((await page.locator('.ah-gap-tile-duration').first().innerText()).replace(/\s+/g,' ').trim(),'间隔 1.0 天',
      'Gap previews show one-decimal elapsed days');
    const pairArtwork=await page.locator('.ah-gap-tile').first().evaluate(card=>{
      const older=card.querySelector('.ah-gap-image-back').getBoundingClientRect();
      const newer=card.querySelector('.ah-gap-image-front').getBoundingClientRect();
      return {olderLeft:older.left,olderRight:older.right,newerLeft:newer.left,newerTop:newer.top,olderTop:older.top};
    });
    assert.ok(pairArtwork.newerLeft>pairArtwork.olderLeft && pairArtwork.newerLeft<pairArtwork.olderRight,
      'The two achievement pictures overlap but the earlier picture remains visible');
    assert.ok(pairArtwork.newerTop-pairArtwork.olderTop>=30,
      'Staggering exposes at least 30px of the older artwork above the later image');
    assert.equal(await page.locator('[data-achievement-gap="preview"] .ah-gap-stack-arrow').count(),0,
      'The decorative white arrow between achievement images is removed');
    // Regression for gold frames overlapping the right tile edge on iPhone.
    // Check every pair, not only #01: different achievement ratios/rarities
    // must not push the rotated later thumbnail (including its gold glow) over the card border.
    const originalGapViewport=page.viewportSize();
    const gapWidths=mobile?[320,360,375,390,430]:[701,1024,1440];
    for(const width of gapWidths){
      await page.setViewportSize({width,height:originalGapViewport.height});
      const bounds=await page.locator('[data-achievement-gap="preview"] .ah-gap-tile').evaluateAll(tiles=>tiles.map(tile=>{
        const r=tile.getBoundingClientRect();
        const stack=tile.querySelector('.ah-gap-stack').getBoundingClientRect();
        const earlier=tile.querySelector('.ah-gap-image-back').getBoundingClientRect();
        const later=tile.querySelector('.ah-gap-image-front').getBoundingClientRect();
        const laterArt=tile.querySelector('.ah-gap-image-front .ah-gap-art').getBoundingClientRect();
        return {
          rank:tile.dataset.gapRank,
          cardWidth:r.width,stackWidth:stack.width,
          frontRightInset:r.right-later.right,
          backLeftInset:earlier.left-r.left,
          backRightInset:r.right-earlier.right,
          laterLeft:later.left,earlierLeft:earlier.left,earlierRight:earlier.right,
          laterTop:later.top,earlierTop:earlier.top,
          frontArtWidth:laterArt.width,
          tileOverflow:tile.scrollWidth-tile.clientWidth
        };
      }));
      assert.equal(bounds.length,12,'All 12 gap preview pairs remain present at '+width+'px');
      for(const b of bounds){
        assert.ok(b.frontRightInset>=7&&b.frontRightInset<=18,
          'Gap #'+b.rank+' right image must sit close to, but clear, the tile border at '+width+'px: '+JSON.stringify(b));
        assert.ok(b.frontArtWidth>=(mobile?100:110),
          'Gap #'+b.rank+' must retain its original large artwork size at '+width+'px: '+JSON.stringify(b));
        assert.ok(b.backLeftInset>=2&&b.backRightInset>=16,
          'Gap #'+b.rank+' older artwork remains inside the card at '+width+'px: '+JSON.stringify(b));
        assert.ok(b.laterLeft>b.earlierLeft&&b.laterLeft<b.earlierRight&&b.laterTop>b.earlierTop,
          'Gap #'+b.rank+' retains intentional artwork overlap at '+width+'px');
        assert.ok(b.tileOverflow<=1,
          'Gap #'+b.rank+' has no horizontal content overflow at '+width+'px: '+JSON.stringify(b));
      }
    }
    await page.setViewportSize(originalGapViewport);
    // The later art must stay right-aligned even for square or narrow Xbox artwork.
    // It previously had a fixed left offset, creating disproportionate empty space.
    const dynamicGap=await page.locator('.ah-gap-tile').first().evaluate(tile=>{
      const front=tile.querySelector('.ah-gap-image-front');
      const art=front.querySelector('.ah-gap-art');
      const edge=()=>tile.getBoundingClientRect().right-front.getBoundingClientRect().right;
      const oldAspect=art.style.aspectRatio;
      const originalRightInset=edge();
      art.style.aspectRatio='1';
      const squareRightInset=edge();
      art.style.aspectRatio=oldAspect;
      return {originalRightInset,squareRightInset};
    });
    assert.ok(Math.abs(dynamicGap.squareRightInset-dynamicGap.originalRightInset)<2,
      'Right-aligned artwork preserves a consistent right margin for square achievement images');
    const widePair=await page.locator('.ah-gap-tile').first().evaluate(tile=>{
      const back=tile.querySelector('.ah-gap-image-back .ah-gap-art');
      const front=tile.querySelector('.ah-gap-image-front .ah-gap-art');
      const prevBack=back.style.aspectRatio,prevFront=front.style.aspectRatio;
      back.style.aspectRatio='16 / 9';front.style.aspectRatio='16 / 9';
      const earlier=tile.querySelector('.ah-gap-image-back').getBoundingClientRect();
      const later=tile.querySelector('.ah-gap-image-front').getBoundingClientRect();
      const right=Math.max(0,Math.min(earlier.right,later.right)-Math.max(earlier.left,later.left));
      const down=Math.max(0,Math.min(earlier.bottom,later.bottom)-Math.max(earlier.top,later.top));
      const obscured=right*down/(earlier.width*earlier.height);
      const topExposed=later.top-earlier.top;
      back.style.aspectRatio=prevBack;front.style.aspectRatio=prevFront;
      return {obscured,topExposed,rightGap:tile.getBoundingClientRect().right-later.right};
    });
    assert.ok(widePair.obscured<0.4&&widePair.topExposed>=30,
      'Two full-size 16:9 artworks remain layered while less than 40% of the older bounds are covered: '+JSON.stringify(widePair));
    assert.ok(widePair.rightGap>=7&&widePair.rightGap<=18,
      'Reducing overlap does not change the previously accepted right-side spacing');
    if(mobile){
      await page.locator('.ah-gap-rail').evaluate(el=>el.scrollBy({left:400,behavior:'smooth'}));
    }else{
      await page.getByRole('button',{name:'向右滚动间隔成就展柜'}).click();
    }
    await page.waitForFunction(()=>document.querySelector('.ah-gap-rail')?.scrollLeft>60);
    const gapLink=page.getByRole('button',{name:'查看间隔最久成就详情'});
    await gapLink.scrollIntoViewIfNeeded();
    const gapScroll=await page.evaluate(()=>window.scrollY);
    await gapLink.click();
    await page.locator('[data-achievement-gap="detail"]').waitFor();
    assert.ok(page.url().endsWith('#achievements/gaps'),'Interval detail is deep-linkable');
    assert.equal(await page.locator('.ah-gap-detail .eyebrow,.ah-gap-detail .ah-intro').count(),0);
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    assert.equal(await page.locator('.ah-gap-detail-card').count(),12,'Detail shows all chronological gap pairs');
    assert.equal(await page.locator('.ah-gap-achievement-condition').count(),24,
      'Both achievements of every time-gap pair display their unlock conditions');
    assert.equal(await page.locator('.ah-gap-detail-card').first().locator('[data-gap-side="earlier"] .ah-gap-achievement-condition').innerText(),
      '完成一次挑战。','Earlier achievement keeps its full unlock requirement');
    assert.equal(await page.locator('.ah-gap-detail-card').first().locator('[data-gap-side="later"] .ah-gap-achievement-condition').innerText(),
      '完成一次挑战。','Later achievement keeps its full unlock requirement');
    assert.ok(await page.locator('.ah-gap-detail-card').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1),
      'Mobile achievement conditions do not cause horizontal overflow');
    assert.equal(await page.locator('.ah-gap-achievement-condition').first().evaluate(el=>getComputedStyle(el).textAlign),
      'center','Each unlock description is centered beneath the achievement name');
    const firstPairMeta=await page.locator('.ah-gap-detail-card').first().locator('.ah-gap-side-meta').evaluateAll(nodes=>nodes.map(el=>({
      rarity:el.querySelector('.ah-gap-side-rarity')?.textContent?.trim(),
      timestamp:el.querySelector('time')?.textContent?.trim(),
      order:[...el.children].map(child=>child.tagName.toLowerCase()),
      alignment:getComputedStyle(el).justifyContent,
      overflow:el.scrollWidth>el.clientWidth+1
    })));
    assert.equal(firstPairMeta.length,2,'Each achievement gets its own rarity and timestamp');
    assert.equal(await page.locator('.ah-gap-date-range').count(),0,'No duplicate date range below interval cards');
    assert.ok(await page.locator('.ah-gap-detail-card').evaluateAll(cards=>cards.every(card=>card.querySelectorAll('time').length===2&&card.lastElementChild?.classList.contains('ah-gap-detail-summary'))),'Each card ends with its game and duration summary and retains exactly two unlock timestamps');
    assert.equal(await page.locator('.ah-gap-detail-card .ah-gap-side-rarity svg.lucide-gem').count(),24,'All rare gap achievements use the shared diamond icon');
    assert.deepEqual(firstPairMeta.map(meta=>meta.rarity),['0%','9.9%'],
      'Each side shows its own original Xbox rarity before unlock date');
    assert.ok(firstPairMeta.every(meta=>meta.order.join(',')==='span,time'&&/^2026\.\d{2}\.\d{2} \d{2}:\d{2}$/.test(meta.timestamp||'')),
      'Rarity precedes the existing full timestamp in DOM order');
    assert.ok(firstPairMeta.every(meta=>meta.alignment==='center'&&!meta.overflow),
      'Rarity/date metadata stays centered without mobile overflow');

    assert.deepEqual(await page.locator('.ah-gap-detail-card').first().locator('[data-gap-side]').evaluateAll(nodes=>nodes.map(node=>node.dataset.gapSide)),
      ['earlier','later'],'Detail renders chronologically ordered achievements on two sides');
    assert.equal(await page.locator('.ah-gap-detail-duration strong').first().innerText(),'1.0',
      'Detail uses decimal day units');
    assert.equal(await page.locator('.ah-gap-detail-art.ah-rarity-gold').count(),24,
      'Both earned achievement images keep existing flowing gold rarity frames');
    await page.locator('.ah-gap-game-link').first().click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    await page.keyboard.press('Escape');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.locator('[data-achievement-gap="preview"]').waitFor();
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,gapScroll);
    assert.ok(['','#overview'].includes(await page.evaluate(()=>location.hash)),'Gap gallery detail returns to overview');
    const heatmapLink=page.getByRole('button',{name:'查看全部成就热力图'});
    await heatmapLink.scrollIntoViewIfNeeded();
    const heatmapScroll=await page.evaluate(()=>window.scrollY);
    await heatmapLink.click();
    await page.locator('.ah-month-card').first().waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,heatmapScroll);
    assert.equal(await page.locator('.ah-preview-footer').evaluate(el=>el.tagName),'DIV','Heatmap footer is informational only');
    await heatmapLink.click();
    await page.locator('.ah-month-card').first().waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    await page.locator(mobile?'.mobile-nav':'.sidebar').getByRole('button',{name:'成就',exact:true}).evaluate(el=>el.click());
    await page.waitForFunction(()=>location.hash==='#achievements'&&history.state?.depth===0);
    await switchMainTab('概览');
    await heatmapLink.click();
    await page.locator('.ah-month-card').first().waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    assert.equal(await page.locator('.ah-month-card').count(),59,'Month-by-month calendars cover 2022 through Nov 2026');
    assert.equal(await page.locator('.ah-month-card').first().getByRole('heading').innerText(),'2026 年 11 月');
    assert.equal(await page.locator('.ah-month-card .ah-month-played').count(),59,
      'Every monthly achievement calendar includes its own played-games list');
    assert.equal(await page.locator('.ah-month-card[data-month="11"][data-year="2026"] .ah-month-played-game').count(),1,
      'November includes the one game with a recorded positive playtime increase');
    assert.equal(await page.locator('.ah-month-card[data-month="10"][data-year="2026"] .ah-month-played-game').count(),12,
      'October combines lastPlayed evidence and unlocked achievements across all twelve games');
    assert.equal(await page.locator('.ah-month-card[data-month="10"][data-year="2026"] .ah-month-played-game .ah-month-played-cover').count(),12,
      'Monthly played rows each include their own square game cover');
    await page.locator('.ah-month-card[data-month="10"][data-year="2026"] .ah-month-played-game').first().click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    await page.keyboard.press('Escape');
    const monthDot=await page.locator('.ah-month-card .ah-cell .ah-dot').first().evaluate(el=>{
      const box=el.getBoundingClientRect(),button=el.parentElement.getBoundingClientRect();
      return {ratio:box.width/box.height,width:button.width,relative:box.width/button.width,radius:getComputedStyle(el).borderRadius};
    });
    assert.ok(Math.abs(monthDot.ratio-1)<.04&&monthDot.width>=27,'Monthly date tap targets remain touch-friendly');
    assert.equal(monthDot.radius,'50%','Month heatmap points are circular');
    assert.ok(monthDot.relative<.69&&monthDot.relative>.6,'Monthly circles are slightly inset');
    const fullWeighted=await page.locator('.ah-month-card[data-year="2026"][data-month="11"] .ah-cell[data-day="2026-11-08"]').evaluate(el=>({source:el.dataset.heatSource,level:[...el.querySelector('.ah-dot').classList].find(x=>x.startsWith('ah-level-')),score:el.dataset.heatScore}));
    assert.deepEqual(fullWeighted,{source:'playtime-only',level:'ah-level-4',score:'1.0000'},'Full monthly history uses the same daily intensity scale as the overview');
    assert.equal(await page.locator('.ah-legend').count(),0,'Full heatmap no longer contains a color legend');
    assert.equal(await page.locator('.ah-full-history .ah-intro-block .ah-intro').count(),0,
      'Full heatmap has no introductory explanatory subtitle');
    assert.equal(await page.locator('.ah-overview-stats').count(),0,'Old four stat blocks are removed');
    assert.equal(await page.locator('[data-achievement-showcase="preview"],[data-achievement-gap="preview"]').count(),0,
      'Full heatmap only contains monthly calendars, not the two overview galleries');



    const yearNav=page.getByRole('navigation',{name:'按年份定位热力图'});
    await yearNav.getByRole('button',{name:'2024'}).click();
    await page.waitForFunction(()=>Math.abs(document.getElementById('ah-year-2024')?.getBoundingClientRect().top-85)<45);
    assert.equal(await yearNav.getByRole('button',{name:'2024'}).getAttribute('aria-current'),'location','Year anchor reflects the active year');
    const yearNavStyle=await yearNav.evaluate(el=>{
      const style=getComputedStyle(el),pill=getComputedStyle(el.querySelector('button'));
      return {position:style.position,background:style.backgroundColor,border:style.borderTopWidth,shadow:style.boxShadow,pillBackground:pill.backgroundColor};
    });
    assert.equal(yearNavStyle.position,'sticky','Year navigation remains sticky');
    assert.equal(yearNavStyle.background,'rgba(0, 0, 0, 0)','Year navigation has no enclosing background');
    assert.equal(yearNavStyle.border,'0px','Year navigation has no outer box border');
    assert.equal(yearNavStyle.shadow,'none','Year navigation has no outer box shadow');
    assert.notEqual(yearNavStyle.pillBackground,'rgba(0, 0, 0, 0)','Individual year pills remain distinguishable');
    await yearNav.getByRole('button',{name:'2026'}).click();
    await page.waitForFunction(()=>Math.abs(document.getElementById('ah-year-2026')?.getBoundingClientRect().top-85)<45);
    await page.getByRole('button',{name:'2026 年 10 月 27 日，解锁 11 个成就',exact:true}).click();
    const sheet=page.getByRole('dialog',{name:'2026 年 10 月 27 日 成就摘要'});
    await sheet.waitFor();
    assert.ok((await sheet.innerText()).includes('11'));
    assert.ok((await sheet.innerText()).includes('Test Game 1'));
    await sheet.getByRole('button',{name:/前一天 2026 年 10 月 26 日/}).click();
    const previousSheet=page.getByRole('dialog',{name:'2026 年 10 月 26 日 成就摘要'});
    await previousSheet.waitFor();
    assert.equal(await page.locator('.ah-cell.is-selected').count(),1,'Day stepper keeps the calendar selection in sync');
    assert.equal(await previousSheet.getByRole('button',{name:'查看当天全部成就'}).isDisabled(),true,'Empty-day detail CTA is disabled');
    await previousSheet.getByRole('button',{name:/后一天 2026 年 10 月 27 日/}).click();
    await sheet.waitFor();
    await sheet.getByRole('button',{name:'查看当天全部成就'}).click();
    await page.locator('.ah-achievement-card').first().waitFor();
    assert.equal(await page.locator('.ah-achievement-card').count(),11,'All remaining October day unlocks across games appear');
    assert.ok(page.url().endsWith('#achievements/day/2026-10-27'),'Day detail is deep-linkable');
    assert.equal(await page.locator('.ah-achievement-card .ah-game-source').count(),11,'Each achievement identifies its original game');
    assert.equal(await page.locator('.ah-achievement-card time').first().innerText(),'20:24');
    await page.locator('.ah-achievement-art img').first().waitFor();
    await page.waitForFunction(()=>document.querySelector('.ah-achievement-art')?.classList.contains('ah-art-square'));
    const artFrame=await page.locator('.ah-achievement-art').first().evaluate(el=>{
      const r=el.getBoundingClientRect(),img=el.querySelector('img');return {ratio:r.width/r.height,fit:img?getComputedStyle(img).objectFit:null};
    });
    assert.ok(Math.abs(artFrame.ratio-1)<.04,'Square achievement art retains a square fitting frame');
    assert.equal(artFrame.fit,'contain','Achievement art is not cropped');
    assert.equal(await page.locator('.ah-day-detail .ah-achievement-card[data-rarity-tier="ultra"]').count(),11,'Remaining October daily unlocks share the ultra-rare tier');
    const dailyFrame=await page.locator('.ah-day-detail .ah-achievement-art.ah-rarity-ultra').first().evaluate(el=>({
      border:getComputedStyle(el).borderTopWidth,shine:getComputedStyle(el,'::after').animationName,
      fit:getComputedStyle(el.querySelector('img')).objectFit
    }));
    assert.equal(dailyFrame.border,'2px','Daily achievement uses gold outline');
    assert.ok(dailyFrame.shine.includes('ah-foil-orbit'),'Daily achievement inherits the animated frame');
    assert.equal(dailyFrame.fit,'contain','Daily achievement artwork remains uncropped');

    await page.getByRole('button',{name:/前一天 2026 年 10 月 26 日/}).click();
    assert.equal(await page.getByRole('heading',{name:'2026 年 10 月 26 日'}).count(),1);
    assert.ok((await page.locator('.ah-empty-day').innerText()).includes('没有'));
    await page.getByRole('button',{name:/后一天 2026 年 10 月 27 日/}).click();
    await page.locator('.ah-achievement-card').first().waitFor();
    await page.getByRole('button',{name:'成就排序'}).click();
    await page.getByRole('menu',{name:'成就排序方式'}).getByRole('menuitemradio',{name:'稀有度：低 → 高'}).click();
    await page.getByRole('button',{name:'成就排序'}).click();
    assert.equal(await page.getByRole('menu',{name:'成就排序方式'}).getByRole('menuitemradio',{name:'稀有度：低 → 高'}).getAttribute('aria-checked'),'true');
    await page.getByRole('button',{name:'成就排序'}).click();
    await page.locator('.ah-game-source').first().click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:/返回热力图/}).click();
    await page.locator('.ah-month-calendar').first().waitFor();
    assert.equal(await page.locator('.ah-cell.is-selected').count(),1,'Selected calendar date persists after returning');
    await page.goBack();
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.locator('.recent-game-card').first().waitFor();
    console.log((mobile?'Mobile':'Desktop')+': PASS circular dots, sticky year anchors, sheet date stepping, chronological/rarity sort and artwork fit');
    assert.equal(await page.locator('[data-overview-section="top"]').count(),0,'Most-played world section is removed entirely');
    assert.equal(await page.getByRole('heading',{name:'时光最多的世界'}).count(),0,'No obsolete heading survives');
    assert.equal(await page.locator('.top-card').count(),0,'No legacy most-played tiles remain');
    await page.locator('.recent-game-card').first().click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview content link adds exactly one entry');
    const productionDetail=page.locator('.dialog.game-detail.detail-page-full');
    const pageGeometry=await productionDetail.evaluate(el=>{
      const r=el.getBoundingClientRect(),cover=el.querySelector('.detail-cover').getBoundingClientRect();
      return {x:r.x,y:r.y,w:r.width,h:r.height,vw:innerWidth,vh:innerHeight,coverTop:cover.top,toolbar:!!el.querySelector('.dialog-toolbar'),close:!!el.querySelector('button.close')};
    });
    assert.ok(pageGeometry.x===0&&pageGeometry.y===0&&Math.abs(pageGeometry.w-pageGeometry.vw)<2&&Math.abs(pageGeometry.h-pageGeometry.vh)<2,'Production detail fills the viewport');
    assert.equal(pageGeometry.toolbar,false,'No toolbar consumes screen space');
    assert.equal(pageGeometry.close,false,'No back arrow or close button in full-screen detail');
    assert.ok(pageGeometry.coverTop<35,'Cover begins at the safe content inset');
    await productionDetail.locator('.dialog-body').evaluate(el=>{const spacer=document.createElement('div');spacer.style.height='2000px';el.append(spacer);el.scrollTop=el.scrollHeight;});
    if(mobile){
      const swipe=async(dx,dy)=>productionDetail.locator('.dialog-body').evaluate((el,{dx,dy})=>{
        const x=innerWidth-30,y=innerHeight/2;
        const a=new Touch({identifier:1,target:el,clientX:x,clientY:y});
        const b=new Touch({identifier:1,target:el,clientX:x+dx,clientY:y+dy});
        el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[a],changedTouches:[a]}));
        el.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,touches:[b],changedTouches:[b]}));
        el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[b]}));
      },{dx,dy});
      await swipe(-10,-150);
      assert.equal(await productionDetail.count(),1,'Vertical scrolling does not return');
      await swipe(-140,8);
    }else await page.keyboard.press('Escape');
    await page.waitForFunction(()=>history.state?.depth===0&&['','#overview'].includes(location.hash));
    await page.getByRole('dialog').waitFor({state:'hidden'});
    console.log((mobile?'Mobile':'Desktop')+': PASS overview order without most-played carousel, full-page game detail and gesture/keyboard back after long scroll');

    await page.locator('.recent-game-card .game-cover img').first().waitFor();
    await page.waitForFunction(()=>{const img=document.querySelector('.recent-game-card .game-cover img');return img?.complete&&img.naturalWidth>0;});
    const cover=await page.locator('.recent-game-card .game-cover').first().evaluate(el=>{
      const rect=el.getBoundingClientRect();
      const image=el.querySelector('img');
      return {width:rect.width,height:rect.height,fit:getComputedStyle(image).objectFit,source:image.currentSrc,naturalHeight:image.naturalHeight};
    });
    assert.ok(Math.abs(cover.width/cover.height-1)<.03,'Artwork uses a square frame');
    assert.equal(cover.fit,'cover','Mythic game covers must meet the border without letterboxing');
     const mythicEdges=await page.locator('.recent-game-card .completion-frame').first().evaluate(frame=>{
       const image=frame.querySelector('.cover-artwork'),outer=frame.getBoundingClientRect(),inner=image.getBoundingClientRect();
       const border=parseFloat(getComputedStyle(frame).borderTopWidth);
       return {top:inner.top-outer.top,left:inner.left-outer.left,right:outer.right-inner.right,bottom:outer.bottom-inner.bottom,border};
     });
     for(const edge of ['top','left','right','bottom'])
       assert.ok(Math.abs(mythicEdges[edge]-mythicEdges.border)<1.1,
         'Mythic '+edge+' edge touches the inner border (no black padding or baseline gap)');

    assert.ok(cover.source.endsWith('original.svg'),'Screen density must select the matching artwork');
    assert.ok(cover.naturalHeight>=cover.height*(mobile?3:2),'Artwork must have enough real pixels');
    await page.route('**/medium.svg',route=>route.abort());
    await page.route('**/original.svg',route=>route.abort());
    await unlock();
    await page.waitForFunction(()=>document.querySelector('.recent-game-card .game-cover img')?.currentSrc.endsWith('square.svg'));
    await page.unroute('**/medium.svg');await page.unroute('**/original.svg');
    // Cached display variants avoid original artwork; a missing mirror still has the upstream fallback.
    await page.route('**/cached-*.svg',route=>{
      const width=route.request().url().includes('1600')?1600:480;
      return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><rect width="100%" height="100%" fill="#789"/></svg>`});
    });
    const cachePayload=await decryptVault(envelope,password);
    for(const game of cachePayload.records[0].games){game.cachedImage='https://covers.example.test/cached-480.svg';game.cachedImageLarge='https://covers.example.test/cached-1600.svg';for(const a of game.achievements||[])a.cachedImage='https://covers.example.test/cached-award.svg';}
    activeEnvelope=await encryptVault(cachePayload,password);
    await unlock();
    await page.waitForFunction(()=>document.querySelector('.recent-game-card .game-cover img')?.currentSrc.endsWith('cached-480.svg'));
    await page.locator('.recent-game-card').first().click();
    await page.waitForFunction(()=>document.querySelector('.detail-cover .cover-artwork')?.currentSrc.endsWith('cached-1600.svg'));
    const hero=await page.locator('.detail-cover').evaluate(el=>{const r=el.getBoundingClientRect();return {ratio:r.width/r.height,fallback:!!el.querySelector('.detail-backdrop'),fit:getComputedStyle(el.querySelector('.cover-artwork')).objectFit};});
    assert.ok(hero.ratio>1.7&&hero.ratio<1.85,'Detail cover must be widescreen');
    assert.ok(hero.fallback&&hero.fit==='contain','Square source uses unfitted artwork with a soft landscape backdrop');
    await page.locator('.achievement-image img').first().scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('.achievement-image img')?.currentSrc.endsWith('cached-award.svg'));
    await page.keyboard.press('Escape');
    await page.route('**/cached-*.svg',route=>route.abort());
    await unlock();
    await page.waitForFunction(()=>document.querySelector('.recent-game-card .game-cover img')?.currentSrc.endsWith('original.svg'));
    activeEnvelope=envelope;await unlock();
    console.log((mobile?'Mobile':'Desktop')+': PASS cached list/detail artwork sizes and missing-cache fallback');
    const all=page.getByRole('button',{name:'全部游戏',exact:true});
    await all.scrollIntoViewIfNeeded();
    const originalScroll=await page.evaluate(()=>window.scrollY);
    const tabHistoryLength=await page.evaluate(()=>history.length);
    await all.click();
    await page.waitForURL('**/#library');
    await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Overview link creates a genuine return entry');
    assert.equal(await page.locator('.overview-refresh').count(),0,'Linked Library does not expose manual sync');
    assert.equal(await page.getByRole('button',{name:'返回上一页',exact:true}).count(),0);
    await page.goBack();
    await page.getByRole('heading',{name:'我的游戏档案',exact:true}).waitFor();
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,originalScroll);
    await all.click();
    await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    await switchMainTab('管理');
    await page.locator('[data-page="manage"]').waitFor();
    await switchMainTab('游戏库');
    await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    await switchMainTab('概览');
    await page.getByRole('heading',{name:'我的游戏档案',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>history.length),tabHistoryLength+1,
      'Tab switches do not add history beyond the explicit Overview link');
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,originalScroll);
    await switchMainTab('游戏库');
    await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    const wallEntry=page.getByRole('button',{name:'打开Mythic纪念墙'});
    await wallEntry.click();
    const showcase=page.getByRole('region',{name:'Mythic纪念墙展示柜'});
    await showcase.waitFor();
    assert.ok(page.url().endsWith('#library/mythic'),'Opening the Mythic cabinet creates a dedicated nested navigation entry');
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Mythic cabinet participates in the app navigation stack');
    await page.evaluate(()=>history.back());
    await page.waitForFunction(()=>location.hash==='#library');
    await showcase.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>history.state.depth),0,'A browser back gesture returns from the cabinet to the game library');
    await wallEntry.click();
    await showcase.waitFor();
    assert.equal(await page.getByRole('dialog',{name:'Mythic纪念墙'}).count(),0,
      'Library entry opens the cabinet, not the old full-size single-card carousel');
    const shelfGeometry=await showcase.locator('.mythic-showcase-grid').evaluate(grid=>{
      const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
      const cards=[...grid.querySelectorAll('.mythic-showcase-seat')].slice(0,columns+1).map(el=>el.getBoundingClientRect());
      return {columns,firstRow:cards.slice(0,columns).map(r=>r.top),
       secondRow:cards[columns].top,firstRowBottom:cards[0].bottom,
       gridWidth:grid.getBoundingClientRect().width,cardWidths:cards.map(r=>r.width)};
    });
    assert.equal(shelfGeometry.columns,mobile?2:3,
      'Phones display two larger collectibles per row; desktop retains three');
    assert.ok(shelfGeometry.firstRow.every(top=>Math.abs(top-shelfGeometry.firstRow[0])<1),
      'All collectibles in the first row are horizontally aligned');
    assert.ok(shelfGeometry.secondRow>shelfGeometry.firstRowBottom+3&&
      shelfGeometry.cardWidths.every(width=>width>(mobile?130:40)),
      'Additional collectibles flow into the next row without shrinking the mobile cards: '+JSON.stringify(shelfGeometry));
    assert.equal(await showcase.locator('.mythic-showcase-item').count(),12,
      'The cabinet shows all eligible Mythic games in completion-date order');
    assert.equal(await showcase.locator('.mythic-showcase-item').first().getAttribute('data-showcase-game'),'100',
      'The latest Mythic appears first in the showcase');
    assert.equal(await showcase.locator('.mythic-showcase-backdrop').first().getAttribute('loading'),'lazy',
      'The cabinet uses native lazy-loading for cinematic preview images');
    assert.ok((await showcase.locator('.mythic-showcase-backdrop').first().getAttribute('src')).endsWith('preview.svg'),
      'The wall uses the cached 480px screenshot rather than fetching the 1600px original for each thumbnail');
    const miniatureRing=await showcase.locator('.mythic-showcase-emblem').first().evaluate(el=>({
      background:getComputedStyle(el).backgroundColor,
      border:parseFloat(getComputedStyle(el).borderTopWidth)
    }));
    assert.equal(miniatureRing.background,'rgba(0, 0, 0, 0)',
      'Mythic showcase miniature also reveals its own scene through the medal ring');
    assert.ok(miniatureRing.border>=1,'Miniature keeps the original gold border');
    const shelfTypography=await showcase.locator('.mythic-showcase-item').first().evaluate(card=>{
      const type=selector=>{
        const css=getComputedStyle(card.querySelector(selector));
        return {family:css.fontFamily,weight:css.fontWeight};
      };
      return {
        gameName:type('.mythic-showcase-game-name'),
        listingTitle:type('.mythic-showcase-meta-title'),
        greeting:type('.mythic-showcase-greeting'),
        achievementLabel:type('.mythic-showcase-moment small'),
        statLabel:type('.mythic-showcase-stats small')
      };
    });
    assert.ok(shelfTypography.gameName.family.includes('Playfair Display')&&
      shelfTypography.listingTitle.family.includes('Playfair Display')&&
      shelfTypography.gameName.weight==='900'&&shelfTypography.listingTitle.weight==='900',
      'Mythic cabinet and game labels use approved Playfair Display Black: '+JSON.stringify(shelfTypography));
    for(const [area,font] of Object.entries(shelfTypography)){
      if(area==='gameName'||area==='listingTitle')continue;
      assert.ok(font.family.includes('Noto Serif SC')&&font.weight==='700',
        'Mythic cabinet Chinese labels use approved Noto Serif SC Bold: '+JSON.stringify({area,font}));
    }
    const showcaseContact=await showcase.locator('.mythic-showcase-item[data-showcase-game="100"]').evaluate(item=>{
      const cover=item.querySelector('.mythic-showcase-portrait');
      const medal=item.querySelector('.mythic-showcase-emblem');
      const poster=item.querySelector('.mythic-showcase-poster');
      const c=cover.getBoundingClientRect(),m=medal.getBoundingClientRect(),p=poster.getBoundingClientRect();
      return {mask:getComputedStyle(cover).webkitMaskImage,
        centerDelta:Math.abs((c.top+p.width*.3668)-(m.top+m.height/2)),
        centersAligned:Math.abs((c.left+c.right-m.left-m.right)/2)};
    });
    assert.ok(showcaseContact.mask.includes('radial-gradient')&&showcaseContact.mask.includes('transparent')||
      showcaseContact.mask.includes('radial-gradient')&&showcaseContact.mask.includes('rgba(0, 0, 0, 0)'),
      'Miniature cover has a precisely circular medal cutout, not a premature straight crop');
    assert.ok(showcaseContact.centerDelta<1.5&&showcaseContact.centersAligned<1.5,
      'Miniature rim cutout is aligned to the true foreground medal center: '+JSON.stringify(showcaseContact));
    await page.waitForFunction(()=>document.querySelector(
      '.mythic-showcase-item[data-showcase-game="100"]')?.getAttribute('data-poster-prepared')==='true');
    assert.equal(await showcase.locator('[data-showcase-game="100"]').getAttribute('data-poster-prepared'),'true',
      'The first visible collectible is fully predecoded before it is tapped');
    assert.ok((await showcase.locator('.mythic-showcase-item[data-showcase-game="100"] .mythic-showcase-player img').getAttribute('src')).endsWith('avatar-cached.svg'),
      'Small Mythic card prefers the cached Xbox avatar over the remote URL');
    const miniatureBrand=await showcase.locator('.mythic-showcase-item[data-showcase-game="100"] .mythic-showcase-signature').evaluate(el=>{
      const mark=el.querySelector('svg.mythic-xbox-mark'),symbol=mark?.querySelector('path');
      return {text:el.textContent?.trim(),icon:!!mark,viewBox:mark?.getAttribute('viewBox'),
        tiles:mark?.querySelectorAll('rect').length,symbol:symbol?getComputedStyle(symbol).fill:null,
        themeColor:getComputedStyle(document.documentElement).color,
        images:el.querySelectorAll('img').length};
    });
    assert.deepEqual(miniatureBrand,{text:'GameTime',icon:true,viewBox:'-2 -2 28 28',
      tiles:0,symbol:miniatureBrand.themeColor,themeColor:miniatureBrand.themeColor,images:0},
      'Showcase signature uses the approved inline monochrome Xbox logo without a network-backed image');
    await showcase.getByRole('button',{name:'放大 Test Game 0 纪念卡'}).click();
    const posterWall=page.getByRole('dialog',{name:'Mythic纪念墙'});
    await posterWall.waitFor();
    assert.ok(page.url().endsWith('#library/mythic/100'),'Opening a collectible creates a second nested history entry');
    assert.equal(await page.evaluate(()=>history.state.depth),2,'The poster carousel sits above the Mythic cabinet in navigation history');
    await page.evaluate(()=>history.back());
    await page.waitForFunction(()=>location.hash==='#library/mythic');
    await posterWall.waitFor({state:'hidden'});
    await showcase.waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),1,'Back from a poster returns to the cabinet without losing its scroll position');
    await showcase.getByRole('button',{name:'放大 Test Game 0 纪念卡'}).click();
    await posterWall.waitFor();
    assert.ok((await posterWall.locator('.mythic-poster.is-active .mythic-poster-avatar').getAttribute('src')).endsWith('avatar-cached.svg'),
      'Full-size Mythic card uses the cached gamerpic already warmed in the wall');
    assert.equal(await posterWall.getAttribute('data-transition'),'idle',
      'A cabinet thumbnail opens the full-size poster immediately, exactly like the game detail shortcut');
    assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'100',
      'The selected collectible is the fully rendered initial poster on the first modal frame');
    const posterBrand=await posterWall.locator('.mythic-poster.is-active .mythic-poster-brand').evaluate(el=>{
      const mark=el.querySelector('svg.mythic-xbox-mark'),symbol=mark?.querySelector('path');
      const rect=mark?.getBoundingClientRect();
      return {text:el.textContent?.trim(),icon:!!mark,viewBox:mark?.getAttribute('viewBox'),
        tiles:mark?.querySelectorAll('rect').length,symbol:symbol?getComputedStyle(symbol).fill:null,
        themeColor:getComputedStyle(document.documentElement).color,
        images:el.querySelectorAll('img').length,visible:!!rect&&rect.width>0&&rect.height>0};
    });
    assert.deepEqual(posterBrand,{text:'GameTime',icon:true,viewBox:'-2 -2 28 28',
      tiles:0,symbol:posterBrand.themeColor,themeColor:posterBrand.themeColor,images:0,visible:true},
      'Full Mythic poster shows the approved monochrome Xbox logo immediately without any image fetch');
    assert.equal(await page.locator('.mythic-flight-ghost,.mythic-showcase-poster.is-flight-source').count(),0,
      'Opening does not run a thumbnail flight, clone any art or wait for a cross-card handoff');
    assert.equal(await showcase.locator('.mythic-showcase-poster.is-primed').count(),0,
      'The shelf preview does not retain a pending animation state');
    const openingAppearance=await posterWall.locator('.mythic-poster.is-active').evaluate(card=>({
      visible:getComputedStyle(card).visibility,
      overlayVisible:getComputedStyle(card.closest('.mythic-wall-overlay')).visibility,
      frame:!!card.querySelector('.mythic-poster-ornament'),
      title:card.querySelector('.mythic-poster-title')?.textContent
    }));
    assert.equal(openingAppearance.visible,'visible',
      'The full collectible is visible as soon as the modal mounts');
    assert.equal(openingAppearance.overlayVisible,'visible');
    assert.ok(openingAppearance.frame&&openingAppearance.title==='Test Game 0',
      'Poster frame and selected game details render immediately, independent of media decode');
    // Images can finish loading after opening, like the existing game-detail
    // shortcut. They must never block opening the fullscreen card itself.
    await page.waitForFunction(()=>{
      const poster=document.querySelector('.mythic-wall-overlay .mythic-poster.is-active');
      return poster&&!poster.classList.contains('is-type-loading')&&
        poster.querySelector('.mythic-poster-backdrop')?.classList.contains('is-loaded')&&
        poster.querySelector('.mythic-poster-portrait img')?.classList.contains('is-loaded')&&
        poster.querySelector('.mythic-poster-emblem img')?.naturalWidth>0;
    });
    const galleryPosterBox=await posterWall.locator('.mythic-poster.is-active').boundingBox();
    const posterFrame=await posterWall.locator('.mythic-poster.is-active').evaluate(card=>{
      const measure=selector=>{
        const e=card.querySelector(selector),r=e.getBoundingClientRect();
        return {x:r.x,y:r.y,width:r.width,height:r.height};
      };
      const emblem=card.querySelector('.mythic-poster-emblem');
      const img=emblem.querySelector('img'),style=getComputedStyle(img);
      const text=card.querySelector('.mythic-poster-title');
      return {card:measure('.mythic-poster-portrait'),emblem:measure('.mythic-poster-emblem'),
       badge:measure('.mythic-badge-art'),player:measure('.mythic-poster-player'),
       avatar:measure('.mythic-poster-avatar-frame'),
       achievement:measure('.mythic-poster-achievement-art'),badgeFit:style.objectFit,
       fontLoading:card.classList.contains('is-type-loading'),
       titleVisibility:getComputedStyle(text).visibility};
    });
    assert.ok(Math.abs(posterFrame.emblem.width-posterFrame.emblem.height)<1,
      'The main Mythic medal has an actual square frame, not a flattened percentage-height oval: '+
      JSON.stringify(posterFrame.emblem));
    const connectedRims=await posterWall.locator('.mythic-poster.is-active').evaluate(card=>{
      const c=card.querySelector('.mythic-poster-portrait').getBoundingClientRect();
      const m=card.querySelector('.mythic-poster-emblem').getBoundingClientRect();
      const poster=card.getBoundingClientRect();
      const coverR=c.width/2,medalR=m.width/2,centerGap=(m.top+medalR)-(c.top+coverR);
      const intersectionFromCover=(coverR*coverR-medalR*medalR+centerGap*centerGap)/(2*centerGap);
      return {mask:getComputedStyle(card.querySelector('.mythic-poster-portrait')).webkitMaskImage,
        coverR,medalR,centerGap,intersectionFromCover,
        centerDelta:Math.abs(c.top+poster.width*.39495-(m.top+medalR)),
        centersAligned:Math.abs((c.left+c.right-m.left-m.right)/2)};
    });
    assert.ok(connectedRims.mask.includes('radial-gradient'),
      'Full poster subtracts the overlapping medal circle from the upper gold portrait rim');
    assert.ok(connectedRims.centerGap<connectedRims.coverR+connectedRims.medalR&&
      connectedRims.centerGap>Math.abs(connectedRims.coverR-connectedRims.medalR),
      'Both circles intersect in two physical junctions');
    assert.ok(connectedRims.intersectionFromCover<connectedRims.coverR&&
      connectedRims.intersectionFromCover>connectedRims.coverR-connectedRims.medalR,
      'Gold cover rim continues downward into the meeting points instead of fading early');
    assert.ok(connectedRims.centerDelta<1.5&&connectedRims.centersAligned<1.5,
      'Radial mask exactly matches the front medal center on any screen width: '+JSON.stringify(connectedRims));
    assert.ok(Math.abs(posterFrame.badge.width-posterFrame.badge.height)<1&&posterFrame.badgeFit==='contain',
      'Original Mythic badge preserves its own aspect ratio inside the square frame');
    assert.ok(Math.abs(posterFrame.avatar.width-posterFrame.avatar.height)<1,
      'Player avatar reserves exactly the same width and height before its image loads');
    // Simulate a delayed Google Fonts response after the avatar is ready.
    // The stable frame and decoded player image must stay visible even while
    // the username and typography wait for their final font.
    const fontLoadingPlayer=await posterWall.locator('.mythic-poster.is-active').evaluate(card=>{
      const hadLoading=card.classList.contains('is-type-loading');
      card.classList.add('is-type-loading');
      const frame=card.querySelector('.mythic-poster-avatar-frame');
      const name=card.querySelector('.mythic-poster-player strong');
      const result={
        avatarVisibility:getComputedStyle(frame).visibility,
        nameVisibility:getComputedStyle(name).visibility,
        imagePriority:frame.querySelector('img').fetchPriority
      };
      if(!hadLoading)card.classList.remove('is-type-loading');
      return result;
    });
    assert.equal(fontLoadingPlayer.avatarVisibility,'visible',
      'The player avatar must never wait for Playfair Display or Chinese fonts');
    assert.equal(fontLoadingPlayer.nameVisibility,'hidden',
      'The player name may wait for its font without affecting the avatar');
    assert.equal(fontLoadingPlayer.imagePriority,'high',
      'Player avatars should load ahead of the large screenshot artwork');
    assert.ok(Math.abs(posterFrame.card.width-posterFrame.card.height)<1&&
      Math.abs(posterFrame.achievement.width-posterFrame.achievement.height)<1,
      'Cover and achievement artwork occupy stable square frames');
    if(posterFrame.fontLoading)assert.equal(posterFrame.titleVisibility,'hidden',
      'Do not show a fallback title that will shift after the web font arrives');
    const galleryFooterHeight=await posterWall.locator('.mythic-wall-bottom-spacer').evaluate(el=>el.getBoundingClientRect().height);
    const decodedMedal=posterWall.locator('.mythic-poster-emblem .mythic-badge-art').first();
    await decodedMedal.locator('img.is-ready').waitFor({state:'visible'});
    assert.equal(await decodedMedal.locator('.mythic-badge-placeholder').count(),0,
      'The gold Gem fallback must unmount once the decoded badge PNG is visible');
    const badgeCenter=await decodedMedal.evaluate(el=>{
      const bounds=el.getBoundingClientRect(),png=el.querySelector('img').getBoundingClientRect();
      return {x:Math.abs(bounds.left+bounds.width/2-png.left-png.width/2),
        y:Math.abs(bounds.top+bounds.height/2-png.top-png.height/2)};
    });
    assert.ok(badgeCenter.x<0.5&&badgeCenter.y<0.5,
      'The Mythic PNG must be concentric with its container: '+JSON.stringify(badgeCenter));
    const badgeSource=await posterWall.locator('.mythic-poster-emblem .mythic-badge-art img').first().evaluate(el=>({
      src:el.getAttribute('src'),width:el.naturalWidth,height:el.naturalHeight,complete:el.complete
    }));
    assert.ok(badgeSource.src.startsWith('data:image/png;base64,'),
      'The original medal is embedded in the frontend, independent of network and image cache');
    assert.equal(badgeSource.width,360,'Use original 360px square badge artwork');
    assert.equal(badgeSource.height,360,'Original badge has square intrinsic dimensions');
    const ringStyle=await posterWall.locator('.mythic-poster.is-active').evaluate(card=>{
      const outer=getComputedStyle(card.querySelector('.mythic-poster-emblem'));
      const backing=getComputedStyle(card.querySelector('.mythic-badge-art'));
      return {outer:outer.backgroundColor,inner:backing.backgroundColor,
        gradient:backing.backgroundImage,shadow:backing.boxShadow,
        gold:outer.borderTopColor,goldWidth:parseFloat(outer.borderTopWidth)};
    });
    assert.equal(ringStyle.outer,'rgba(0, 0, 0, 0)','Outer medal backing must reveal the game backdrop');
    assert.equal(ringStyle.inner,'rgba(0, 0, 0, 0)','Blue gradient ring must be truly transparent');
    assert.equal(ringStyle.gradient,'none','No leftover blue background image');
    assert.equal(ringStyle.shadow,'none','No blue inset shadow after removing the gradient');
    assert.ok(ringStyle.goldWidth>0&&ringStyle.gold!=='rgba(0, 0, 0, 0)',
      'The original metallic gold trim stays visible');
    const artSamples=await posterWall.locator('.mythic-poster.is-active .mythic-badge-art img').evaluate(img=>{
      const canvas=document.createElement('canvas');canvas.width=360;canvas.height=360;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0);
      return [[180,12],[180,35],[180,75],[45,180],[180,180],[315,180],[180,345]]
        .map(([x,y])=>({x,y,rgba:[...ctx.getImageData(x,y,1,1).data]}));
    });
    assert.equal(artSamples[0].rgba[3],0,'Top of the existing PNG has real alpha so backdrop can show through');
    assert.equal(artSamples[6].rgba[3],0,'Bottom of the existing PNG has real alpha so backdrop can show through');
    assert.equal(artSamples[4].rgba[3],255,'Green center of the original medal remains fully opaque');
    assert.equal(externalMythicRequests.length,0,'No third-party Mythic image requests occur');
    // Replace only an already mounted cover with a deliberately delayed asset.
    // The entire postcard must keep exactly the same geometry during the gap.
    await page.route('https://covers.example.test/delayed-poster.svg',async route=>{
      await new Promise(resolve=>setTimeout(resolve,850));
      await route.fulfill({contentType:'image/svg+xml',body:
       '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="#678"/></svg>'});
    });
    const stableGeometry=()=>posterWall.locator('.mythic-poster.is-active').evaluate(card=>{
      const selectors=['.mythic-poster','.mythic-poster-portrait','.mythic-poster-emblem',
       '.mythic-poster-congratulations','.mythic-poster-title','.mythic-poster-player',
       '.mythic-poster-avatar-frame',
       '.mythic-poster-achievement-pair','.mythic-poster-stats','.mythic-poster-footer'];
      return selectors.map(selector=>{
        const b=(selector==='.mythic-poster'?card:card.querySelector(selector)).getBoundingClientRect();
        return {selector,x:b.x,y:b.y,width:b.width,height:b.height};
      });
    });
    const beforeSlowArt=await stableGeometry();
    await posterWall.locator('.mythic-poster.is-active .mythic-poster-portrait img').evaluate(img=>{
      img.src='https://covers.example.test/delayed-poster.svg';
    });
    await page.waitForTimeout(1000);
    const afterSlowArt=await stableGeometry();
    for(let i=0;i<beforeSlowArt.length;i++)
      for(const k of ['x','y','width','height'])
        assert.ok(Math.abs(beforeSlowArt[i][k]-afterSlowArt[i][k])<1,
          'Delayed image decode must never change '+beforeSlowArt[i].selector+' '+k+': '+
           JSON.stringify({before:beforeSlowArt[i],after:afterSlowArt[i]}));
    await page.unroute('https://covers.example.test/delayed-poster.svg');
    assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'100',
      'The global entry opens the newest Mythic based on its verified completion date');
    assert.equal(await posterWall.locator('.mythic-poster.is-active .mythic-poster-title').innerText(),'Test Game 0',
      'The poster displays its game name without a platform tag');
    assert.equal(await posterWall.getAttribute('data-display-mode'),'wall',
      'Opening a cabinet card enters the existing swipeable full-size gallery');
    assert.equal(await posterWall.getAttribute('data-entry'),'showcase',
      'A selected showcase item does not trigger the game-detail single-card mode');
    const productionTypography=await posterWall.locator('.mythic-poster.is-active').evaluate(card=>{
      const type=selector=>{
        const css=getComputedStyle(card.querySelector(selector));
        return {family:css.fontFamily,weight:css.fontWeight};
      };
      return {
        gameName:type('.mythic-poster-title'),
        greeting:type('.mythic-poster-congratulations'),
        achievementLabel:type('.mythic-poster-achievement small'),
        achievementName:type('.mythic-poster-achievement-name'),
        achievementDateTime:type('.mythic-poster-achievement-datetime'),
        achievementNameCount:card.querySelectorAll('.mythic-poster-achievement-name').length,
        achievementDateTimeCount:card.querySelectorAll('.mythic-poster-achievement-datetime').length,
        statUnit:type('.mythic-poster-stats small'),
        statLabel:type('.mythic-poster-stats span')
      };
    });
    assert.ok(productionTypography.gameName.family.includes('Playfair Display')&&
      productionTypography.gameName.weight==='900',
      'Real Mythic poster adopts selected Playfair Display Black, not only the font lab: '+JSON.stringify(productionTypography));
    assert.ok(productionTypography.achievementLabel.family.includes('Cactus Classical Serif')&&
      productionTypography.achievementLabel.weight==='400',
      'Production Mythic labels use selected Cactus Classical Serif Regular: '+JSON.stringify(productionTypography.achievementLabel));
    assert.ok(productionTypography.achievementName.family.includes('Noto Serif SC')&&
      productionTypography.achievementName.weight==='700',
      'Production achievement names use Noto Serif SC Bold: '+JSON.stringify(productionTypography.achievementName));
    assert.ok(productionTypography.achievementDateTime.family.includes('Cormorant Garamond')&&
      productionTypography.achievementDateTime.weight==='400',
      'Production date/time retains Cormorant Garamond Regular: '+JSON.stringify(productionTypography.achievementDateTime));
    assert.equal(productionTypography.achievementNameCount,2,
      'Both first achievement and Mythic completion names appear in production cards');
    assert.equal(productionTypography.achievementDateTimeCount,2,
      'Both timestamps appear in production cards');
    for(const [area,font] of Object.entries(productionTypography)){
      if(['gameName','achievementLabel','achievementName','achievementDateTime',
          'achievementNameCount','achievementDateTimeCount'].includes(area))continue;
      assert.ok(font.family.includes('Noto Serif SC')&&font.weight==='700',
        'Other Mythic Chinese labels retain Noto Serif SC 700: '+JSON.stringify({area,font}));
    }
    const posterBottomLayout=await posterWall.locator('.mythic-poster.is-active').evaluate(el=>{
      const card=el.getBoundingClientRect();
      const pad=el.querySelector('.mythic-poster-gamepad').getBoundingClientRect();
      const footer=el.querySelector('.mythic-poster-footer').getBoundingClientRect();
      return {padBottom:pad.bottom,cardBottom:card.bottom,footerBottom:footer.bottom,padTop:pad.top,cardHeight:card.height};
    });
    assert.ok(posterBottomLayout.padBottom<posterBottomLayout.cardBottom-posterBottomLayout.cardHeight*.018,
      'ABXY controls sit inside the engraved bottom frame instead of overlapping it');
    assert.ok(posterBottomLayout.padTop>=posterBottomLayout.footerBottom-2,
      'ABXY motifs have their own space below the GameTime footer: '+JSON.stringify(posterBottomLayout));
    const posterSections=await posterWall.locator('.mythic-poster.is-active').evaluate(el=>{
      const b=selector=>el.querySelector(selector).getBoundingClientRect();
      const pair=b('.mythic-poster-achievement-pair');
      const lastTime=el.querySelectorAll('.mythic-poster-achievement>span:last-child');
      const times=[...lastTime].map(t=>t.getBoundingClientRect());
      const stats=b('.mythic-poster-stats');
      const statLabels=[...el.querySelectorAll('.mythic-poster-stats>div>span')].map(t=>t.getBoundingClientRect());
      const footer=b('.mythic-poster-footer');
      const footerText=[...el.querySelectorAll('.mythic-poster-footer>span')].map(t=>t.getBoundingClientRect());
      const abxy=b('.mythic-poster-gamepad');
      return {pairBottom:pair.bottom,latestTimeBottom:Math.max(...times.map(t=>t.bottom)),
        statsTop:stats.top,statsBottom:stats.bottom,statsTextBottom:Math.max(...statLabels.map(t=>t.bottom)),
        footerTop:footer.top,footerBottom:footer.bottom,
        footerTextTop:Math.min(...footerText.map(t=>t.top)),footerTextBottom:Math.max(...footerText.map(t=>t.bottom)),
        abxyTop:abxy.top};
    });
    assert.ok(posterSections.latestTimeBottom<=posterSections.pairBottom+1,
      'Both unlocked-at times fit inside the achievement comparison card: '+JSON.stringify(posterSections));
    assert.ok(posterSections.pairBottom<=posterSections.statsTop+1,
      'Achievement card never overlaps the summary stats: '+JSON.stringify(posterSections));
    assert.ok(posterSections.statsTextBottom<=posterSections.statsBottom+1,
      'All three summary labels fit inside their statistics panel: '+JSON.stringify(posterSections));
    assert.ok(posterSections.statsBottom<=posterSections.footerTop+1,
      'The inscription starts below the statistics panel: '+JSON.stringify(posterSections));
    assert.ok(posterSections.footerTextTop>=posterSections.footerTop-1&&
      posterSections.footerTextBottom<=posterSections.footerBottom+1,
      'The visible GameTime text fits inside its dedicated inscription: '+JSON.stringify(posterSections));
    assert.ok(posterSections.footerBottom<=posterSections.abxyTop+1,
      'ABXY begins below the complete, unobscured inscription: '+JSON.stringify(posterSections));
    const centeredBrand=await posterWall.locator('.mythic-poster.is-active').evaluate(poster=>{
      const card=poster.getBoundingClientRect();
      const footer=poster.querySelector('.mythic-poster-footer');
      const brand=footer.querySelector('.mythic-poster-brand');
      const r=brand.getBoundingClientRect();
      return {text:footer.textContent?.trim(),items:footer.children.length,
        centerOffset:Math.abs((r.left+r.right)/2-(card.left+card.right)/2)};
    });
    assert.equal(centeredBrand.text,'GameTime','The extra Mythic commemorative tagline is removed');
    assert.equal(centeredBrand.items,1,'Only GameTime remains in the caption');
    assert.ok(centeredBrand.centerOffset<1,'GameTime emblem and text are horizontally centered on the card: '+JSON.stringify(centeredBrand));
    assert.equal(await posterWall.locator('canvas.mythic-wall-fireworks').count(),1,
      'Only the initial opening creates the radial firework particle canvas');
    const posterBackdrop=posterWall.locator('.mythic-poster.is-active .mythic-poster-backdrop');
    assert.equal(await posterBackdrop.getAttribute('data-art-source'),'store-screenshot',
      'The first Australian Store Screenshot is displayed instead of a stretched square cover');
    const previewBackdrop=posterWall.locator('.mythic-poster.is-active .mythic-poster-backdrop-preview');
    assert.equal(await previewBackdrop.getAttribute('data-art-tier'),'preview');
    assert.ok((await previewBackdrop.getAttribute('style')).includes('preview.svg'),
      'The full-size poster immediately uses the small warmed image while HD decodes');
    assert.equal(await posterBackdrop.getAttribute('data-art-tier'),'full');
    await page.waitForFunction(()=>document.querySelector('.mythic-poster.is-active .mythic-poster-backdrop-preview')?.classList.contains('is-replaced'));
    assert.equal(await previewBackdrop.evaluate(el=>getComputedStyle(el).maskImage.includes('linear-gradient')),true,
      'Preview and HD use the same cinematic mask');
    const artStyle=await posterBackdrop.evaluate(el=>({
      background:getComputedStyle(el).backgroundImage,
      size:getComputedStyle(el).backgroundSize,
      height:el.getBoundingClientRect().height,
      cardHeight:el.closest('.mythic-poster').getBoundingClientRect().height
    }));
    assert.ok(artStyle.background.includes('landscape.svg'),'Uses the wide Xbox Store source');
    assert.equal(artStyle.size,'cover','The first Store Screenshot fills the extended cinematic artwork region');
    assert.ok(artStyle.height>artStyle.cardHeight*.45&&artStyle.height<artStyle.cardHeight*.50,
      'Screenshot spans roughly the upper half before its fade-out');
    const composition=await posterWall.locator('.mythic-poster.is-active').evaluate(el=>{
      const box=selector=>el.querySelector(selector).getBoundingClientRect();
      const card=el.getBoundingClientRect(),backdrop=box('.mythic-poster-backdrop');
      const greeting=box('.mythic-poster-congratulations'),title=box('.mythic-poster-title');
      const player=box('.mythic-poster-player'),pair=box('.mythic-poster-achievement-pair');
      return {backdropEnd:backdrop.bottom,greetingTop:greeting.top,greetingBottom:greeting.bottom,
        titleTop:title.top,titleBottom:title.bottom,playerTop:player.top,playerBottom:player.bottom,
        pairTop:pair.top,pairHeight:pair.height,cardHeight:card.height,
        faded:getComputedStyle(el.querySelector('.mythic-poster-backdrop')).maskImage.includes('linear-gradient')};
    });
    assert.ok(composition.faded&&composition.backdropEnd>composition.greetingTop,
      'The screenshot fades behind the area immediately above the Mythic congratulations');
    assert.ok(composition.greetingTop<artStyle.cardHeight*.42+
      await posterWall.locator('.mythic-poster.is-active').evaluate(el=>el.getBoundingClientRect().top),
      'The headline is brought up from the old top-heavy image zone');
    assert.ok(composition.greetingBottom<=composition.titleTop+1&&
      composition.titleBottom<=composition.playerTop+1&&composition.playerBottom<=composition.pairTop+1,
      'Editorial headline, game title, player identity and achievements have clear non-overlapping zones: '+
       JSON.stringify(composition));
    assert.ok(composition.pairHeight/composition.cardHeight>.168,
      'Achievement comparison gains vertical breathing room compared with the old poster');
    assert.equal(await posterWall.locator('.mythic-poster-ornament path[d*="Q17"]').count(),0,
      'Old curled spider-like corner ornaments are removed');
    const posterGeometry=await posterWall.locator('.mythic-poster.is-active').evaluate(el=>{
      const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,vw:innerWidth,vh:innerHeight};
    });
    assert.ok(posterGeometry.left>=0&&posterGeometry.right<=posterGeometry.vw+1&&posterGeometry.top>=0&&posterGeometry.bottom<=posterGeometry.vh+1,
      'One vertical poster fits completely within mobile and desktop screens');
    await page.keyboard.press('ArrowRight');
    assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'101');
    assert.equal(await posterWall.locator('canvas.mythic-wall-fireworks').count(),0,
      'Subsequent posters stop the one-off radial fireworks');
    assert.equal(await posterWall.locator('.mythic-poster.is-active .mythic-poster-backdrop').getAttribute('data-art-source'),'no-promotional-art',
      'Games without official landscape art do not stretch their tiny square cover into a backdrop');
    assert.ok(await posterWall.locator('.mythic-poster.is-active .mythic-poster-stars span').count()>5,
      'Subsequent posters retain ambient gold sparkles');
    const motionDurations=await posterWall.locator('.mythic-poster.is-active').evaluate(el=>({
      star:parseFloat(getComputedStyle(el.querySelector('.mythic-poster-stars span')).animationDuration),
      foil:parseFloat(getComputedStyle(el.querySelector('.mythic-poster-shimmer')).animationDuration)
    }));
    assert.ok(motionDurations.star<4&&Math.abs(motionDurations.foil-4.6)<.01,
      'Gold shimmer and pinlights should return more frequently than the old 5s / 13s cadence');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'100');
    assert.equal(await posterWall.locator('canvas.mythic-wall-fireworks').count(),0,
      'Returning to the initial poster does not replay radial fireworks');
    if(mobile){
      await posterWall.locator('.mythic-wall-viewport').evaluate(el=>{
        const start=new Touch({identifier:1,target:el,clientX:310,clientY:400});
        const end=new Touch({identifier:1,target:el,clientX:95,clientY:407});
        el.dispatchEvent(new TouchEvent('touchstart',{touches:[start],changedTouches:[start],bubbles:true}));
        el.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[end],bubbles:true}));
      });
      assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'101',
        'A horizontal swipe advances exactly one poster');
    }
    await posterWall.getByRole('button',{name:'返回展示柜'}).click();
    await posterWall.waitFor({state:'hidden'});
    assert.equal(await showcase.locator('.mythic-showcase-poster.is-flight-source').count(),0,
      'Closing returns to the cabinet immediately, without reverse flight');
    await showcase.waitFor();
    // Idle preparation must continue even while the user spends time inside the
    // first full-size collectible. A distant card is ready before scrolling to it.
    await page.waitForFunction(()=>document.querySelector(
      '.mythic-showcase-item[data-showcase-game="107"]')?.getAttribute('data-poster-prepared')==='true',
      null,{timeout:15000});
    assert.equal(await showcase.locator('[data-showcase-game="107"]').getAttribute('data-poster-prepared'),'true',
      'The wall prepares distant game art in the background, even without scrolling near that card');
    // Scroll deep into the cabinet, choose a non-first collectible and return
    // to precisely the same scroll offset after swiping the large poster.
    await showcase.locator('[data-showcase-game="107"]').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector(
      '.mythic-showcase-item[data-showcase-game="107"]')?.getAttribute('data-poster-prepared')==='true');
    const cabinetScroll=await showcase.evaluate(el=>el.scrollTop);
    await showcase.getByRole('button',{name:'放大 Test Game 7 纪念卡'}).click();
    await posterWall.waitFor();
    assert.equal(await posterWall.getAttribute('data-transition'),'idle',
      'A second game from a scrolled shelf also opens directly, without a loading transition');
    assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'107',
      'The selected cabinet card determines the initial full-size slide');
    assert.equal(await page.locator('.mythic-showcase-poster.is-flight-source,.mythic-flight-ghost').count(),0,
      'Second and later opens have no thumbnail flight or extra handoff');
    assert.equal(await posterWall.locator('canvas.mythic-wall-fireworks').count(),1,
      'Opening a non-first poster from the cabinet also triggers the initial fireworks');
    await page.keyboard.press('ArrowRight');
    assert.equal(await posterWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),'108',
      'A selected card still permits keyboard navigation to the next collectible');
    assert.equal(await posterWall.locator('canvas.mythic-wall-fireworks').count(),0,
      'The celebration does not repeat during navigation');
    await posterWall.getByRole('button',{name:'返回展示柜'}).click();
    await posterWall.waitFor({state:'hidden'});
    const restoredScroll=await showcase.evaluate(el=>el.scrollTop);
    assert.ok(Math.abs(cabinetScroll-restoredScroll)<2,
      'Closing a full-size poster restores the exact cabinet scroll position');
    await showcase.getByRole('button',{name:'返回游戏库'}).click();
    await showcase.waitFor({state:'hidden'});
    assert.equal(await page.getByRole('button',{name:'返回上一页',exact:true}).count(),0);
    await switchMainTab('概览');
    await page.getByRole('heading',{name:'我的游戏档案',exact:true}).waitFor();
    await unlock('#library');
    await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'返回上一页',exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>history.state.depth),0,'Direct Library entry has no Overview return target');
    assert.equal(await page.locator('.overview-refresh').count(),0,'Direct Library does not expose manual sync');
    await switchMainTab('概览');
    await page.getByRole('heading',{name:'我的游戏档案',exact:true}).waitFor();
    await page.getByRole('button',{name:'全部游戏',exact:true}).click();
    const libraryCard=page.locator('.library-games-panel .game-card').first();
    await libraryCard.waitFor();
    assert.equal(await page.locator('.title-row p').count(),0,
      'Game library no longer repeats counts below its page title');
    const liveLibraryCount=page.locator('.library-game-count');
    assert.equal((await liveLibraryCount.innerText()).trim(),'12',
      'The sort/search row initially shows all 12 visible games');
    assert.equal(await page.locator('.library-page-heading .library-game-count').count(),1);
    assert.equal(await page.locator('.toolbar .library-game-count').count(),0);
    const countLayout=await page.locator('.library-page-heading').evaluate(el=>{
      const h=el.querySelector('h1').getBoundingClientRect(),count=el.querySelector('.library-game-count').getBoundingClientRect(),theme=el.querySelector('.theme-toggle').getBoundingClientRect();
      return {titleRight:h.right,countLeft:count.left,countRight:count.right,themeLeft:theme.left};
    });
    assert.ok(countLayout.titleRight<=countLayout.countLeft&&countLayout.countRight<=countLayout.themeLeft);
    // iPad landscape/portrait must use spare space for the progress track while
    // the existing mobile layout remains pixel-identical at the 700px breakpoint.
    const measureLibraryCard=()=>libraryCard.evaluate(el=>{
      const box=element=>{
        const r=element.getBoundingClientRect();
        return {left:r.left,right:r.right,width:r.width};
      };
      return {card:box(el),cover:box(el.querySelector('.game-art')),
        copy:box(el.querySelector('.game-copy')),progress:box(el.querySelector('.game-progress')),
        columns:getComputedStyle(el).gridTemplateColumns.split(/\s+/).length};
    });
    // The pressed/hovered row background needs breathing room past both
    // the cover and the progress bar, without changing the existing grid.
    const hoveredRow=await libraryCard.evaluate(card=>{
      const box=el=>{const rect=el.getBoundingClientRect();return {left:rect.left,right:rect.right};};
      return {
        surface:box(card),
        cover:box(card.querySelector('.game-art')),
        progress:box(card.querySelector('.game-progress')),
        panel:box(card.closest('.library-games-panel')),
        paddingLeft:parseFloat(getComputedStyle(card).paddingLeft),
        paddingRight:parseFloat(getComputedStyle(card).paddingRight)
      };
    });
    assert.ok(hoveredRow.cover.left-hoveredRow.surface.left>=11,
      'Game artwork must not touch the left edge of the hover surface');
    assert.ok(hoveredRow.surface.right-hoveredRow.progress.right>=11,
      'Progress bar must not touch the right edge of the hover surface');
    assert.equal(hoveredRow.paddingLeft,12);
    assert.equal(hoveredRow.paddingRight,12);
    assert.ok(hoveredRow.surface.left>=hoveredRow.panel.left-1&&
      hoveredRow.surface.right<=hoveredRow.panel.right+1,
      'Expanded library hover surface stays inside the panel on phone/tablet');
    if(mobile){
      const measured=await measureLibraryCard();
      assert.equal(measured.columns,2,'Phone keeps its original two-column game library layout');
      const positions=await libraryCard.evaluate(card=>{
        const sample=card.cloneNode(true);
        card.after(sample);
        try{
          const title=sample.querySelector('.game-title');
          const rect=selector=>sample.querySelector(selector).getBoundingClientRect();
          return ['Go','Death Stranding 2: On the Beach'].map(name=>{
            title.textContent=name;
            const cover=rect('.game-art'),track=rect('.game-progress .progress');
            const stats=rect('.game-achievement');
            return {title:title.offsetHeight,bottom:cover.bottom-track.bottom,
              stats:cover.bottom-stats.bottom,height:sample.offsetHeight};
          });
        }finally{sample.remove();}
      });
      const [short,long]=positions;
      assert.ok(long.title>short.title);
      assert.equal(short.height,long.height);
      assert.ok(positions.every(p=>Math.abs(p.bottom-5)<1),JSON.stringify(positions));
      assert.ok(Math.abs(short.stats-long.stats)<1);
      assert.ok(Math.abs(measured.cover.width-112)<2,'Phone keeps its 112px game cover');
      assert.ok(measured.progress.left>=measured.cover.right-2,
        'Phone progress remains in the right information column, not stretched across the card');
    }else{
      for(const width of [1024,1408]){
        await page.setViewportSize({width,height:1000});
        const measured=await measureLibraryCard();
        assert.equal(measured.columns,3,'Tablet retains cover, details and progress columns');
        assert.ok(measured.progress.width>=(width===1024?210:330),
          'Tablet achievement progress expands into previously unused center space');
        assert.ok(measured.copy.right+12<=measured.progress.left,
          'Tablet progress and game title must not collide');
        assert.ok(measured.progress.right<=measured.card.right+2,
          'Tablet progress stays inside the game card');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,
          'Tablet game library has no horizontal overflow');
      }
      await page.setViewportSize({width:1440,height:1000});
    }
    console.log((mobile?'Mobile':'Tablet')+': PASS game library progress geometry and protected phone layout');
    // Mythic library titles retain the poster's A/D foil. Progress now has
    // a separate continuous green overlay, clipped to the original fill.
    await libraryCard.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('.library-games-panel .game-card')?.getAttribute('data-progress-visible')==='true');
    const flowStyle=()=>libraryCard.evaluate(card=>{
      const fill=card.querySelector('.game-progress .progress>span');
      const flow=getComputedStyle(fill,'::after');
      return {name:flow.animationName,duration:flow.animationDuration,timing:flow.animationTimingFunction,iterations:flow.animationIterationCount,delay:flow.animationDelay,gradient:flow.backgroundImage,content:flow.content,overflow:getComputedStyle(fill).overflow,base:getComputedStyle(fill).backgroundColor};
    });
    const flow=await flowStyle();
    assert.equal(flow.name,'mythic-progress-green-flow');
    assert.equal(flow.duration,'4s');
    assert.equal(flow.timing,'linear');
    assert.equal(flow.iterations,'infinite');
    assert.equal(flow.delay,'0s');
    assert.ok(flow.gradient.includes('repeating-linear-gradient'));
    assert.equal(flow.overflow,'hidden');
    assert.equal(flow.base,'rgb(16, 124, 16)');
    const ordinaryFlow=await libraryCard.evaluate(card=>{
      const fill=card.querySelector('.progress>span');
      card.removeAttribute('data-mythic');
      const name=getComputedStyle(fill,'::after').animationName;
      card.dataset.mythic='true';
      return name;
    });
    assert.equal(ordinaryFlow,'none','Non-Mythic progress does not animate');
    const incompleteFlow=await libraryCard.evaluate(card=>{
      const track=card.querySelector('.progress');
      track.classList.remove('complete');
      const name=getComputedStyle(track.firstElementChild,'::after').animationName;
      track.classList.add('complete');
      return name;
    });
    assert.equal(incompleteFlow,'none','Only complete progress can receive green foil');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal((await flowStyle()).name,'none','Reduced motion restores static Xbox green');
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal((await flowStyle()).name,'mythic-progress-green-flow');
    await libraryCard.evaluate(card=>{card.dataset.progressVisible='false';});
    assert.equal((await flowStyle()).name,'none','Offscreen/hidden cards do not animate');
    await libraryCard.evaluate(card=>{card.dataset.progressVisible='true';});
    const progressPalette=await libraryCard.evaluate(card=>{
      const title=card.querySelector('.game-title');
      const cover=card.querySelector('.game-cover.completion-frame');
      const track=card.querySelector('.game-progress .progress');
      const fill=track?.querySelector(':scope>span');
      const original={
        title:getComputedStyle(title).color,
        titleFill:getComputedStyle(title).webkitTextFillColor,
        titleGradient:getComputedStyle(title).backgroundImage,
        titleAnimation:getComputedStyle(title).animationName,
        titleDuration:getComputedStyle(title).animationDuration,
        mythic:card.dataset.mythic,
        frame:getComputedStyle(cover).borderTopColor,
        bar:getComputedStyle(fill).backgroundColor,
        fontSize:getComputedStyle(title).fontSize,
        fontWeight:getComputedStyle(title).fontWeight,
        titleWidth:title.getBoundingClientRect().width,
        titleHeight:title.getBoundingClientRect().height
      };
      track.classList.remove('complete');
      const incomplete=getComputedStyle(fill).backgroundColor;
      track.classList.add('complete');
      const restored=getComputedStyle(fill).backgroundColor;
      return {original,incomplete,restored,unusedMythicClass:card.classList.contains('is-mythic')};
    });
    assert.equal(progressPalette.original.frame,'rgb(45, 140, 98)',
      'Mythic and Full use the same dark- and light-mode green border');
    assert.equal(progressPalette.original.mythic,'true');
    assert.equal(progressPalette.original.title,'rgba(0, 0, 0, 0)');
    assert.equal(progressPalette.original.titleFill,'rgba(0, 0, 0, 0)');
    assert.ok(progressPalette.original.titleGradient.includes('linear-gradient'),
      'Mythic library names use metallic gradient clipped into real text');
    const dayFoil=await page.locator('.library-games-panel').getAttribute('data-title-foil');
    assert.equal(progressPalette.original.titleAnimation,'none','Mythic-only names have static metallic gold');
    assert.ok(dayFoil==='satin'||dayFoil==='ember');
    // Existing gradient and animation checks below exercise Apex, while
    // the actual mixed-tier fixture above verifies the production data flags.
    await libraryCard.evaluate(card=>{card.dataset.apex='true';});
    // Exercise both daily variants under both themes, regardless of today's date.
    const foilStyles=await libraryCard.evaluate(card=>{
      const root=document.documentElement,panel=card.closest('.library-games-panel'),title=card.querySelector('.game-title');
      const oldTheme=root.getAttribute('data-theme'),oldFoil=panel.getAttribute('data-title-foil');
      const samples=[];
      try{
        for(const theme of ['light','dark']){
          root.setAttribute('data-theme',theme);
          for(const foil of ['satin','ember']){
            panel.setAttribute('data-title-foil',foil);
            const style=getComputedStyle(title);
            samples.push({theme,foil,gradient:style.backgroundImage,name:style.animationName,duration:style.animationDuration,filter:style.filter,fill:style.webkitTextFillColor});
          }
        }
      }finally{
        if(oldTheme===null)root.removeAttribute('data-theme');else root.setAttribute('data-theme',oldTheme);
        panel.setAttribute('data-title-foil',oldFoil);
      }
      return samples;
    });
    const luminance=rgb=>{
      const [r,g,b]=rgb.map(n=>{const s=n/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});
      return .2126*r+.7152*g+.0722*b;
    };
    for(const sample of foilStyles){
      assert.equal(sample.duration,sample.foil==='satin'?'2.6s':'4.5s');
      assert.equal(sample.fill,'rgba(0, 0, 0, 0)');
      if(sample.theme==='light'){
        const stops=[...sample.gradient.matchAll(/rgb\((\d+),\s*(\d+),\s*(\d+)\)\s+([\d.]+)%/g)].map(m=>({rgb:m.slice(1,4).map(Number),position:Number(m[4])}));
        assert.ok(stops.length>=10,'Inspect each explicitly positioned gradient stop');
        const body=stops.filter(s=>s.position<46||s.position>53);
        const peak=Math.max(...stops.map(s=>luminance(s.rgb)));
        const bodyPeak=Math.max(...body.map(s=>luminance(s.rgb)));
        for(const s of body){
          assert.ok((1.05)/(luminance(s.rgb)+.05)>=4.5,'Main gold body remains readable on white');
          for(const bg of [[237,241,236],[244,235,217],[226,233,225]]){
            assert.ok((luminance(bg)+.05)/(luminance(s.rgb)+.05)>=3.9,'Main gold body remains distinct on tinted surfaces');
          }
        }
        assert.ok(peak>=.36&&peak<=.43,'A distinct gold peak returns, without near-white glare');
        assert.ok((peak+.05)/(bodyPeak+.05)>=2,'Metallic glint has visible contrast against the body');
        const bright=stops.filter(s=>luminance(s.rgb)>.23);
        assert.ok(bright.every(s=>s.position>=47&&s.position<=53),'Bright accents stay within a narrow local sweep');
        assert.ok(Math.max(...bright.map(s=>s.position))-Math.min(...bright.map(s=>s.position))<=5.5,'No wide bright plateau');
        assert.ok((1.05)/(peak+.05)>=2.2,'Peak remains substantially darker than the original pale highlight');
        assert.equal(sample.filter,'none','No light-theme brightness or glow');
        assert.equal(sample.name,sample.foil==='satin'?'mythic-title-continuous-satin':'mythic-title-continuous-ember-light');
      }else{
        assert.equal(sample.name,sample.foil==='satin'?'mythic-title-continuous-satin':'mythic-title-continuous-ember');
        assert.ok(sample.gradient.includes(sample.foil==='satin'?'rgb(255, 252, 238)':'rgb(255, 248, 215)'),'Original dark highlight remains');
      }
    }
    await libraryCard.evaluate(card=>{card.removeAttribute('data-apex');});
    const plainName=await libraryCard.evaluate(card=>{
      const title=card.querySelector('.game-title');
      card.removeAttribute('data-mythic');
      const style=getComputedStyle(title);
      const result={animation:style.animationName,fill:style.webkitTextFillColor};
      card.dataset.mythic='true';
      return result;
    });
    assert.equal(plainName.animation,'none',
      'Non-Mythic library names are not animated');
    assert.equal(plainName.fill,'rgb(255, 255, 255)',
      'Non-Mythic library names keep their normal typography');
    for(const color of [progressPalette.original.bar,progressPalette.incomplete,progressPalette.restored])
      assert.equal(color,'rgb(16, 124, 16)',
        'Complete and incomplete progress use Xbox official green');
    assert.equal(progressPalette.unusedMythicClass,false,
      'No longer need a Mythic-only styling override on game cards');
    assert.ok(progressPalette.original.fontSize&&progressPalette.original.fontWeight&&
      progressPalette.original.titleWidth>0&&progressPalette.original.titleHeight>0,
      'Game name typography and geometry stay intact');
    console.log((mobile?'Mobile':'Desktop')+': PASS Mythic A/D library titles, unified green frames and continuous green progress');
    
    // Every Mythic game receives the former Full-only golden border shimmer.
    // The highlight stays clipped to the 2px rounded frame, not a floating SVG
    // that can drift at different mobile/tablet/desktop cover sizes.
    const mythicFrame=page.locator('.game-card .game-cover.completion-frame').first();
    await mythicFrame.waitFor();
    const frameStyle=()=>mythicFrame.evaluate(el=>{
      const original=getComputedStyle(el),shine=getComputedStyle(el,'::before');
      return {
        parentBorder:original.borderTopWidth,
        parentRadius:original.borderTopLeftRadius,
        glowInset:shine.top,
        glowPadding:shine.paddingTop,
        glowRadius:shine.borderTopLeftRadius,
        glowTransform:shine.transform,
        mask:shine.maskComposite,
        animation:shine.animationName,
        angle:parseFloat(shine.getPropertyValue('--full-border-angle')),
        coverBox:(()=>{const r=el.getBoundingClientRect();return {width:r.width,height:r.height}})()
      };
    });
    const fullBefore=await frameStyle();
    assert.equal(fullBefore.parentBorder,'2px','All Mythic games retain the original 2px border thickness');
    assert.equal(fullBefore.glowInset,'-2px','The shine outer edge aligns to the real outer border');
    assert.equal(fullBefore.glowPadding,'2px','Gold light occupies exactly the same 2px border width');
    assert.equal(fullBefore.glowRadius,fullBefore.parentRadius,
      'The traveling highlight follows the existing rounded corners');
    assert.equal(fullBefore.glowTransform,'none','The gold layer never rotates or shifts off the rounded frame');
    assert.ok(fullBefore.mask.includes('exclude'),'Only the original border ring may receive gold light');
    assert.equal(fullBefore.animation,'full-border-flow','Mythic-only borders have the gold highlight without Full');
    await page.waitForTimeout(210);
    const fullAfter=await frameStyle();
    assert.ok(Number.isFinite(fullBefore.angle)&&Number.isFinite(fullAfter.angle)&&
      Math.abs(fullAfter.angle-fullBefore.angle)>6,
      'The gold highlight visibly advances along the frame rather than staying fixed');
    assert.ok(Math.abs(fullBefore.coverBox.width-fullBefore.coverBox.height)<2,
      'Compact game artwork keeps its original square geometry');
    await mythicFrame.evaluate(el=>el.classList.add('full-completion'));
    assert.equal((await frameStyle()).animation,'full-border-flow',
      'Full retains the same gold border highlight as Mythic-only games');
    await mythicFrame.evaluate(el=>el.classList.remove('full-completion'));
    const uncompleted=await mythicFrame.evaluate(el=>{
      el.classList.remove('completion-frame');
      const value=getComputedStyle(el,'::before').content;
      el.classList.add('completion-frame');
      return value;
    });
    assert.equal(uncompleted,'none','Games without Mythic have no gold border overlay');
    console.log((mobile?'Mobile':'Desktop')+': PASS gold border follows every Mythic frame, Full included');
    const gameSort=page.getByRole('button',{name:'游戏排序',exact:true});
    const gameSearch=page.getByRole('button',{name:'搜索游戏',exact:true});
    assert.equal(await page.getByRole('searchbox',{name:'搜索游戏名称'}).count(),0,
      'Library search input is collapsed by default');
    const searchRowBefore=await page.locator('.library-toolbar-actions').evaluate(el=>{
      const row=el.getBoundingClientRect();
      const sort=el.querySelector('.game-library-sort')?.getBoundingClientRect();
      const button=el.querySelector('.game-library-search-toggle')?.getBoundingClientRect();
      return {top:row.top,height:row.height,right:row.right,sortRight:sort?.right,sortTop:sort?.top,buttonLeft:button?.left,buttonTop:button?.top};
    });
    assert.ok(searchRowBefore.buttonLeft>=searchRowBefore.sortRight,
      'Small search button sits immediately to the right of sorting');
    await gameSearch.click();
    const gameSearchInput=page.getByRole('searchbox',{name:'搜索游戏名称'});
    await gameSearchInput.waitFor();
    const searchRowAfter=await page.locator('.library-toolbar-actions').evaluate(el=>{
      const row=el.getBoundingClientRect(),button=el.querySelector('.game-library-search-toggle').getBoundingClientRect(),field=el.querySelector('.game-library-search-field').getBoundingClientRect();
      return {height:row.height,buttonLeft:button.left,buttonBottom:button.bottom,fieldTop:field.top,fieldRight:field.right,fieldLeft:field.left};
    });
    assert.ok(Math.abs(searchRowAfter.height-searchRowBefore.height)<2&&Math.abs(searchRowAfter.buttonLeft-searchRowBefore.buttonLeft)<2);
    assert.ok(searchRowAfter.fieldTop>=searchRowAfter.buttonBottom&&searchRowAfter.fieldLeft>=0&&searchRowAfter.fieldRight<=page.viewportSize().width);
    assert.equal(await gameSearch.getAttribute('aria-expanded'),'true');
    await gameSearchInput.fill('Test Game 0');
    await page.waitForFunction(()=>document.querySelector('.library-game-count')?.textContent==='1');
    assert.equal(await page.locator('.library-games-panel .game-card').count(),1,
      'Search dynamically reduces the displayed game count');
    await gameSearchInput.press('Enter');
    await gameSearchInput.waitFor({state:'hidden'});
    assert.equal(await gameSearch.getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('.toolbar').getByRole('button',{name:'CSV',exact:true}).count(),0,
      'The All Games toolbar no longer shows the CSV download action');
    assert.equal(await page.getByRole('combobox',{name:'排序游戏'}).count(),0,'The library no longer uses the browser-native sort select');
    await gameSort.focus();
    await gameSort.press('ArrowDown');
    let gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    await gameSortMenu.waitFor();
    const sharedGameSorts=['最近游玩','游玩时长','Metacritic 评分','时间跨度'];
    const fullGameSorts=[...sharedGameSorts,'Apex 日期：早 → 晚','Apex 日期：晚 → 早'];
    const mythicGameSorts=[...sharedGameSorts,'Mythic 日期：早 → 晚','Mythic 日期：晚 → 早'];
    assert.deepEqual(await gameSortMenu.getByRole('menuitemradio').allTextContents(),sharedGameSorts,
      'All games exposes recent play, playtime, Metacritic and time-span sorting');
    assert.equal(await gameSortMenu.locator('[role=menuitemradio] .sort-option-label > svg').count(),sharedGameSorts.length,'Each library sort has a leading outline icon');
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{name:'成就完成度'}).count(),0,
      'The obsolete completion-percentage sort is removed');
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'最近游玩',
      'Library sorting keeps the recent-play default');
    const libraryMenuBounds=await gameSortMenu.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,viewport:window.innerWidth};
    });
    assert.ok(libraryMenuBounds.left>=0&&libraryMenuBounds.right<=libraryMenuBounds.viewport,
      'The custom sort menu stays inside the viewport on desktop and mobile');
    assert.ok(libraryMenuBounds.height<=220,
      'The All games menu stays compact with only shared sort choices');
    await gameSortMenu.getByRole('menuitemradio',{name:'时间跨度',exact:true}).click();
    await gameSortMenu.waitFor({state:'hidden'});
    assert.equal(await page.locator('.game-card .game-time-span').first().innerText(),'时间跨度：1天');
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{name:'时间跨度：短 → 长'}).count(),0);
    await gameSortMenu.getByRole('menuitemradio',{name:'游玩时长'}).click();

    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'未完成',exact:true}).click();
    assert.equal((await liveLibraryCount.innerText()).trim(),'0',
      'A Mythic game with unfinished DLC is excluded from unfinished games');
    assert.equal(await page.locator('.library-games-panel .game-card').count(),0);
    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'本体达成',exact:true}).click();
    assert.equal((await liveLibraryCount.innerText()).trim(),'1',
      'Mythic count reflects current group and search');
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.deepEqual(await gameSortMenu.getByRole('menuitemradio').allTextContents(),mythicGameSorts,
      'Mythic adds only Mythic completion date sorting');
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'游玩时长',
      'Shared sort selections survive a group change');
    await gameSortMenu.getByRole('menuitemradio',{name:'Mythic 日期：晚 → 早'}).click();

    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'全成就',exact:true}).click();
    assert.equal((await liveLibraryCount.innerText()).trim(),'0',
      'Full count is zero when no games qualify');
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.deepEqual(await gameSortMenu.getByRole('menuitemradio').allTextContents(),fullGameSorts,
      'Full adds only Full completion date sorting');
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'最近游玩',
      'Switching from Mythic to Full resets the unavailable Mythic date sort');
    await gameSortMenu.getByRole('menuitemradio',{name:'Apex 日期：早 → 晚'}).click();

    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'全部',exact:true}).click();
    assert.equal((await liveLibraryCount.innerText()).trim(),'1',
      'Returning to All restores the search result count');
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.deepEqual(await gameSortMenu.getByRole('menuitemradio').allTextContents(),sharedGameSorts,
      'Returning to All hides both group-specific date sorts');
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'最近游玩',
      'Leaving Full resets its unavailable completion date sort');

    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'本体达成',exact:true}).click();
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'最近游玩');
    await gameSortMenu.getByRole('menuitemradio',{name:'Mythic 日期：晚 → 早'}).click();
    await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
    await page.getByRole('menuitemradio',{name:'全部',exact:true}).click();
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.deepEqual(await gameSortMenu.getByRole('menuitemradio').allTextContents(),sharedGameSorts);
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'最近游玩',
      'Leaving Mythic resets its unavailable completion date sort');
    await gameSortMenu.getByRole('menuitemradio',{name:'游玩时长'}).click();
    await gameSort.click();
    gameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.equal(await gameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'游玩时长',
      'Selecting playtime sorting updates the custom selected state');
    await page.keyboard.press('Escape');
    assert.equal(await gameSort.getAttribute('aria-expanded'),'false');
    const beforeDetail=await page.evaluate(()=>window.scrollY);
    const detailHistoryLength=await page.evaluate(()=>history.length);
    const chosenMythicId=await page.locator('.game-card').first().getAttribute('data-game-id');
    await page.locator('.game-card').first().click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await page.evaluate(()=>history.length),detailHistoryLength+1,
      'Opening a game detail adds one nested history entry so Back can close the detail');
    assert.ok(page.url().endsWith('#library/game/'+chosenMythicId),
      'Game detail remains represented by a nested route');
    const medal=page.locator('.game-detail .detail-mythic-trigger');
    assert.equal(await medal.count(),1,'Completed Mythic details display the medal action');
    const medalPlacement=await medal.evaluate(el=>{
      const button=el.getBoundingClientRect(),summary=el.closest('.detail-summary');
      const row=summary.getBoundingClientRect();
      const stats=[...summary.querySelectorAll('.detail-stat')].map(item=>item.getBoundingClientRect());
      return {buttonRight:button.right,buttonLeft:button.left,buttonCenter:(button.top+button.bottom)/2,
       rowRight:row.right,rowLeft:row.left,rowCenter:(row.top+row.bottom)/2,statsCount:stats.length,
       lastStatRight:stats.at(-1).right,rowScrollWidth:summary.scrollWidth,rowClientWidth:summary.clientWidth,
       metricsRight:summary.querySelector('.detail-metrics').getBoundingClientRect().right,
       display:getComputedStyle(summary).display};
    });
    assert.equal(medalPlacement.display,'grid','Game stats and medal form a fixed two-zone grid');
    assert.equal(medalPlacement.statsCount,3,'The summary row retains all three game metrics');
    assert.ok(medalPlacement.buttonLeft>=medalPlacement.lastStatRight-1,
      'Mythic medal follows playtime, achievements and gamerscore');
    assert.ok(medalPlacement.buttonRight<=medalPlacement.rowRight+1&&medalPlacement.buttonLeft>=medalPlacement.rowLeft,
      'The far-right Mythic entry remains fully visible');
    assert.ok(Math.abs(medalPlacement.buttonRight-medalPlacement.rowRight)<2&&medalPlacement.buttonLeft>=medalPlacement.metricsRight-1,
      'The memorial button is pinned to the extreme right of the row, not pushed beyond the metrics');
    assert.ok(medalPlacement.rowScrollWidth<=medalPlacement.rowClientWidth+1,
      'All three stats and the Mythic entry fit without horizontal scrolling');
    assert.ok(Math.abs(medalPlacement.buttonCenter-medalPlacement.rowCenter)<3,
      'Mythic medal is vertically aligned with the summary metrics');
    assert.equal(await page.locator('.game-detail .detail-summary .detail-mythic-trigger').count(),1,
      'The single-game Mythic entry is placed at the right end of the metric row');
    await medal.locator('.mythic-badge-art img.is-ready').waitFor({state:'visible'});
    assert.equal(await medal.locator('.mythic-badge-placeholder').count(),0,
      'A decoded Mythic badge must not have the old Gem rendering behind its transparent PNG');
    const detailEmblemCenter=await medal.evaluate(el=>{
      const frame=el.querySelector('.mythic-badge-art').getBoundingClientRect();
      const image=el.querySelector('.mythic-badge-art img').getBoundingClientRect();
      const compact=getComputedStyle(el.querySelector('.detail-mythic-label')).display==='none';
      const ring=compact?el.getBoundingClientRect():frame;
      // On desktop the button is a long icon+text pill, so compare the art
      // with its own frame. On phones the whole button is the round gold ring.
      return {compact,x:Math.abs((ring.left+ring.right-image.left-image.right)/2),
        y:Math.abs((ring.top+ring.bottom-image.top-image.bottom)/2)};
    });
    assert.ok(detailEmblemCenter.x<0.6&&detailEmblemCenter.y<0.6,
      'Emblem must be centered inside the gold icon frame at every breakpoint: '+JSON.stringify(detailEmblemCenter));
    const stressedStats=await medal.evaluate(el=>{
      const summary=el.closest('.detail-summary'),metrics=summary.querySelector('.detail-metrics');
      const labels=[...metrics.querySelectorAll('.detail-stat > span')];
      const originals=labels.map(span=>span.textContent);
      ['123,456,789,123,456.0 小时','12,345,678,123,456/99,999,999,999,999','123,456,789,123,456/987,654,321,987,654'].forEach((value,i)=>{
        labels[i].textContent=value;
      });
      const box=summary.getBoundingClientRect(),button=el.getBoundingClientRect(),left=metrics.getBoundingClientRect();
      const result={summaryOverflow:summary.scrollWidth-summary.clientWidth,
       metricOverflow:metrics.scrollWidth-metrics.clientWidth,
       buttonRight:button.right,rowRight:box.right,buttonLeft:button.left,metricsRight:left.right,
       centerDifference:Math.abs((button.top+button.bottom-left.top-left.bottom)/2)};
      labels.forEach((span,i)=>span.textContent=originals[i]);
      return result;
    });
    assert.ok(stressedStats.metricOverflow>0,'Extra-large stats scroll inside the metrics area');
    assert.ok(stressedStats.summaryOverflow<=1,'Long values do not overflow the whole summary');
    assert.ok(Math.abs(stressedStats.rowRight-stressedStats.buttonRight)<2&&
      stressedStats.buttonLeft>=stressedStats.metricsRight-1&&stressedStats.centerDifference<3,
      'The Mythic action stays in the right-hand row cell even with huge numbers: '+JSON.stringify(stressedStats));
    if(mobile){
      const size=page.viewportSize();
      await page.setViewportSize({width:320,height:size.height});
      const narrow=await medal.evaluate(el=>{
        const row=el.closest('.detail-summary').getBoundingClientRect();
        const btn=el.getBoundingClientRect();
        return {rowRight:row.right,buttonRight:btn.right,
          rowLeft:row.left,buttonLeft:btn.left,viewport:innerWidth};
      });
      assert.ok(narrow.buttonRight<=narrow.viewport&&Math.abs(narrow.rowRight-narrow.buttonRight)<2,
        'Even at 320px the right-hand Mythic button is visible without page overflow: '+JSON.stringify(narrow));
      await page.setViewportSize(size);
    }
    await medal.click();
    const detailWall=page.getByRole('dialog',{name:'Mythic纪念卡'});
    await detailWall.waitFor();
    assert.equal(await detailWall.getAttribute('data-display-mode'),'single',
      'The detail launch enters single-poster mode, not the global memorial wall');
    assert.equal(await detailWall.locator('.mythic-wall-eyebrow').count(),0,
      'The single-game detail entry also removes YOUR MYTHIC LEGACY');
    assert.equal(await detailWall.locator('.mythic-wall-bottom-spacer').count(),1,
      'Single-game posters keep the same invisible footer geometry');
    assert.equal(await detailWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),chosenMythicId,
      'The detail entry opens only the current game');
    assert.equal(await detailWall.locator('.mythic-poster').count(),1,
      'The detail mode never renders neighboring games');
    assert.equal(await detailWall.locator('.mythic-wall-controls').count(),0,
      'No navigation buttons or swiping UI are shown in the single-game memorial');
    const detailPosterBox=await detailWall.locator('.mythic-poster.is-active').boundingBox();
    const spacerHeight=await detailWall.locator('.mythic-wall-bottom-spacer').evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(Math.abs(galleryFooterHeight-spacerHeight)<1,
      'Single poster reserves the gallery footer space to prevent vertical drift');
    for(const dimension of ['x','y','width','height']){
      assert.ok(Math.abs(galleryPosterBox[dimension]-detailPosterBox[dimension])<2,
        'Gallery and single-game cards have matching '+dimension+': '+
        JSON.stringify({gallery:galleryPosterBox,detail:detailPosterBox}));
    }
    assert.equal(await page.getByRole('dialog').count(),1,'The poster replaces the detail modal rather than stacking dialogs');
    await detailWall.getByRole('button',{name:'关闭Mythic纪念卡'}).click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    // Gamerscore shares Lucide's transparent, 2px stroke vocabulary and aligned 24px grid.
    const scoreSummary=page.locator('.game-detail .detail-gamerscore');
    assert.equal(await scoreSummary.count(),1);
    assert.equal(await scoreSummary.innerText(),'10/100','Gamerscore shows earned and total points');
    const iconStyle=await scoreSummary.locator('svg.gamerscore-icon').evaluate(svg=>{
      const path=svg.querySelector('path'),ring=svg.querySelector('circle'),box=svg.getBoundingClientRect(),outline=path?.getBBox();
      const group=svg.closest('.detail-summary');
      const trophy=group?.querySelector('svg.lucide-trophy');
      const computed=getComputedStyle(svg);
      return {
       size:box.width,iconHeight:box.height,ring:{present:!!ring,cx:ring?.getAttribute('cx'),cy:ring?.getAttribute('cy'),radius:ring?.getAttribute('r')},
       fill:svg.getAttribute('fill'),stroke:svg.getAttribute('stroke'),strokeWidth:svg.getAttribute('stroke-width'),
       pathFill:path?.getAttribute('fill'),hasPath:!!path,
       glyphCenter:outline?{x:outline.x+outline.width/2,y:outline.y+outline.height/2,width:outline.width,height:outline.height}:null,
       color:computed.color,trophyColor:trophy?getComputedStyle(trophy).color:null,
       hidden:svg.getAttribute('aria-hidden')
      };
    });
    assert.equal(iconStyle.size,mobile?15:16,'Summary G icon matches neighboring time/trophy icons');
    assert.equal(iconStyle.iconHeight,mobile?15:16);
    assert.deepEqual(iconStyle.ring,{present:true,cx:'12',cy:'12',radius:'10'},'The outlined badge retains a complete centered circle');
    assert.equal(iconStyle.fill,'none');
    assert.equal(iconStyle.stroke,'currentColor');
    assert.equal(iconStyle.strokeWidth,'2','G matches Lucide stroke weight');
    assert.ok(iconStyle.hasPath);
    assert.ok(iconStyle.glyphCenter&&Math.abs(iconStyle.glyphCenter.x-12)<.6&&Math.abs(iconStyle.glyphCenter.y-12)<.6,'G glyph is optically centered on the 24px grid');
    assert.ok(iconStyle.glyphCenter.height>=8&&iconStyle.glyphCenter.width/iconStyle.glyphCenter.height>.7,'G is upright and not vertically squashed');
    assert.equal(iconStyle.color,iconStyle.trophyColor,'G uses the same muted color as the other detail icons');
    assert.equal(iconStyle.hidden,'true');
    const scoreRows=await page.locator('.achievement').evaluateAll(rows=>rows.map(row=>{
      const badge=row.querySelector('.achievement-points'),svg=badge?.querySelector('svg.gamerscore-icon');
      return {points:badge?.textContent??null,icon:!!svg,align:badge?Math.abs(badge.getBoundingClientRect().top+badge.getBoundingClientRect().height/2-svg.getBoundingClientRect().top-svg.getBoundingClientRect().height/2):null};
    }));
    assert.deepEqual(scoreRows.map(x=>x.points),['20','10',null,'15'],'Only positive point values display, without G text');
    assert.deepEqual(scoreRows.map(x=>x.icon),[true,true,false,true]);
    assert.ok(scoreRows.filter(x=>x.icon).every(x=>x.align<2),'G badges are vertically centered next to point values');
    const achievementLayout=await page.locator('.achievement').evaluateAll(rows=>rows.map(row=>{
      const image=row.querySelector('.achievement-image'),title=row.querySelector('h4'),description=row.querySelector('.achievement-description'),rarity=row.querySelector('.achievement-rarity');
      const rect=image.getBoundingClientRect();
      return {imageWidth:rect.width,imageRatio:rect.width/rect.height,fit:getComputedStyle(image.querySelector('img')).objectFit,titleSize:parseFloat(getComputedStyle(title).fontSize),descriptionSize:parseFloat(getComputedStyle(description).fontSize),sameRow:Math.abs(description.getBoundingClientRect().top-rarity.getBoundingClientRect().top)<1,tier:rarity.getAttribute('data-rarity-tier'),icon:rarity.querySelector('svg')?.getAttribute('class'),fits:row.scrollWidth<=row.clientWidth+1};
    }));
    assert.deepEqual(achievementLayout.map(a=>a.tier),['rare','rare','common',null]);
    // Award rarity remains icon + number only. Unlock state uses the art itself,
    // without adding labels to the artwork or green/gray stripes to card edges.
    const unlockLooks=await page.locator('.game-detail .achievement').evaluateAll(rows=>rows.map(row=>{
      const image=row.querySelector('.achievement-image');
      const artwork=image?.querySelector('img');
      const rarity=row.querySelector('.achievement-rarity');
      return {
        locked:row.classList.contains('locked'),
        filter:artwork?getComputedStyle(artwork).filter:null,
        frameOpacity:getComputedStyle(image).opacity,
        rarityText:rarity?.textContent?.trim(),
        rarityIcon:!!rarity?.querySelector('svg'),
        imageStatusLabels:image?.querySelectorAll('.achievement-unlock,.achievement-status-badge').length
      };
    }));
    assert.deepEqual(unlockLooks.map(x=>x.locked),[false,false,true,true]);
    assert.ok(unlockLooks.filter(x=>!x.locked).every(x=>x.filter==='none'),
      'Unlocked achievement artwork stays fully colored');
    assert.ok(unlockLooks.filter(x=>x.locked).every(x=>x.filter.includes('grayscale(1)')&&x.filter.includes('brightness(0.7)')&&x.frameOpacity==='1'),
      'Locked art alone becomes grayscale/dimmer; frame and rarity information remain visible');
    assert.ok(unlockLooks.every(x=>x.rarityIcon&&/^(?:\d+(?:\.\d+)?%|—)$/.test(x.rarityText)),
      'Rarity keeps its icon plus value, without adding a visible rarity label');
    assert.ok(unlockLooks.every(x=>x.imageStatusLabels===0),
      'Artwork stays free of lock/unlock badges and corner overlays');
    const goldLocked=await page.locator('.game-detail .achievement[data-achievement-id="2"]').evaluate(row=>{
      row.classList.add('locked');
      const frame=row.querySelector('.achievement-image');
      const result={border:getComputedStyle(frame).borderTopWidth,shine:getComputedStyle(frame,'::after').animationName};
      row.classList.remove('locked');
      return result;
    });
    assert.equal(goldLocked.border,'2px','Locked rare artwork retains its existing gold border');
    assert.equal(goldLocked.shine,'none','Locked rare artwork no longer animates its foil glow');

    assert.deepEqual(await page.locator('.game-detail .achievement').evaluateAll(rows=>rows.map(el=>el.dataset.frameTier)),
      ['rare','ultra','common','common'],'Game achievements use strict 1% / 10% frame tiers');
    const frameResult=await page.locator('.game-detail .achievement-image.ah-rarity-gold').first().evaluate(el=>({
      border:getComputedStyle(el).borderTopWidth,
      shine:getComputedStyle(el,'::after').animationName,
      fit:getComputedStyle(el.querySelector('img')).objectFit
    }));
    assert.equal(frameResult.border,'2px','Game achievement gilding matches the showcase');
    assert.ok(frameResult.shine.includes('ah-foil-orbit'),'Game detail inherits flowing gold foil');
    assert.equal(frameResult.fit,'contain','Game detail retains uncropped achievement images');
    assert.equal(await page.locator('.game-detail .achievement-image.ah-rarity-common').count(),2,'Standard and unknown achievements retain gray frames');
    const detailCardBackgrounds=await page.locator('.game-detail .achievement').evaluateAll(rows=>rows.map(el=>({
      tier:el.getAttribute('data-frame-tier'),
      color:getComputedStyle(el).backgroundColor,
      image:getComputedStyle(el).backgroundImage,
      artworkBorder:getComputedStyle(el.querySelector('.achievement-image')).borderTopWidth
    })));
    const standardCard=detailCardBackgrounds.find(card=>card.tier==='common');
    assert.ok(standardCard,'Test fixture includes standard game-detail achievements');
    for(const card of detailCardBackgrounds.filter(card=>card.tier==='rare'||card.tier==='ultra')){
      assert.equal(card.color,standardCard.color,
        'Rare and ultra-rare achievements use the same raised background color as standard cards');
      assert.ok(card.image.includes('gradient'),
        'Rare achievement cards retain their warm gradient accent');
      assert.equal(card.artworkBorder,'2px',
        'Rare achievement artwork still has its metal rarity frame');
    }
    assert.equal(standardCard.color,'rgb(34, 34, 34)',
      'Game-detail achievement cards use the raised surface rather than the dialog background');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('.game-detail .achievement-image.ah-rarity-gold').first().evaluate(el=>getComputedStyle(el,'::after').animationName),
      'none','Reduced motion disables the universal gilt animation');
    await page.emulateMedia({reducedMotion:'no-preference'});

    const achievementIds=()=>page.locator('.achievement').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-achievement-id')));
    assert.deepEqual(await achievementIds(),['2','1','3','4'],'All-classes tab sorts achievements globally, newest first');
    const progressCard=page.locator('.game-detail .achievement[data-achievement-id="3"]');
    assert.equal(await progressCard.locator('.achievement-progress-value').innerText(),'80%');
    assert.equal(await progressCard.getByRole('progressbar',{name:'成就完成进度'}).getAttribute('aria-valuenow'),'80');
    const grayscale=await progressCard.evaluate(el=>{
      const label=el.querySelector('.achievement-progress-value');
      const lock=el.querySelector('.achievement-unlock');
      const track=el.querySelector('.achievement-progress-track');
      const fill=track?.firstElementChild;
      return {label:getComputedStyle(label).color,locked:getComputedStyle(lock).color,
        fill:getComputedStyle(fill).backgroundColor,track:getComputedStyle(track).backgroundColor,
        fillWidth:fill.getBoundingClientRect().width,trackWidth:track.getBoundingClientRect().width};
    });
    assert.equal(grayscale.label,grayscale.locked,'Percentage matches the muted unlocked-status gray');
    assert.ok(grayscale.fillWidth>0&&Math.abs(grayscale.fillWidth/grayscale.trackWidth-.8)<.02,'Track fills 80%');
    assert.equal(grayscale.fill,'rgb(16, 124, 16)',
      'Official locked-achievement completion bar uses Xbox official green');
    assert.ok(grayscale.fill!==grayscale.track,'Green fill contrasts with original dark-gray track');
    const detailCompletionFill=page.locator('.game-detail .detail-achievement-section>.progress>span');
    assert.equal(await detailCompletionFill.evaluate(el=>getComputedStyle(el).backgroundColor),
      'rgb(16, 124, 16)','Game detail completion summary uses Xbox official green');
    assert.equal(await page.locator('.game-detail .achievement[data-achievement-id="4"] .achievement-progress-track').count(),0,
      'Locked awards without official progress have no placeholder zero bar');
    assert.equal(await page.locator('.game-detail .achievement:not(.locked) .achievement-progress-track').count(),0,
      'Unlocked awards never have a progress bar');
    assert.equal(await page.locator('.game-detail .eyebrow').count(),0,'GAME DETAILS heading is removed');
    assert.equal(await page.locator('.game-detail .detail-achievements').innerText(),'2/4','Achievement count drops redundant suffix');
    assert.deepEqual(await page.locator('.detail-summary .detail-stat').allTextContents(),['1 小时','2/4','10/100']);
    const summaryLayout=await page.locator('.detail-summary .detail-stat').evaluateAll(nodes=>nodes.map(n=>{
      const r=n.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right};
    }));
    assert.equal(summaryLayout.length,3);
    assert.ok(summaryLayout.every(s=>Math.abs(s.y-summaryLayout[0].y)<2),'All three metrics share a single row');
    assert.ok(summaryLayout[2].right<=(await page.locator('.detail-summary').boundingBox()).x+(await page.locator('.detail-summary').boundingBox()).width+1,'Stats fit viewport width');
    const tabs=page.getByRole('tablist',{name:'成就分类'});
    assert.deepEqual(await tabs.getByRole('tab').allTextContents(),['全部成就','本体成就','DLC成就']);
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'2/4');
    assert.equal(await page.locator('.achievement-group').count(),1,'One sorted list rather than separate base/DLC section blocks');
    assert.equal(await page.locator('.achievement-group').getAttribute('data-group-id'),'all');
    for(const [sort,expected] of [['date-asc',['1','2','3','4']],['rarity-asc',['1','2','3','4']],['rarity-desc',['3','2','1','4']],['date-desc',['2','1','3','4']]]){
      await page.getByRole('button',{name:'成就排序',exact:true}).click();
      const popup=page.getByRole('menu',{name:'成就排序方式'});
      await popup.waitFor();
      assert.equal(await page.locator('.game-detail .achievement-sort-menu select').count(),0,'Sort popup is custom rather than a browser native select');
      await popup.getByRole('menuitemradio',{name:({'date-asc':'解锁时间：旧 → 新','date-desc':'解锁时间：新 → 旧','rarity-asc':'稀有度：低 → 高','rarity-desc':'稀有度：高 → 低'})[sort]}).click();
      await popup.waitFor({state:'hidden'});
      assert.deepEqual(await achievementIds(),expected);
    }

    // Game-detail unlock filters use the same menu behavior and styling as sorting.
    const filterToggle=page.getByRole('button',{name:'成就筛选',exact:true});
    await filterToggle.click();
    let filterMenu=page.getByRole('menu',{name:'成就筛选方式'});
    assert.deepEqual(await filterMenu.getByRole('menuitemradio').allTextContents(),['全部','已解锁','未解锁']);
    assert.equal(await filterMenu.getByRole('menuitemradio',{checked:true}).innerText(),'全部');
    await filterMenu.getByRole('menuitemradio',{name:'已解锁'}).click();
    // The menu restores focus to its trigger. This must not leave the old
    // global accent :focus-within outline stuck on a touched iOS filter button.
    const filterFocus=await filterToggle.evaluate(el=>({
      focused:el.matches(':focus-within'),
      outline:getComputedStyle(el).outlineStyle,
      expanded:el.getAttribute('aria-expanded')
    }));
    assert.equal(filterFocus.focused,true,'Menu returns focus to its accessible trigger');
    assert.equal(filterFocus.expanded,'false','Selecting a filter closes the popup');
    assert.equal(filterFocus.outline,'none','Closed filter has no persistent green focus outline');
    assert.deepEqual(await achievementIds(),['2','1'],'Unlocked filter preserves the chosen date order');
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'2/4','Status filter does not alter overall completion count');
    await filterToggle.click();
    filterMenu=page.getByRole('menu',{name:'成就筛选方式'});
    await filterMenu.getByRole('menuitemradio',{name:'未解锁'}).click();
    assert.deepEqual(await achievementIds(),['3','4'],'Locked filter excludes earned achievements');
    assert.equal(await page.locator('.achievement-list').getAttribute('data-unlock-filter'),'locked');
    await page.getByRole('button',{name:'成就排序',exact:true}).click();
    let lockedSortMenu=page.getByRole('menu',{name:'成就排序方式'});
    assert.deepEqual(await lockedSortMenu.getByRole('menuitemradio').allTextContents(),
      ['稀有度：低 → 高','稀有度：高 → 低'],'Locked achievements have rarity-only sort choices');
    assert.equal(await lockedSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'稀有度：低 → 高',
      'Switching from date sort automatically picks rarity ascending');
    await lockedSortMenu.getByRole('menuitemradio',{name:'稀有度：高 → 低'}).click();
    assert.equal(await page.getByRole('button',{name:'成就排序',exact:true}).evaluate(el=>getComputedStyle(el).outlineStyle),'none',
      'Sorting also leaves no persistent accent outline after its menu closes');
    assert.deepEqual(await achievementIds(),['3','4'],'Unknown rarity stays at end in locked-only mode');
    await tabs.getByRole('tab',{name:'本体成就'}).click();
    assert.equal(await page.locator('.achievement').count(),0,'Locked-only base category has no achievements in fixture');
    assert.ok(await page.locator('.achievement-filter-empty').isVisible(),'Empty filter results have an explanation');
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'2/2',
      'Empty filtered view still shows the base completion summary');
    await tabs.getByRole('tab',{name:'DLC成就'}).click();
    assert.deepEqual(await achievementIds(),['3','4'],'Locked filter composes with DLC category');
    await tabs.getByRole('tab',{name:'全部成就'}).click();
    await filterToggle.click();
    filterMenu=page.getByRole('menu',{name:'成就筛选方式'});
    await filterMenu.getByRole('menuitemradio',{name:'全部'}).click();
    await page.getByRole('button',{name:'成就排序',exact:true}).click();
    lockedSortMenu=page.getByRole('menu',{name:'成就排序方式'});
    assert.equal(await lockedSortMenu.getByRole('menuitemradio').count(),4,
      'Restoring all achievements restores both time-based sort choices');
    await lockedSortMenu.getByRole('menuitemradio',{name:'解锁时间：新 → 旧'}).click();
    assert.deepEqual(await achievementIds(),['2','1','3','4'],'All-classes ordering returns to normal');
    const detailFilterLayout=await page.locator('.achievement-sort-row').evaluate(el=>{
      const toggles=[...el.querySelectorAll('.achievement-sort-toggle')].map(node=>node.getBoundingClientRect());
      const count=el.querySelector('.achievement-filter-count').getBoundingClientRect();
      return {sortBeforeFilter:toggles[0].x<toggles[1].x,filterBeforeCount:toggles[1].right<count.x,
       sameLine:Math.abs(toggles[0].y-toggles[1].y)<2,
       noOverflow:el.scrollWidth<=el.clientWidth+1};
    });
    assert.ok(detailFilterLayout.sortBeforeFilter&&detailFilterLayout.filterBeforeCount&&
      detailFilterLayout.sameLine&&detailFilterLayout.noOverflow,
      'Sort, filter, and count fit in the expected one-row order on desktop and mobile');
    await tabs.getByRole('tab',{name:'本体成就'}).click();
    assert.deepEqual(await achievementIds(),['2','1']);
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'2/2');
    assert.equal(await page.locator('.achievement-group').getAttribute('data-group-id'),'base');
    assert.equal(await page.getByRole('progressbar',{name:'当前成就分类完成度'}).getAttribute('aria-valuenow'),'100');
    await tabs.getByRole('tab',{name:'DLC成就'}).click();
    assert.deepEqual(await achievementIds(),['3','4']);
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'0/2');
    assert.equal(await page.getByRole('progressbar',{name:'当前成就分类完成度'}).getAttribute('aria-valuenow'),'0');
    await tabs.getByRole('tab',{name:'全部成就'}).click();
    assert.deepEqual(await achievementIds(),['2','1','3','4']);
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'2/4');
    assert.equal(await page.getByRole('progressbar',{name:'当前成就分类完成度'}).getAttribute('aria-valuenow'),'50');
    // Compact sort selector occupies the same horizontal line as the current completion count.
    const sortRow=await page.locator('.achievement-sort-row').evaluate(el=>{
      const a=el.querySelector('.achievement-sort-toggle').getBoundingClientRect(),b=el.querySelector('.achievement-filter-count').getBoundingClientRect();
      const hasMythic=!!el.querySelector('.detail-mythic-trigger');
      return {sameLine:hasMythic?Math.abs(a.bottom-b.bottom)<3:Math.abs((a.y+a.height/2)-(b.y+b.height/2))<2,
       leftFirst:a.x<b.x,sortText:el.querySelector('.achievement-sort-toggle span').textContent};
    });
    assert.equal(sortRow.sameLine,true);
    assert.equal(sortRow.leftFirst,true);
    assert.equal(sortRow.sortText,'排序');
    await page.getByRole('button',{name:'成就排序',exact:true}).click();
    const sortMenu=page.getByRole('menu',{name:'成就排序方式'});
    const selectedItem=sortMenu.getByRole('menuitemradio',{checked:true});
    assert.equal(await selectedItem.count(),1);
    const selectedStyles=await selectedItem.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,outline:getComputedStyle(el).outlineStyle,px:parseFloat(getComputedStyle(el).paddingLeft)}));
    assert.equal(selectedStyles.bg,'rgb(57, 57, 57)','Selected item uses grey background without a yellow border');
    assert.equal(selectedStyles.outline,'none');
    assert.ok(selectedStyles.px>=14,'Hover/select item leaves enough left and right padding');
    await page.keyboard.press('ArrowDown');
    assert.ok(await sortMenu.getByRole('menuitemradio').nth(1).evaluate(el=>document.activeElement===el),'Arrow keys navigate sorting choices');
    await page.keyboard.press('Escape');
    await sortMenu.waitFor({state:'hidden'});
    assert.equal(await page.getByRole('button',{name:'成就排序'}).getAttribute('aria-expanded'),'false');
    const tabPadding=await tabs.getByRole('tab').first().evaluate(el=>parseFloat(getComputedStyle(el).paddingInlineStart));
    assert.ok(tabPadding>=16,'Tab hover area has comfortable horizontal padding');
    console.log((mobile?'Mobile':'Desktop')+': PASS categorized tabs, aggregate counters, interactive sorting, and unified summary row');
    for(const row of achievementLayout){
      assert.ok(row.imageWidth>=(mobile?93:145),'Thumbnail retains a readable widescreen size');
      assert.ok(Math.abs(row.imageRatio-16/9)<.06,'Achievement thumbnail uses 16:9');
      assert.equal(row.fit,'contain','Achievement art is never distorted or cropped');
      assert.ok(row.titleSize>row.descriptionSize);
      assert.equal(row.sameRow,!mobile,'Inline rarity on desktop, stacked rarity on mobile');
      assert.ok(row.fits);
    }
    assert.ok(achievementLayout[0].icon.includes('gem'));
    assert.ok(achievementLayout[2].icon.includes('trophy'));
    assert.ok(!(await page.getByRole('dialog').innerText()).includes('玩家解锁'));
    console.log((mobile?'Mobile':'Desktop')+': PASS achievement image size, typography, inline rarity, 0/9.9/10 thresholds, unknown rarity and long wrapping');

    // Journey is unpublished pending redesign. Keep the underlying code, but no
    // route or button may expose it in either desktop or mobile game details.
    assert.equal(await page.getByRole('group',{name:'详情页面切换'}).count(),0,
      'The game journey view switch is not available on the production UI');
    assert.equal(await page.getByRole('button',{name:'游戏历程'}).count(),0,
      'No game journey entry can be clicked');
    assert.equal(await page.locator('.game-journey-content').count(),0,
      'The game journey is not mounted while disabled');
    await tabs.getByRole('tab',{name:'本体成就'}).click();
    assert.equal(await page.locator('.achievement-group').getAttribute('data-group-id'),'base',
      'The original game detail category controls remain functional');
    assert.equal(await page.getByRole('dialog').count(),1,
      'The existing game details open normally');
    console.log((mobile?'Mobile':'Desktop')+': PASS unpublished game journey and intact original details');

    await page.goBack();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    const persistedGameSort=page.getByRole('button',{name:'游戏排序',exact:true});
    await persistedGameSort.click();
    const persistedGameSortMenu=page.getByRole('menu',{name:'游戏排序方式'});
    assert.equal(await persistedGameSortMenu.getByRole('menuitemradio',{checked:true}).innerText(),'游玩时长',
      'The chosen library sort persists when navigating back from a game detail');
    await page.keyboard.press('Escape');
    assert.equal(await persistedGameSort.getAttribute('aria-expanded'),'false');
    await page.waitForFunction(y=>Math.abs(window.scrollY-y)<5,beforeDetail);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal overflow');
    const restoredSearch=page.getByRole('button',{name:'搜索游戏',exact:true});
    await restoredSearch.click();
    assert.equal(await page.getByRole('searchbox',{name:'搜索游戏名称'}).inputValue(),'Test Game 0',
      'The search query persists while collapsed and across game details');
    await page.getByRole('searchbox',{name:'搜索游戏名称'}).press('Escape');
    assert.equal(await restoredSearch.getAttribute('aria-expanded'),'false');
    await restoredSearch.click();
    await page.getByRole('button',{name:'清空游戏搜索',exact:true}).click();
    assert.equal(await page.getByRole('searchbox',{name:'搜索游戏名称'}).inputValue(),'');
    // A Mythic badge launched from the Overview recent-games rail must open the
    // matching single poster and return to the same detail when dismissed.
    await switchMainTab('概览');
    const overviewMythicCard=page.locator('.recent-game-card[data-game-id="'+chosenMythicId+'"]');
    await overviewMythicCard.waitFor();
    await overviewMythicCard.click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    assert.ok(page.url().endsWith('#overview/game/'+chosenMythicId),
      'Recent-game details preserve the Overview origin in the route');
    await page.locator('.game-detail .detail-mythic-trigger').click();
    const overviewMythicWall=page.getByRole('dialog',{name:'Mythic纪念卡'});
    await overviewMythicWall.waitFor();
    assert.ok(page.url().endsWith('#overview/game/'+chosenMythicId+'/mythic'),
      'The Overview detail Mythic badge creates a recognized poster route');
    assert.equal(await overviewMythicWall.locator('.mythic-poster.is-active').getAttribute('data-poster-game'),chosenMythicId);
    await overviewMythicWall.getByRole('button',{name:'关闭Mythic纪念卡'}).click();
    await page.getByRole('dialog',{name:/游戏详情/}).waitFor();
    assert.ok(page.url().endsWith('#overview/game/'+chosenMythicId),
      'Closing the Mythic poster returns to the originating Overview game detail');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await switchMainTab('游戏库');
    // Switching tabs from an open detail first unwinds the detail stack, then
    // replaces the base tab. Back must not reopen the abandoned game detail.
    await page.locator('.game-card').first().click();
    await page.getByRole('dialog').waitFor();
    const nestedDepth=await page.evaluate(()=>history.state.depth);
    assert.ok(nestedDepth>0,'Game detail is a nested history entry');
    await page.locator(mobile?'.mobile-nav':'.sidebar').getByRole('button',{name:'管理',exact:true}).evaluate(el=>el.click());
    await page.locator('[data-page="manage"]').waitFor();
    assert.equal(page.url().split('#')[1],'manage','Selecting another tab closes the detail and switches directly to the target tab');
    assert.equal(await page.evaluate(()=>history.state.depth),0,'A tab switch resets the nested route depth');
    assert.equal(await page.getByRole('dialog').count(),0,'The old game detail is not left open behind the new tab');
    await switchMainTab('游戏库');
    await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>history.state.depth),0,'Returning to another tab still stays at the app root');
    await restoredSearch.click();
    await page.getByRole('searchbox',{name:'搜索游戏名称'}).fill('Test Game 1');
    await page.locator('.game-library-sort .achievement-sort-toggle').click();
    assert.equal(await restoredSearch.getAttribute('aria-expanded'),'false',
      'Clicking the adjacent sort button dismisses the inline search');
    await page.keyboard.press('Escape');
    
    // Hiding is a reversible encrypted display preference, independent of fresh sync snapshots.
    const manageDisplay=async()=>{
      assert.equal(await page.locator('.toolbar').getByRole('button',{name:'管理展示',exact:true}).count(),0,
        'There is no entry for managing visibility in the game library toolbar');
      await switchMainTab('管理');
      await page.locator('[data-page="manage"]').getByRole('button',{name:'管理展示',exact:true}).click();
    };
    const returnToLibrary=async()=>{
      await switchMainTab('游戏库');
      await page.getByRole('heading',{name:'全部游戏',exact:true}).waitFor();
    };
    await manageDisplay();
    assert.equal(await page.getByText('只管理 Xbox 明确标记可见的游戏。',{exact:false}).count(),0,
      'The long display-scope explanation is removed from the Manage Display dialog');
    if(mobile){
      const filter=page.locator('.display-platform-filter'),footer=page.locator('.display-manager-footer');
      assert.ok(await filter.evaluate(el=>getComputedStyle(el).flexWrap==='nowrap'&&getComputedStyle(el).overflowX==='auto'),'Display filters are one horizontally scrollable tab row');
      assert.ok(await footer.evaluate(el=>getComputedStyle(el).position==='sticky'),'Display save actions remain sticky at the bottom of the sheet');
    }
    const displayChoices=page.locator('.display-game-choice');
    assert.ok(await displayChoices.count()>0,'Manage Display shows the available games');
    assert.equal(await displayChoices.locator('.display-game-cover').count(),await displayChoices.count(),
      'Every managed game has a compact cover before its name');
    assert.equal(await displayChoices.locator('.display-game-cover + .display-game-name').count(),await displayChoices.count(),
      'Game covers appear immediately before their corresponding names');
    assert.equal(await displayChoices.locator('.display-game-cover img').count(),await displayChoices.count(),
      'The managed-game thumbnails use the existing game artwork');
    assert.equal(await displayChoices.locator('.display-game-playtime').count(),await displayChoices.count());
    assert.ok((await displayChoices.locator('.display-game-playtime').allTextContents()).every(s=>/^(?:[\d,.]+|—) h$/.test(s)),'All managed games show cumulative playtime or unknown');
    const displayCoverBounds=await displayChoices.first().locator('.display-game-cover').evaluate(el=>{
      const r=el.getBoundingClientRect();return {width:r.width,height:r.height};
    });
    assert.ok(displayCoverBounds.width>=34&&displayCoverBounds.width<=41&&Math.abs(displayCoverBounds.width-displayCoverBounds.height)<1,
      'Manage Display uses small square cover thumbnails on desktop and mobile');
    if(mobile){
      const fonts=await page.locator('input:not([type="checkbox"]):not([type="file"]),select,textarea').evaluateAll(els=>els.filter(el=>el.getClientRects().length).map(el=>({label:el.getAttribute('aria-label'),size:parseFloat(getComputedStyle(el).fontSize)})));
      assert.ok(fonts.length>=1,'Manager search is still visible in its relocated dialog');assert.ok(fonts.every(f=>f.size>=16),JSON.stringify(fonts));
      console.log('Mobile: PASS >=16px text for relocated manager search and selection controls; pinch zoom preserved');
    }
    await page.getByRole('checkbox',{name:'显示 Test Game 1',exact:true}).uncheck();
    await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
    await page.getByRole('dialog',{name:'管理展示',exact:true}).waitFor({state:'hidden'});
    await returnToLibrary();
    assert.equal(await page.locator('.game-card[data-game-id="101"]').count(),0);
    await switchMainTab('概览');
    assert.equal(await page.locator('.stats').innerText(),statsBeforeHiding,'Hiding never changes aggregate statistics');
    assert.equal(await page.locator('.game-card[data-game-id="101"]').count(),0);
    activeEnvelope=await encryptVault(await decryptVault(envelope,password),password);
    await unlock('#library');
    await page.locator('.game-card').first().waitFor();
    assert.equal(await page.locator('.game-card[data-game-id="101"]').count(),0,'Hidden choice survives a fresh encrypted snapshot');
    assert.equal(await page.locator('.game-card').count(),11);
    const storedPreference=await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('playlog-display-encrypted-v1:')).map(key=>localStorage.getItem(key)));
    assert.equal(storedPreference.length,1);assert.ok(!storedPreference[0].includes('hiddenGameIds'));
    await manageDisplay();
    await page.getByRole('checkbox',{name:'仅看已隐藏',exact:true}).check();
    assert.equal(await page.locator('.display-game-choice').count(),1);
    await page.getByRole('checkbox',{name:'显示 Test Game 1',exact:true}).click();
    await page.locator('.display-game-choice').waitFor({state:'hidden'});
    await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
    await page.getByRole('dialog',{name:'管理展示',exact:true}).waitFor({state:'hidden'});
    await returnToLibrary();
    assert.equal(await page.locator('.game-card').count(),12);
    await manageDisplay();
    for(const checkbox of await page.locator('.display-game-choice input').all())await checkbox.uncheck();
    await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
    await page.getByRole('dialog',{name:'管理展示',exact:true}).waitFor({state:'hidden'});
    await returnToLibrary();
    await page.getByRole('heading',{name:'所有游戏已隐藏',exact:true}).waitFor();
    await manageDisplay();
    await page.getByRole('button',{name:'全部展示',exact:true}).click();
    await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
    await page.getByRole('dialog',{name:'管理展示',exact:true}).waitFor({state:'hidden'});
    await returnToLibrary();
    assert.equal(await page.locator('.game-card').count(),12);
    await manageDisplay();
    await page.getByRole('checkbox',{name:'显示 Test Game 1',exact:true}).uncheck();
    await page.getByRole('button',{name:'取消',exact:true}).click();
    await returnToLibrary();
    assert.equal(await page.locator('.game-card[data-game-id="101"]').count(),1,'Cancel keeps the saved selection');
    console.log((mobile?'Mobile':'Desktop')+': PASS encrypted hide/restore preferences, unchanged statistics, new snapshot persistence, hide-all recovery and cancel');
    // Official Xbox hiding is independent from reversible local preferences.
    const officialPayload=await decryptVault(envelope,password);
    officialPayload.records[0].source='Xbox';
    for(const game of officialPayload.records[0].games)game.officialHidden=false;
    officialPayload.records[0].games.find(g=>g.id==='102').officialHidden=true;
    delete officialPayload.records[0].games.find(g=>g.id==='103').officialHidden;
    activeEnvelope=await encryptVault(officialPayload,password);
    await unlock('#library');
    await page.locator('.game-card').first().waitFor();
    assert.equal(await page.locator('.game-card[data-game-id="102"]').count(),0,'Officially hidden game is not listed');
    assert.equal(await page.locator('.game-card[data-game-id="103"]').count(),0,'Missing official visibility also hides the game');
    assert.equal(await page.locator('.game-card').count(),10,'Only explicit official-visible games appear');
    await manageDisplay();
    assert.equal(await page.getByRole('checkbox',{name:'显示 Test Game 2',exact:true}).count(),0,'Officially hidden game is not manageable');
    assert.equal(await page.getByRole('checkbox',{name:'显示 Test Game 3',exact:true}).count(),0,'Missing visibility title also excluded from manager');
    assert.equal(await page.locator('.display-game-choice').count(),10,'Manager only contains explicit official-visible games');
    await page.getByRole('checkbox',{name:'显示 Test Game 1',exact:true}).uncheck();
    await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
    await page.getByRole('dialog',{name:'管理展示',exact:true}).waitFor({state:'hidden'});
    await returnToLibrary();
    await page.locator('.game-card[data-game-id="101"]').waitFor({state:'detached'});
    assert.equal(await page.locator('.game-card').count(),9,'Manual hiding applies to remaining official-visible games');
    await switchMainTab('概览');
    assert.equal(await page.locator('.stats').innerText(),statsBeforeHiding,'Official and local hiding never change totals');
    await switchMainTab('游戏库');
    await manageDisplay();
    await page.getByRole('button',{name:'全部展示',exact:true}).click();
    await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
    await page.getByRole('dialog',{name:'管理展示',exact:true}).waitFor({state:'hidden'});
    await returnToLibrary();
    await page.locator('.game-card[data-game-id="101"]').waitFor();
    activeEnvelope=envelope;
    await unlock('#library');
    await page.locator('.game-card').first().waitFor();
    assert.equal(await page.locator('.game-card').count(),12,'Officially unhidden game returns when Xbox snapshot updates');
    console.log((mobile?'Mobile':'Desktop')+': PASS official hiding, manual hiding, history totals and unhide restoration through Management');
    // When the title has no verified base/DLC classification, there are no tabs.
    const uncategorized=await decryptVault(envelope,password);
    const noGroup=uncategorized.records[0].games.find(g=>g.id==='101');
    noGroup.groupStatus='unavailable';delete noGroup.groups;
    activeEnvelope=await encryptVault(uncategorized,password);
    await unlock('#library');
    await page.locator('.game-card[data-game-id="101"]').click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await page.getByRole('tablist',{name:'成就分类'}).count(),0,'No classification means no category tabs');
    assert.equal(await page.locator('.achievement-sort-row').count(),1,'Sorting is directly under summary when there are no tabs');
    assert.equal(await page.locator('.achievement-filter-count').innerText(),'2/4');
    assert.equal(await page.locator('.achievement-list .achievement').count(),4);
    await page.getByRole('button',{name:'成就排序'}).click();
    await page.getByRole('menu',{name:'成就排序方式'}).getByRole('menuitemradio',{name:'解锁时间：旧 → 新'}).click();
    assert.deepEqual(await page.locator('.achievement').evaluateAll(rows=>rows.map(r=>r.dataset.achievementId)),['1','2','3','4']);
    await page.keyboard.press('Escape');
    activeEnvelope=envelope;
    await unlock('#library');
    console.log((mobile?'Mobile':'Desktop')+': PASS unclassified game omits tabs and retains functional sort and completion');
    if(mobile){
      const firePull=async({startX=180,endX=180,startY=95,endY=255}={})=>{
        await page.evaluate(({startX,endX,startY,endY})=>{
          const send=(type,x,y,ending=false)=>{
            const point=new Touch({identifier:1,target:document.body,clientX:x,clientY:y});
            window.dispatchEvent(new TouchEvent(type,{
              touches:ending?[]:[point],changedTouches:[point],bubbles:true,cancelable:true
            }));
          };
          send('touchstart',startX,startY);
          send('touchmove',endX,endY);
          send('touchend',endX,endY,true);
        },{startX,endX,startY,endY});
      };
      // This fixture may be too short for a wheel gesture to show the
      // auto-hidden nav. Trigger its real React click handler directly.
      await page.locator('nav.mobile-nav button').first().evaluate(button=>button.click());
      await page.locator('.recent-game-card').first().waitFor();
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.locator('[data-pull-refresh="refreshing"]').waitFor({state:'hidden'});
      await firePull({endX:340,endY:104});
      assert.equal(await page.locator('[data-pull-refresh="refreshing"]').count(),0,
        'Horizontal swipes at top must not start refresh');
      await page.locator('.pull-refresh-indicator').waitFor({state:'hidden'});
      // A child may consume the end of a pull. A later excluded input gesture must not
      // inherit the old pull coordinates or accidentally trigger a refresh.
      await page.evaluate(()=>{
        const target=document.createElement('div'),input=document.createElement('input');
        document.body.append(target,input);
        target.addEventListener('touchend',e=>e.stopPropagation());
        const send=(el,type,id,y,ending=false)=>{
          const point=new Touch({identifier:id,target:el,clientX:180,clientY:y});
          el.dispatchEvent(new TouchEvent(type,{touches:ending?[]:[point],changedTouches:[point],bubbles:true,cancelable:true}));
        };
        send(target,'touchstart',11,80);send(target,'touchmove',11,120);send(target,'touchend',11,120,true);
        send(input,'touchstart',12,80);send(input,'touchmove',12,250);send(input,'touchend',12,250,true);
        target.remove();input.remove();
      });
      assert.equal(await page.locator('.pull-refresh-indicator').count(),0,'Consumed touchend cannot leave a stale pull active on an excluded input');
      const updated=await decryptVault(envelope,password);
      updated.records[0].at='2026-11-02T01:00:00Z';
      updated.records[0].games[0].minutes=180;
      activeEnvelope=await encryptVault(updated,password);
      await firePull();
      await page.locator('.recent-game-card').first().getByText('累计游玩 3 h').waitFor();
      await page.locator('[data-pull-refresh="done"]').waitFor({timeout:15000});
      assert.equal(await page.locator('[data-pull-refresh="done"]').count(),1,
        'Pull-to-refresh updates new encrypted Xbox data without reloading or locking the page');
      assert.ok(page.url().endsWith('#overview'),'In-place data refresh preserves the active page');
      assert.equal(await page.locator('input[type="password"]').count(),0,'Pulling never requests the password again');
      const bar=page.locator('.mobile-nav');
      assert.equal(await page.locator('body > nav.mobile-nav').count(),1);
      async function hiddenThenWake(){
        await page.waitForFunction(()=>!document.querySelector('.mobile-nav')?.classList.contains('is-visible'),null,{timeout:5000});
        await firePull({startY:160,endY:130});
        await page.waitForFunction(()=>document.querySelector('.mobile-nav')?.classList.contains('is-visible'));
        assert.equal(await bar.evaluate(el=>getComputedStyle(el).pointerEvents),'auto','A fresh vertical gesture wakes the tab after refresh');
      }
      await bar.evaluate(el=>window.dispatchEvent(new Event('playlog-refresh-end')));
      await hiddenThenWake();
      await page.waitForFunction(()=>{
        const nav=document.querySelector('.mobile-nav');
        return nav.classList.contains('is-visible')&&getComputedStyle(nav).transform==='none'&&getComputedStyle(nav).opacity==='1';
      },null,{timeout:1800});
      await page.evaluate(()=>window.scrollTo(0,0));
      // Cancel an armed pull without refreshing, then exercise the pointer-only recovery path.
      await page.locator('.pull-refresh-indicator').waitFor({state:'hidden'});
      await page.evaluate(()=>{
        const send=(type,y,ending=false)=>{
          const point=new Touch({identifier:13,target:document.body,clientX:180,clientY:y});
          document.body.dispatchEvent(new TouchEvent(type,{touches:ending?[]:[point],changedTouches:[point],bubbles:true,cancelable:true}));
        };
        send('touchstart',80);send('touchmove',250);send('touchcancel',250,true);
      });
      assert.equal(await page.locator('.pull-refresh-indicator').count(),0,'Canceled pull does not refresh or leave its indicator behind');
      await page.waitForFunction(()=>!document.querySelector('.mobile-nav')?.classList.contains('is-visible'),null,{timeout:5000});
      await page.evaluate(()=>{
        const send=(type,y)=>document.body.dispatchEvent(new PointerEvent(type,{pointerId:21,pointerType:'touch',isPrimary:true,clientX:180,clientY:y,bubbles:true}));
        send('pointerdown',160);send('pointermove',130);send('pointerup',130);
      });
      await page.waitForFunction(()=>document.querySelector('.mobile-nav')?.classList.contains('is-visible'));
      assert.equal(await bar.evaluate(el=>getComputedStyle(el).pointerEvents),'auto','Touch pointer movement can recover navigation without TouchEvents');
      const failVersion=route=>route.abort('failed');
      await page.route('**/version.json?check=*',failVersion);
      await firePull();
      await page.locator('[data-pull-refresh="error"]').waitFor();
      await hiddenThenWake();
      await page.unroute('**/version.json?check=*',failVersion);
      await firePull();
      await page.locator('[data-pull-refresh="done"]').waitFor({timeout:15000});
      await hiddenThenWake();
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
      const diagnosticBatches=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('playlog-nav-diagnostics-v2:')).map(k=>JSON.parse(localStorage.getItem(k))));
      const diagnosticEntries=diagnosticBatches.flatMap(b=>b.events);
      for(const kind of ['heartbeat','show','commit','render','refresh-start','refresh-result','refresh-end'])assert.ok(diagnosticEntries.some(e=>e[1]===kind),'Diagnostic recording includes '+kind);
      assert.ok(diagnosticEntries.every(e=>e.slice(2).every(v=>typeof v==='number')),'Diagnostic data contains only allowlisted event names and numeric state');
      assert.ok(diagnosticBatches.every(b=>b.schema===2&&b.events.every((e,i)=>Number.isSafeInteger(e.at(-1))&&(!i||e.at(-1)>b.events[i-1].at(-1)))),'Diagnostic batches have strictly increasing sequence numbers');
      assert.ok(diagnosticEntries.some(e=>e[1]==='render'&&e[2]>=0&&e.length===18),'Render includes translation within Worker size limit');
      assert.ok(diagnosticEntries.every(e=>e.length<=18));
      assert.ok(diagnosticEntries.some(e=>e[1]==='render'&&e[2]===-5&&e[3]===15),'All four tab positions hit the navigation');
      const pulses=diagnosticEntries.filter(e=>e[1]==='heartbeat');
      assert.ok(pulses.length>=2&&pulses.some(e=>e[2]>=4000),'Independent periodic heartbeat runs without a navigation state change');
      console.log('Mobile: PASS sampled diagnostic event capture, independent heartbeat, sequencing and local persistence');
      console.log('Mobile: PASS navigation recovery after completed, canceled, failed and repeated pulls');
      activeEnvelope=envelope;
      await unlock('#library');
      console.log('Mobile: PASS top pull, horizontal swipe guard and encrypted data update without sign-in');
    }
    // Remembered credentials survive a reload and a new snapshot's random salt.
    async function signInRemembered(){
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('checkbox',{name:'在此设备记住我（30天）',exact:true}).check();
      await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
      await page.locator('.app-page-heading .page-account').waitFor();
    }
    await page.reload();
    await page.locator('input[type="password"]').waitFor();
    await signInRemembered();
    const savedInfo=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('playlog-device-v1',1);
      request.onsuccess=()=>{
        const db=request.result,read=db.transaction('credentials').objectStore('credentials').get('remembered');
        read.onsuccess=()=>{const value=read.result;resolve({extractable:value.key.extractable,expires:value.expires,encrypted:value.ciphertext instanceof ArrayBuffer});db.close();};
        read.onerror=()=>reject(read.error);
      };
      request.onerror=()=>reject(request.error);
    }));
    assert.equal(savedInfo.extractable,false);
    assert.equal(savedInfo.encrypted,true);
    const browserNow=await page.evaluate(()=>Date.now());
    assert.ok(savedInfo.expires>browserNow+29*24*60*60*1000);
    activeEnvelope=await encryptVault(await decryptVault(envelope,password),password);
    await page.reload();
    await page.locator('.app-page-heading .page-account').waitFor();
    assert.equal(await page.locator('input[type="password"]').count(),0);
    if(mobile){
      // Simulate a release published while the PWA is open. The version
      // mismatch reloads the shell, and explicit remembered-device consent
      // restores the unlock automatically after navigation.
      await page.locator('[data-pull-refresh="refreshing"]').waitFor({state:'hidden'});
      await page.route('**/version.json?check=*',route=>route.fulfill({json:{version:'new-release-test'}}));
      await page.evaluate(()=>{
        window.scrollTo(0,0);
        const make=(type,y,end=false)=>{
          const point=new Touch({identifier:1,target:document.body,clientX:160,clientY:y});
          window.dispatchEvent(new TouchEvent(type,{touches:end?[]:[point],changedTouches:[point],bubbles:true,cancelable:true}));
        };
        make('touchstart',80);make('touchmove',250);make('touchend',250,true);
      });
      await page.waitForEvent('framenavigated',{timeout:18000});
      await page.locator('.app-page-heading .page-account').waitFor();
      assert.equal(await page.locator('input[type="password"]').count(),0,
        'New release automatically reloads and restores explicitly remembered login');
      await page.unroute('**/version.json?check=*');
      console.log('Mobile: PASS PWA version upgrade via pull without another login');
    }
    // Simulate clearing remembered-device consent without exposing a manual lock UI.
    await page.evaluate(()=>localStorage.setItem('playlog-device-disabled-v1','1'));
    await page.reload();
    await page.locator('input[type="password"]').waitFor();
    await page.reload();
    await page.locator('input[type="password"]').waitFor();
    await signInRemembered();
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('playlog-device-v1',1);
      request.onsuccess=()=>{
        const db=request.result,tx=db.transaction('credentials','readwrite'),store=tx.objectStore('credentials'),read=store.get('remembered');
        read.onsuccess=()=>store.put({...read.result,expires:Date.now()-1},'remembered');
        tx.oncomplete=()=>{db.close();resolve(true);};
        tx.onerror=()=>reject(tx.error);
      };
      request.onerror=()=>reject(request.error);
    }));
    await page.reload();
    await page.locator('input[type="password"]').waitFor();
    await signInRemembered();
    activeEnvelope=await encryptVault(await decryptVault(envelope,password),'changed-fixture-password');
    await page.reload();
    await page.locator('.app-page-heading .page-account').waitFor();
    await page.locator(mobile?'nav.mobile-nav':'aside.sidebar nav').getByRole('button',{name:'游戏库',exact:true}).evaluate(button=>button.click());
    await page.locator('.game-card, .recent-game-card').first().waitFor();
    assert.ok(await page.locator('.game-card, .recent-game-card').count()>0,
      'A password rotation in the cloud cannot lock the user out of previously decrypted encrypted history');
    await page.locator('[data-pull-refresh="error"]').waitFor();
    assert.equal(await page.locator('.alert.success').count(),0,'Startup errors never create a persistent success banner');
    // When no valid cached archive remains, a remembered old password must not unlock new cloud ciphertext.
    await clearCachedEnvelope();
    await page.reload();
    await page.locator('input[type="password"]').waitFor();
    await page.getByRole('alert').filter({hasText:'记住的密码已失效'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log((mobile?'Mobile':'Desktop')+': PASS all games, browser back/forward, back button, scroll restoration, direct link fallback, full-frame high resolution covers with working image fallback, remembered unlock, fresh encrypted snapshot, cleared remembered consent, expiry, changed password');
    await context.close();
  }

}
