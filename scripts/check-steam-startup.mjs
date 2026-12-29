import assert from 'node:assert/strict';
import {encryptVault,decryptVault} from '../src/crypto.ts';
import cartridgeWorker from '../cloudflare-sync/cartridge-preferences.mjs';
import {deriveNintendoOwnerProof,nintendoOwnerProofDigest} from '../src/nintendo-auth-session.ts';
async function checkBadge(container,layout,expectedSrc){
 const art=container.locator('.steam-perfect-game-icon');
 assert.equal(await art.count(),1);
 assert.equal(await art.getAttribute('data-steam-layout'),layout);
 assert.equal(await art.getAttribute('data-steam-badge'),'complete');
 assert.deepEqual(await art.locator('[data-steam-part]').evaluateAll(els=>els.map(el=>el.dataset.steamPart)),layout==='cover'?['left','right','ribbon','medal']:['ribbon','medal']);
 const props=await art.evaluate(async svg=>{
  const url=svg.querySelector('defs image').getAttribute('href');
  const img=new Image();img.src=url;await img.decode();
  const response=await fetch(url);
  return {type:response.headers.get('content-type'),ok:response.ok,src:img.src,width:img.naturalWidth,height:img.naturalHeight};
 });
 assert.ok(props.ok&&props.type?.includes('image/webp'));
 assert.equal(props.width,960);assert.equal(props.height,394);
 if(expectedSrc)assert.equal(props.src,expectedSrc,'Every layout uses the supplied artwork');
 return props.src;
}
async function checkCoverGeometry(cover,detail){
 const geometry=await cover.evaluate(el=>{
  const art=el.querySelector('.steam-perfect-game-icon'),r=art.getBoundingClientRect(),c=el.getBoundingClientRect();
  const point=(part,x,y)=>new DOMPoint(x,y).matrixTransform(art.querySelector('[data-steam-part='+part+']').getScreenCTM());
  const base=point('medal',480,290),top=point('medal',480,0);
  const leftRoot=point('left',365,300),rightRoot=point('right',595,300);
  const ribbonTip=point('ribbon',436,378);
  return {width:r.width,coverWidth:c.width,frameBottom:c.bottom,medalBottom:base.y,medalHeight:base.y-top.y,medalX:base.x,leftRootX:leftRoot.x,leftRootY:leftRoot.y,rightRootX:rightRoot.x,rightRootY:rightRoot.y,ribbonTip:ribbonTip.y};
 });
 assert.ok(Math.abs(geometry.medalBottom-geometry.frameBottom)<=2,'Medal lower edge meets the cover frame: '+JSON.stringify(geometry));
 assert.ok(geometry.ribbonTip>geometry.frameBottom&&geometry.ribbonTip-geometry.medalBottom>geometry.medalHeight*.2,'Ribbon tails extend naturally below the frame: '+JSON.stringify(geometry));
 for(const side of ['left','right']){
  const dx=Math.abs(geometry[side+'RootX']-geometry.medalX),dy=geometry.medalBottom-geometry[side+'RootY'];
  assert.ok(dx>=geometry.medalHeight*.25&&dx<=geometry.medalHeight*.48&&dy>=geometry.medalHeight*.04&&dy<=geometry.medalHeight*.24,'Laurel roots join the lower medal/ribbon junction: '+JSON.stringify(geometry));
 }
 if(detail)assert.ok(Math.abs(geometry.width-112)<1,'Detail keeps its previous ornament width');
 else assert.ok(geometry.width<=geometry.coverWidth*.77,'Library keeps its previous ornament width');
}
async function checkCardGeometry(card,emblemClass,portraitClass,greetingClass){
 const geometry=await card.evaluate((el,classes)=>{
  const emblem=el.querySelector(classes[0]),portrait=el.querySelector(classes[1]),greeting=el.querySelector(classes[2]);
  const art=emblem.querySelector('.steam-perfect-game-icon'),medal=art.querySelector('[data-steam-part=medal]');
  const rect=n=>n.getBoundingClientRect();
  return {artWidth:rect(art).width,portraitWidth:rect(portrait).width,medalWidth:medal.width.baseVal.value*Math.hypot(art.getScreenCTM().a,art.getScreenCTM().b),emblemWidth:rect(emblem).width,bottom:rect(art).bottom,greetingTop:rect(greeting).top};
 },[emblemClass,portraitClass,greetingClass]);
 assert.ok(geometry.artWidth<geometry.portraitWidth,'The badge remains within the portrait width');
 assert.ok(geometry.medalWidth>=geometry.emblemWidth*.85&&geometry.medalWidth<=geometry.emblemWidth*1.02,'The central medal matches the Xbox emblem visual weight: '+JSON.stringify(geometry));
 assert.ok(geometry.bottom<=geometry.greetingTop+1,'The medal must not invade the congratulation line: '+JSON.stringify(geometry));
}
async function checkBareFrame(container){
 const style=await container.evaluate(el=>{const s=getComputedStyle(el);return {border:s.borderTopWidth,background:s.backgroundImage,color:s.backgroundColor,shadow:s.boxShadow}});
 assert.equal(style.border,'0px');assert.equal(style.background,'none');assert.equal(style.color,'rgba(0, 0, 0, 0)');assert.equal(style.shadow,'none');
}
export async function runSteamStartupChecks({browser,envelope,password}){
 const now=new Date().toISOString();
 const item={id:'a',name:'Fixture award',description:'',icon:null,lockedIcon:null,unlocked:true,unlockedAt:now,rarity:4};
 const progress={total:1,unlocked:1,items:[item],groups:[],groupStatus:'unavailable'};
 const row={appid:42,name:'Steam startup fixture',minutes:90,lastPlayed:now,score:89,header:null,capsule:null,libraryPortrait:'https://cdn.cloudflare.steamstatic.com/steam/apps/42/library_600x900.jpg',accounts:[1],completionAccount:1,achievements:progress,accountRecords:[{account:1,minutes:90,lastPlayed:now,achievements:progress}]};
 const steam=await encryptVault({schemaVersion:1,platform:'Steam',complete:true,checkedAt:now,accounts:[{account:1,status:'ok'}],games:[row],history:[{at:now,mechanism:'schedule',games:1}]},password,2);
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const page=await context.newPage();let reads=0,available=false;
  const cloudStore=new Map(),ownerDigest=await nintendoOwnerProofDigest(await deriveNintendoOwnerProof(password));
  const workerEnv={OWNER_VERIFIER:{get:async k=>k==='nintendo:owner-proof-digest'?ownerDigest:null},CARTRIDGE_PREFS:{get:async k=>cloudStore.get(k)||null,put:async(k,v)=>{cloudStore.set(k,v);}}};
  try{
   await page.route('https://playlog-cartridges.example.test/**',async route=>{const req=route.request();const response=await cartridgeWorker.fetch(new Request(req.url(),{method:req.method(),headers:{Origin:'http://127.0.0.1:4173'},...(req.method()==='POST'?{body:req.postData()}:{} )}),workerEnv);await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});});
   await page.route('**/vault.json*',r=>r.fulfill({json:envelope}));
   await page.route('**/nintendo-vault.json*',r=>r.fulfill({status:404,body:''}));
   await page.route('**/playstation-vault.json*',r=>r.fulfill({status:404,body:''}));
   await page.route('https://cdn.cloudflare.steamstatic.com/**',r=>r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900"><rect width="600" height="900" fill="#23465d"/><circle cx="300" cy="300" r="180" fill="#78b9e8"/></svg>'}));
   await page.route('**/steam-vault.json*',r=>{reads++;return available?r.fulfill({json:steam}):r.fulfill({status:503,body:''});});
   await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true}}));
   let dispatched=null;
   await page.route('**/api/steam/sync/dispatch',async r=>{dispatched=r.request().postDataJSON();return r.fulfill({json:{ok:true,requestId:dispatched.requestId}});});
   await page.route('https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/**',r=>r.fulfill({json:{workflow_runs:[]}}));
   await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#overview');
   await page.getByLabel('应用访问密码').fill(password);
   await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
   await page.waitForFunction(()=>document.querySelector('.odyssey-marker[data-platform=xbox]'));
   await page.waitForFunction(()=>document.querySelector('.platform-overview'));
   await page.evaluate(()=>location.hash='#library');
   await page.getByText('Steam 档案暂未读取成功，其他平台不受影响。').waitFor();
   assert.ok(reads>0,'Steam starts from overview, even without visiting the library');
   available=true;
   await page.getByRole('button',{name:'重试',exact:true}).click();
   await page.locator('.game-card[data-game-id="steam:42"]').waitFor();
   const originalViewport=page.viewportSize();
   if(width<700)await page.setViewportSize({width:375,height:844});
   for(const theme of ['light','dark']){
    const currentTheme=await page.locator('html').getAttribute('data-theme');
    if(currentTheme!==theme)await page.locator('.theme-toggle').click();
    const heading=page.locator('.library-page-heading');
    assert.equal(await heading.locator('.library-collection-entry svg[data-collection-mark]').count(),3);
    assert.ok(await heading.evaluate(el=>{const a=el.querySelector('.page-heading-actions').getBoundingClientRect(),b=el.querySelector('.page-account').getBoundingClientRect(),r=el.getBoundingClientRect();return a.right<=b.left+1&&b.right<=r.right+1&&Math.abs(a.top+a.height/2-b.top-b.height/2)<2;}),'Header fits in one row');
    const trigger=page.getByRole('button',{name:'筛选游戏',exact:true});
    const toolbar=page.locator('.library-games-panel>.toolbar');
    assert.ok(await toolbar.evaluate(el=>{const a=el.querySelector('.library-platform-pills').getBoundingClientRect(),b=el.querySelector('.library-toolbar-actions').getBoundingClientRect(),r=el.getBoundingClientRect();return a.right<=b.left+1&&b.right<=r.right+1&&Math.abs(a.top+a.height/2-b.top-b.height/2)<2;}),'Toolbar fits one row');
    await trigger.click();
    const menu=page.getByRole('menu',{name:'游戏进度筛选'});
    assert.deepEqual(await menu.getByRole('menuitemradio').allTextContents(),['全部','未完成','本体达成','全成就']);
    assert.equal(await menu.getByRole('menuitemradio',{checked:true}).innerText(),'全部');
    assert.ok(await menu.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}));
    await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
    await trigger.click();await menu.getByRole('menuitemradio',{name:'全成就',exact:true}).click();
    assert.equal(await trigger.locator('.library-filter-dot').count(),1);
    await trigger.click();assert.equal(await menu.getByRole('menuitemradio',{checked:true}).innerText(),'全成就');
    await menu.getByRole('menuitemradio',{name:'全部',exact:true}).click();
    assert.equal(await trigger.locator('.library-filter-dot').count(),0);
   }
   await page.setViewportSize(originalViewport);
   await page.locator('.library-platform-pills').getByRole('button',{name:'Steam',exact:true}).click();
   assert.equal(await page.locator('.game-card').count(),1);
   assert.equal(await page.locator('.steam-account-filter-row').count(),0);
   const square=page.locator('.game-card[data-game-id="steam:42"] .steam-cover');
   const steamCard=page.locator('.game-card[data-game-id="steam:42"]');
   assert.equal(await steamCard.getAttribute('data-mythic'),'true');
   assert.equal(await steamCard.getAttribute('data-apex'),null);
   assert.equal(await steamCard.locator('.progress.complete').count(),1);
   assert.equal(await square.evaluate(el=>el.classList.contains('completion-frame')),true);
   const badgeSrc=await checkBadge(square,'cover');await checkCoverGeometry(square,false);
   assert.equal(await square.locator('[data-laurel-variant=cover]').count(),1);
   await page.locator('.game-card[data-game-id="steam:42"]').click();
   const wide=page.locator('.steam-detail .steam-cover.detail-cover');
   await checkBadge(wide,'cover',badgeSrc);await checkCoverGeometry(wide,true);
   assert.equal(await wide.locator('[data-laurel-variant=cover]').count(),1,'The detail cover also includes the full laurel badge');
   const trigger=page.locator('.steam-detail .detail-summary .detail-mythic-trigger');
   await checkBadge(trigger,'compact',badgeSrc);
   assert.equal(await trigger.locator('.detail-mythic-label').textContent(),'Perfect Game');
   assert.equal(await trigger.locator('.detail-mythic-label').isVisible(),width>700);
   const pill=await trigger.evaluate(el=>{const s=getComputedStyle(el);return {radius:parseFloat(s.borderTopLeftRadius),border:s.borderTopWidth,background:s.backgroundImage};});
   assert.ok(pill.radius>=15&&pill.border==='1px'&&pill.background!=='none','Steam uses the shared clickable pill rather than a bare image');
   const small=await trigger.locator('.steam-perfect-game-icon').boundingBox();assert.ok(small.width<=30&&small.height<=24.1,'Compact badge fits the statistics row');
   assert.ok(await trigger.evaluate(el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();return r.right<=p.right+1&&r.left>=p.left-1;}),'The detail badge remains inside the statistics row');

   const art=page.locator('.steam-detail .achievement-image').first();await art.waitFor();
   const box=await art.boundingBox();assert.ok(Math.abs(box.width-(width<=700?72:84))<1&&Math.abs(box.width-box.height)<1);
   await page.getByRole('button',{name:'打开 Steam startup fixture 的Perfect Game纪念卡'}).click();
   const poster=page.locator('.mythic-poster[data-platform="steam"]');await poster.waitFor();
   assert.equal(await poster.locator('.mythic-poster-caption span').first().innerText(),'PERFECT GAME');
   const posterEmblem=poster.locator('.mythic-poster-emblem');
   await checkBadge(posterEmblem,'card',badgeSrc);await checkBareFrame(posterEmblem);
   await checkCardGeometry(poster,'.mythic-poster-emblem','.mythic-poster-portrait','.mythic-poster-congratulations');
   assert.equal(await posterEmblem.locator('.has-laurel,[data-laurel-variant]').count(),0,'Memorial cards have no laurel branches');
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
   await checkBadge(galleryEmblem,'card',badgeSrc);await checkBareFrame(galleryEmblem);
   await checkCardGeometry(galleryCard,'.mythic-showcase-emblem','.mythic-showcase-portrait','.mythic-showcase-greeting');
   assert.equal(await galleryEmblem.locator('.has-laurel,[data-laurel-variant]').count(),0,'Memorial gallery has no laurel branches');
   assert.equal(await page.locator('.mythic-showcase-hero h1').innerText(),'纪念墙');
   assert.equal(await galleryCard.locator('.mythic-showcase-card-caption span').first().innerText(),'PERFECT GAME');
   assert.equal(await galleryCard.locator('.mythic-showcase-player span').innerText(),'Test Player');
   assert.ok((await galleryCard.locator('.mythic-showcase-player img').getAttribute('src')).endsWith('avatar-cached.svg'));
   await page.evaluate(()=>location.hash='#overview');
   const overview=page.locator('.platform-overview');
    await overview.locator('.odyssey-marker[data-platform=steam]').waitFor();
    await overview.scrollIntoViewIfNeeded();
    assert.equal(await overview.locator('[data-overview-total]').count(),2);
    assert.equal(await overview.locator('.odyssey-corner').count(),0);
    assert.equal(await overview.locator('.odyssey-honor').count(),0);
    for(const theme of ['light','dark']){
     if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle').click();
     await overview.locator('.odyssey-marker[data-platform=steam]').click();
     assert.equal(await overview.locator('.odyssey-center [data-metric=games]').innerText(),'1');
     assert.equal(await overview.locator('.odyssey-marker[data-dimmed=true]').count(),await overview.locator('.odyssey-marker').count()-1);
     await checkBadge(overview.locator('.odyssey-honor'),'compact',badgeSrc);
     await overview.locator('.odyssey-center').click();
     await overview.locator('.odyssey-marker[data-platform=xbox]').click();
     await overview.locator('.odyssey-honor .mythic-badge-art img.is-ready').waitFor();
     assert.ok(await overview.locator('.odyssey-honor img').evaluate(img=>img.naturalWidth===360&&img.src.startsWith('data:image/png;base64,')));
     await overview.locator('.odyssey-center').click();
     assert.ok(await overview.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth),'Odyssey fits '+theme);
    }
   await page.evaluate(()=>location.hash='#manage');
   const manage=page.locator('.platform-sync-card[data-platform=steam]');
   await manage.waitFor();
   assert.ok((await manage.innerText()).includes('1 款'));
   await page.locator('.sync-history-row[data-platform=steam]').waitFor();
   assert.equal(await page.locator('.sync-history-row[data-platform=steam]').count(),1);
   assert.ok((await page.locator('.sync-history-row[data-platform=steam]').innerText()).includes('自动同步'));
   assert.equal(await page.locator('.display-management-section [aria-label="Steam 封面管理"]').count(),0);
   await manage.getByRole('button',{name:'Steam 封面管理'}).click();
   const covers=page.locator('.steam-cover-manager');
   await covers.waitFor();
   assert.equal(await covers.locator('.managed-game-hidden').count(),0);
   const coverDescription=page.viewportSize().width<=700?'保留 5 张候选，点击即可更换封面（自动云端同步）':'保留 5 张候选，点击即可更换游戏库与详情页封面。';
   assert.equal(await covers.getByText(coverDescription,{exact:true}).count(),1);
   if(page.viewportSize().width<=700){
    const sheet=await covers.evaluate(el=>{const r=el.getBoundingClientRect(),title=el.querySelector('.dialog-toolbar-title').getBoundingClientRect(),close=el.querySelector('.dialog-toolbar .close').getBoundingClientRect(),selected=el.querySelector('.steam-cover-management-option[aria-pressed=true]');return {left:r.left,width:r.width,bottom:r.bottom,titleTop:title.top,closeTop:close.top,selectedBorder:selected?getComputedStyle(selected).borderTopColor:null,accent:(()=>{const probe=document.createElement('span');probe.style.color='var(--accent-text)';document.body.append(probe);const value=getComputedStyle(probe).color;probe.remove();return value;})()};});
    assert.ok(sheet.left===0&&sheet.width===page.viewportSize().width&&Math.abs(sheet.bottom-page.viewportSize().height)<1&&Math.abs(sheet.titleTop-sheet.closeTop)<10,'Steam cover manager uses the unified mobile bottom sheet');
    if(sheet.selectedBorder)assert.equal(sheet.selectedBorder,sheet.accent,'Selected Steam cover uses the brand accent instead of the system blue');
   }
   await page.keyboard.press('Escape');
   await covers.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'管理展示',exact:true}).click();
   const choice=page.locator('.display-game-choice').filter({has:page.getByRole('checkbox',{name:'显示 Steam startup fixture',exact:true})});
   assert.equal(await choice.locator('.display-game-playtime').innerText(),'1.5 h');
   await choice.getByRole('checkbox').uncheck();
   await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
   await page.getByRole('dialog',{name:'管理展示'}).waitFor({state:'hidden'});
   await manage.getByRole('button',{name:'Steam 封面管理'}).click();
   await covers.waitFor();
   assert.equal(await covers.locator('[data-managed-game-id="42"] .managed-game-hidden').innerText(),'已隐藏');
   await page.keyboard.press('Escape');await covers.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'管理展示',exact:true}).click();
   await page.getByRole('checkbox',{name:'显示 Steam startup fixture',exact:true}).check();
   await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
   await page.getByRole('dialog',{name:'管理展示'}).waitFor({state:'hidden'});
   await manage.getByRole('button',{name:'立即同步',exact:true}).click();
   await manage.getByText('同步任务已提交').waitFor();
   assert.equal(dispatched.refreshArtwork,false);assert.match(dispatched.ownerProof,/^[a-f0-9]{64}$/);
   assert.equal(await manage.getByRole('button',{name:'立即同步',exact:true}).isDisabled(),true);
   // Reopen with all three validated auxiliary caches and unavailable cloud archives.
   const payload=await decryptVault(envelope,password),scope=payload.records[0].profile.xuid;
   const nintendo=await encryptVault({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:now,games:[{gameId:'nintendo:title:startup',titleName:'Switch startup fixture',totalPlayedMinutes:60,firstPlayedAt:now,lastPlayedAt:now,dailyActivity:[]}],dailyCoverageDates:[],syncHistory:[],dailyLedger:[]},password,2);
   const ps=await encryptVault({schemaVersion:1,platform:'PlayStation',fetchedAt:now,games:[{gameId:'playstation:concept:startup',title:'PS startup fixture',totalPlaytimeSeconds:3600,platforms:['PS5'],lastPlayedAt:now,trophyTitleIds:[],artwork:{}}],trophyTitles:[],syncHistory:[]},password,2);
   await page.evaluate(async({scope,steam,nintendo,ps})=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('playlog-encrypted-history-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=reject;});try{await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots');for(const [name,data] of Object.entries({steam,nintendo,playstation:ps}))store.put(JSON.stringify(data),'aux:'+name+':'+scope);tx.oncomplete=resolve;tx.onerror=reject;});}finally{db.close();}},{scope,steam,nintendo,ps});
   available=false;
   await page.route('**/nintendo-vault.json*',r=>r.fulfill({status:503,body:''}));
   await page.route('**/playstation-vault.json*',r=>r.fulfill({status:503,body:''}));
   await page.addInitScript(()=>{window.firstRecent=null;const observer=new MutationObserver(()=>{const rail=document.querySelector('[data-overview-section="recent"]');if(rail&&window.firstRecent===null){window.firstRecent=[...rail.querySelectorAll('.recent-game-card')].map(card=>card.dataset.platform);observer.disconnect();}});observer.observe(document,{childList:true,subtree:true});});
   await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/?cached-startup=1#overview');
   await page.waitForFunction(()=>window.firstRecent!==null||!!document.querySelector('input[type=password]'));
   if(await page.locator('input[type=password]').count()){await page.getByLabel('应用访问密码').fill(password);await page.getByRole('button',{name:'解锁我的游戏档案'}).click();}
   await page.waitForFunction(()=>window.firstRecent!==null);
   const firstPlatforms=await page.evaluate(()=>window.firstRecent);
   for(const platform of ['xbox','nintendo','playstation','steam'])assert.ok(firstPlatforms.includes(platform),'First overview render includes cached '+platform);
   console.log('CACHED_STARTUP_ATOMIC_OK width='+width);
   console.log('STEAM_STARTUP_UI_OK width='+width);
  }finally{await context.close();}
 }
}
