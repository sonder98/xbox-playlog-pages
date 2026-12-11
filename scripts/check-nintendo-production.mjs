import assert from 'node:assert/strict';
import {decryptVault,encryptVault} from '../src/crypto.ts';
export async function runNintendoProductionChecks({browser,envelope,password}){
 const xboxPayload=await decryptVault(envelope,password);
 xboxPayload.records[0].games[0].lastPlayed='2026-12-04T12:00:00Z';
 const xboxEnvelope=await encryptVault(xboxPayload,password,2);
 const game={gameId:'nintendo:title:fixture',titleName:'Nintendo Fixture',totalPlayedMinutes:12000,firstPlayedAt:'2023-05-11T00:00:00Z',lastPlayedAt:'2026-12-03T00:00:00Z',imageUrl:'https://covers.example.test/square.svg',dailyActivity:[{date:'2026-11-13',minutes:90},{date:'2026-12-03',minutes:60}]};
 const second={...game,gameId:'nintendo:title:empty',titleName:'Nintendo Empty',totalPlayedMinutes:6000,lastPlayedAt:'2026-11-10T00:00:00Z',dailyActivity:[]};
 const nintendo=await encryptVault({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:'2026-11-14T12:00:00Z',games:[game,second],dailyCoverageDates:['2026-11-13','2026-12-03'],syncHistory:[{at:'2026-11-14T12:00:00Z',games:2,minutes:18000,mechanism:'schedule'}],dailyLedger:[]},password,2);
 for(const width of [1280,390]){
 const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.clock.install({time:new Date('2026-12-08T12:00:00Z')});
  await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt:'2026-10-30T00:00:00Z'}}));
  await page.route('**/vault.json*',r=>r.fulfill({json:xboxEnvelope}));
  await page.route('**/actions/runs?branch=main&per_page=50',r=>r.fulfill({json:{workflow_runs:[]}}));
  await page.route('https://playlog-worker.example.test/**',r=>r.fulfill({json:{connected:true},headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.route('**/nintendo-vault.json*',r=>r.fulfill({json:nintendo}));
  await page.route('https://covers.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#222"/></svg>'}));
  await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#library');
  await page.getByLabel('应用访问密码').fill(password);
  await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  const row=page.locator('.library-filter-row');
  await row.waitFor();
  assert.equal(await row.locator('.library-mythic-wall-entry').count(),1,'Mythic wall entry shares the filter row');
  const entry=row.locator('.library-mythic-wall-entry');
  assert.equal(await entry.innerText(),'');
  assert.equal(await entry.locator('svg[data-collection-mark="mythic"]').count(),1);
  const xboxPill=row.locator('button[data-platform="xbox"]');
  assert.equal(await xboxPill.locator('svg rect').count(),0,'Xbox filter has no nested white tile');
  assert.equal(await xboxPill.locator('svg path').evaluate(el=>getComputedStyle(el).fill),'rgb(255, 255, 255)','Selected Xbox filter has white ink on its green control');
  await page.getByRole('button',{name:'切换至浅色模式'}).click();
  assert.equal(await xboxPill.locator('svg path').evaluate(el=>getComputedStyle(el).fill),'rgb(255, 255, 255)','Selected Xbox filter stays white on green in light mode');
  await page.getByRole('button',{name:'切换至深色模式'}).click();
  assert.equal(await page.locator('.library-page-actions').count(),0,'Mythic wall no longer reserves a separate row');
  const filterLayout=await row.evaluate(el=>{
   const selectors=['.library-platform-pills','.library-mythic-wall-entry','.library-icon-pills'];
   const boxes=selectors.map(selector=>{const r=el.querySelector(selector).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width};});
   return {width:el.clientWidth,scrollWidth:el.scrollWidth,boxes};
  });
  assert.ok(filterLayout.scrollWidth<=filterLayout.width+1,'Platform, Mythic and game filters fit without horizontal overflow: '+JSON.stringify(filterLayout));
  assert.ok(filterLayout.boxes.every(b=>Math.abs(b.top-filterLayout.boxes[0].top)<1),'All three filter groups share one row');
  assert.ok(filterLayout.boxes[0].right<filterLayout.boxes[1].left&&filterLayout.boxes[1].right<filterLayout.boxes[2].left,
   'Mythic wall entry sits between platform and game filters with visible whitespace');
  await page.locator('.game-card[data-platform="nintendo"]').first().waitFor();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),2);
  const xboxCard=page.locator('.game-card[data-game-id="100"]');
  const switchCard=page.locator('.game-card[data-game-id="nintendo:title:fixture"]');
  const geometry=el=>{const box=selector=>{const n=el.querySelector(selector);if(!n)return null;const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,right:r.right};};return {track:box('.game-progress .progress'),fill:box('.game-progress .progress>span'),metrics:box('.game-achievement'),metric:box('.achievement-metric'),title:box('.game-title'),last:box('.nintendo-game-last-played'),time:box('[data-testid="nintendo-card-playtime"]'),cover:box('.game-cover'),color:getComputedStyle(el.querySelector('.progress>span')).backgroundColor};};
  for(const theme of ['dark','light']){
   if(theme==='light')await page.getByRole('button',{name:'切换至浅色模式'}).click();
   const x=await xboxCard.evaluate(geometry),n=await switchCard.evaluate(geometry);
   assert.ok(n.track.w>50&&n.track.h===x.track.h&&n.track.h>0,'Switch track is visible and uses Xbox dimensions');
   assert.ok(Math.abs(n.track.x-x.track.x)<1&&Math.abs(n.track.w-x.track.w)<1,'Progress track start/end align across platforms');
   assert.ok(Math.abs(n.last.x-n.track.x)<1&&Math.abs(n.time.right-n.track.right)<1,'Original Switch left date and right hours align with progress edges');
   assert.ok(Math.abs(n.last.y+n.last.h/2-(n.time.y+n.time.h/2))<1&&n.last.right<=n.time.x,'Original Switch metrics share a row without overlap: '+JSON.stringify(n));
   assert.ok(Math.abs(n.track.y-n.metrics.bottom-(x.track.y-x.metrics.bottom))<1,'Same metric-to-progress spacing');
   assert.ok(n.fill.w>50&&n.fill.h===n.track.h&&n.color==='rgb(230, 0, 18)','Red fill is visible in '+theme);
   assert.ok(n.last.bottom<=n.track.y&&n.time.bottom<=n.track.y,'Both metrics sit above the bar');
  }
  await page.getByRole('button',{name:'切换至深色模式'}).click();
  await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();
  assert.equal(await page.locator('.game-card').count(),2);
  assert.equal(await page.locator('.library-icon-pills button').count(),0);
  await page.waitForFunction(()=>{
   const button=document.querySelector('.library-platform-pills button[data-platform="xbox"]');
   return button?.getAttribute('aria-pressed')==='false'&&getComputedStyle(button.querySelector('path')).fill===getComputedStyle(button).color;
  });
  assert.equal(await xboxPill.locator('svg rect').count(),0,'Unselected Xbox filter also remains transparent');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:fixture"] .progress').getAttribute('aria-valuenow'),'100');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:empty"] .progress').getAttribute('aria-valuenow'),'50');
  const fixtureCard=page.locator('.game-card[data-game-id="nintendo:title:fixture"]');
  const exactThreshold=page.locator('.game-card[data-game-id="nintendo:title:empty"]');
  assert.equal(await fixtureCard.getAttribute('data-playtime-flow'),'true');
  assert.equal(await exactThreshold.getAttribute('data-playtime-flow'),null,'Exactly 100 hours remains static');
  await fixtureCard.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('.nintendo-game-card[data-playtime-flow="true"]')?.getAttribute('data-progress-visible')==='true');
  const fill=fixtureCard.locator('.nintendo-progress>span');
  const flow=()=>fill.evaluate(el=>{const s=getComputedStyle(el,'::after');return {name:s.animationName,duration:s.animationDuration,timing:s.animationTimingFunction,background:s.backgroundImage};});
  const animated=await flow();
  assert.equal(animated.name,'mythic-progress-green-flow');
  assert.equal(animated.duration,'4s');
  assert.equal(animated.timing,'linear');
  assert.match(animated.background,/rgb\(230, 0, 18\)/,'Nintendo keeps its red palette');
  assert.equal(await exactThreshold.locator('.nintendo-progress>span').evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal((await flow()).name,'none','Respect reduced motion');
  await page.emulateMedia({reducedMotion:'no-preference'});
  const nintendoMetrics=fixtureCard.locator('.game-progress .game-achievement');
  assert.equal(await nintendoMetrics.count(),1);
  assert.match(await nintendoMetrics.locator('.nintendo-game-last-played').getAttribute('aria-label'),/最近游玩/);
  assert.match(await nintendoMetrics.innerText(),/200 小时/);
  assert.equal(await fixtureCard.locator('.game-copy .game-last').count(),0,'Restore original title-only game-copy');
  assert.equal(await fixtureCard.locator('.game-progress .progress').evaluate(el=>el.previousElementSibling?.classList.contains('game-achievement')),true,'Nintendo metadata sits directly above its progress bar');
  await fixtureCard.click();
  const dialog=page.getByRole('dialog',{name:'Nintendo Fixture · 游戏详情'});
  await dialog.waitFor();
  const detailProgress=dialog.locator('.nintendo-detail-progress');
  assert.equal(await detailProgress.getAttribute('aria-valuenow'),'100');
  const progressGeometry=await detailProgress.evaluate(el=>{const r=el.getBoundingClientRect(),stats=el.previousElementSibling.getBoundingClientRect(),cal=el.nextElementSibling.getBoundingClientRect(),fill=el.firstElementChild.getBoundingClientRect();return {w:r.width,h:r.height,fill:fill.width,between:r.top>=stats.bottom&&r.bottom<=cal.top,color:getComputedStyle(el.firstElementChild).backgroundColor};});
  assert.ok(progressGeometry.w>100&&progressGeometry.h===4&&progressGeometry.between&&Math.abs(progressGeometry.fill-progressGeometry.w)<1&&progressGeometry.color==='rgb(230, 0, 18)',JSON.stringify(progressGeometry));
  const closeLayout=await dialog.evaluate(el=>{
   const toolbar=el.querySelector('.dialog-toolbar').getBoundingClientRect();
   const cover=el.querySelector('.detail-cover').getBoundingClientRect();
   const close=el.querySelector('button.close').getBoundingClientRect();
   return {toolbarHeight:toolbar.height,toolbarBottom:toolbar.bottom,coverTop:cover.top,closeBottom:close.bottom};
  });
  assert.ok(closeLayout.toolbarHeight>=44&&closeLayout.toolbarHeight<=50,'Nintendo detail has the same compact close toolbar');
  assert.ok(closeLayout.closeBottom<=closeLayout.coverTop+1&&closeLayout.toolbarBottom<=closeLayout.coverTop+1,
   'Nintendo close button stays outside the cover artwork');
  assert.equal(await dialog.locator('.nintendo-detail-played-range').count(),1);
  assert.match(await dialog.locator('[data-testid="nintendo-first-played"]').innerText(),/首次游玩\s*2023/);
  assert.match(await dialog.locator('[data-testid="nintendo-last-played"]').innerText(),/最后游玩\s*2026/);
  assert.equal(await dialog.locator('[data-testid="nintendo-first-played"] svg').count(),1);
  assert.equal(await dialog.locator('[data-testid="nintendo-last-played"] svg').count(),1);
  const title=dialog.locator('.detail-heading h2');
  const titleTypography=await title.evaluate(el=>{const s=getComputedStyle(el);return {fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,fontStyle:s.fontStyle,lineHeight:s.lineHeight,letterSpacing:s.letterSpacing};});
  assert.equal(titleTypography.fontSize,width===1280?'28px':'22px');
  assert.equal(titleTypography.fontWeight,'600');
  assert.equal(titleTypography.fontStyle,'normal');
  assert.equal(titleTypography.fontFamily,await dialog.evaluate(el=>getComputedStyle(el).fontFamily),'Nintendo detail title uses the app font family');
  const metrics=dialog.locator('.nintendo-detail-stats');
  assert.deepEqual(await metrics.locator('[data-testid]').evaluateAll(els=>els.map(el=>el.dataset.testid)),['nintendo-first-played','nintendo-last-played','nintendo-detail-playtime'],'Switch detail stats follow the requested order');
  const metricGeometry=await metrics.evaluate(el=>{
   const hours=el.querySelector('.nintendo-detail-hours b'),first=el.querySelector('.nintendo-detail-first b'),last=el.querySelector('.nintendo-detail-last b');
   const boxes=[first,last,hours].map(n=>n.getBoundingClientRect());
   return {size:getComputedStyle(hours).fontSize,color:getComputedStyle(hours).color,secondary:getComputedStyle(el).color,boxes:boxes.map(r=>({left:r.left,right:r.right,top:r.top})),overflow:el.scrollWidth>el.clientWidth+1};
  });
  assert.equal(metricGeometry.size,width===1280?'17px':'13px','Nintendo hours share the Xbox metric size');
  assert.equal(metricGeometry.color,metricGeometry.secondary,'Nintendo lifetime hours use the neutral metric color');
  assert.equal(metricGeometry.overflow,false,'All three Nintendo metrics fit without horizontal scrolling');
  assert.ok(metricGeometry.boxes.every((r,i,a)=>i===0||r.left>=a[i-1].right-1),'Nintendo metric values do not overlap');
  if(width===390)assert.ok(metricGeometry.boxes.every(r=>Math.abs(r.top-metricGeometry.boxes[0].top)<1),'All three mobile metric values share a baseline');
  assert.equal(await dialog.locator('[data-testid="month-recorded-hours"]').evaluate(el=>getComputedStyle(el).fontSize),width===1280?'16px':'14px');
  const verticalSpacing=await dialog.evaluate(el=>{
   const heading=el.querySelector('.detail-heading').getBoundingClientRect();
   const stats=el.querySelector('.nintendo-detail-stats').getBoundingClientRect();
   const calendar=el.querySelector('.nintendo-monthly-heatmap').getBoundingClientRect();
   const head=el.querySelector('.nintendo-monthly-head').getBoundingClientRect();
   const summary=el.querySelector('.nintendo-month-summary').getBoundingClientRect();
   const grid=el.querySelector('.nintendo-calendar-grid').getBoundingClientRect();
   return {titleToStats:stats.top-heading.bottom,statsToCalendar:calendar.top-stats.bottom,headToSummary:summary.top-head.bottom,summaryToGrid:grid.top-summary.bottom};
  });
  assert.ok(verticalSpacing.titleToStats>=(width===390?26:28)-1,'Nintendo title and stats have comfortable separation');
  assert.ok(verticalSpacing.statsToCalendar>=(width===390?30:32)-1,'Nintendo stats and calendar have comfortable separation');
  assert.ok(verticalSpacing.headToSummary>=15&&verticalSpacing.summaryToGrid>=15,'Calendar header and summary have breathing room');
  const calendarGrid=dialog.locator('.nintendo-calendar-grid');
  const decemberGridBox=await calendarGrid.boundingBox();
  const decemberDialogBox=await dialog.boundingBox();
  assert.equal(await calendarGrid.locator('.nintendo-calendar-blank').count()+await calendarGrid.locator('.nintendo-calendar-cell').count(),42,
    'Every month reserves exactly six complete calendar rows');
  const calendarCell=dialog.locator('.nintendo-calendar-cell').first();
  const calendarDay=calendarCell.locator('.nintendo-calendar-day');
  const cellBox=await calendarCell.boundingBox(),dayBox=await calendarDay.boundingBox();
  assert.ok(cellBox&&dayBox&&dayBox.width<cellBox.width*.8,'Nintendo calendar circles are visibly smaller than their date cells');
  assert.ok(Math.abs(dayBox.width-dayBox.height)<1,'Nintendo calendar markers remain circular');
  const detailCover=dialog.locator('.detail-cover');
  assert.equal(await detailCover.locator('.detail-backdrop').count(),1,'A square Nintendo source is shown with the existing blurred backdrop fallback');
  assert.match(await detailCover.locator('.cover-artwork').getAttribute('src')||'',/square\.svg$/);
  assert.equal(await detailCover.evaluate(el=>el.classList.contains('has-landscape')),false);
  assert.equal(await dialog.locator('.nintendo-calendar-day').count(),31);
  assert.equal(await dialog.locator('.nintendo-calendar-legend').count(),0);
  await dialog.getByRole('button',{name:'上个月'}).click();
  assert.equal(await dialog.locator('.nintendo-calendar-day').count(),30);
  const novemberGridBox=await calendarGrid.boundingBox();
  const novemberDialogBox=await dialog.boundingBox();
  assert.ok(decemberGridBox&&novemberGridBox&&Math.abs(decemberGridBox.height-novemberGridBox.height)<1,
    'Switching between five- and six-week months keeps the calendar height fixed');
  assert.ok(decemberDialogBox&&novemberDialogBox&&Math.abs(decemberDialogBox.height-novemberDialogBox.height)<1,
    'Switching months does not stretch the mobile detail window');
  assert.equal(await dialog.locator('[data-date="2026-11-13"]').getAttribute('data-state'),'activity');
  await dialog.locator('[data-date="2026-11-13"]').hover();
  assert.match(await dialog.locator('[data-testid="selected-day-detail"]').innerText(),/11月13日/);
  assert.match(await dialog.locator('[data-testid="selected-day-detail"]').innerText(),/1 小时 30 分钟/);
  await dialog.getByRole('button',{name:'关闭详情'}).click();
  await page.locator('.game-card[data-game-id="nintendo:title:empty"]').click();
  await page.locator('.nintendo-monthly-heatmap').waitFor();
  assert.equal(await page.locator('.nintendo-detail-progress').getAttribute('aria-valuenow'),'50');
  assert.equal(await page.locator('.nintendo-calendar-day').count(),31);
  assert.equal(await page.locator('[data-testid="month-recorded-hours"]').innerText(),'0 h',
    'An empty month always displays a numeric zero for recorded hours');
  assert.equal(await page.locator('[data-testid="month-active-days"]').innerText(),'0 天',
    'An empty month always displays zero active days');
  await page.getByRole('button',{name:'关闭详情'}).click();
  await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();
  await row.getByRole('button',{name:'Mythic',exact:true}).click();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),0);
  await row.getByRole('button',{name:'全部',exact:true}).click();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);

  await page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name:'概览',exact:true}).evaluate(el=>el.click());
  await page.locator('.ah-month-played').waitFor();
  const playedRows=page.locator('.ah-month-played-game');
  assert.equal(await playedRows.count(),2,'The current month lists both the Xbox and Nintendo games with confirmed play dates');
  assert.deepEqual(await playedRows.locator('.platform-badge').allTextContents(),['','']);
  assert.deepEqual(await playedRows.locator('.platform-badge').evaluateAll(marks=>marks.map(mark=>mark.dataset.platform)),['xbox','nintendo']);
  assert.ok(await playedRows.locator('.ah-month-played-copy').evaluateAll(rows=>rows.every(row=>{const name=row.querySelector('.ah-month-played-name').getBoundingClientRect(),mark=row.querySelector('.platform-badge').getBoundingClientRect();return mark.left-name.right<=7&&mark.left>=name.right-1;})),'Platform icon immediately follows the name');
  assert.equal(await playedRows.locator('.platform-badge svg').count(),2,
    'Both platform badges render their platform-specific marks');
  assert.equal(await playedRows.locator('.platform-badge[data-platform="nintendo"] svg[stroke="currentColor"]').count(),1,
    'Nintendo keeps its monochrome outline mark');
  const xboxMark=playedRows.locator('.platform-badge[data-platform="xbox"] svg');
  assert.equal(await xboxMark.locator('rect').count(),0,'Xbox symbol has no background tile');
  assert.equal(await xboxMark.locator('path').count(),1,'Xbox mark uses the sphere silhouette');
  assert.equal(await xboxMark.locator('path').getAttribute('fill'),'currentColor');
  assert.equal(await xboxMark.getAttribute('viewBox'),'-2 -2 28 28');
  assert.equal(await xboxMark.locator('path').evaluate(el=>getComputedStyle(el).fill),'rgb(255, 255, 255)','Dark theme Xbox badge is white');

  await page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name:'管理',exact:true}).evaluate(el=>el.click());
  await page.locator('.xbox-sync-card').waitFor();
  assert.equal(await page.locator('.manage-page .platform-sync-card').count(),3);
  assert.equal(await page.locator('[data-platform="playstation"]').count(),1,'PlayStation validation card is available from Management');
  const reauthorize=page.getByRole('button',{name:'重新连接账号'});
  assert.equal(await reauthorize.count(),1,'Nintendo account reauthorization is available from Management');
  if(process.env.VITE_NINTENDO_AUTH_WORKER_URL){
   assert.equal(await reauthorize.isEnabled(),true,'Fixture Worker enables the reconnect action');
   assert.equal(await page.locator('.nintendo-auth-message').count(),0);
  }else{
   assert.equal(await reauthorize.isDisabled(),true,'Unconfigured Worker disables reconnect');
   assert.match(await page.locator('.nintendo-auth-message').innerText(),/尚未配置/);
  }
  const checkSyncMarks=async(expected)=>{
   const marks=await page.locator('.platform-sync-mark').evaluateAll(els=>els.map(el=>{
    const svg=el.querySelector('svg'),path=svg.querySelector('path'),style=getComputedStyle(path);
    return {color:getComputedStyle(el).color,ink:svg.getAttribute('stroke')==='currentColor'?style.stroke:style.fill,tiles:svg.querySelectorAll('rect').length};
   }));
   assert.deepEqual(marks,[{color:expected,ink:expected,tiles:0},{color:expected,ink:expected,tiles:0},{color:expected,ink:expected,tiles:0}],
    'All management platform marks share theme foreground without nested tiles');
  };
  await checkSyncMarks('rgb(255, 255, 255)');
  await page.getByRole('button',{name:'切换至浅色模式'}).click();
  await checkSyncMarks('rgb(25, 39, 29)');
  await page.getByRole('button',{name:'切换至深色模式'}).click();
  await checkSyncMarks('rgb(255, 255, 255)');
  if(width===390){
   for(const card of await page.locator('.xbox-sync-card,.nintendo-sync-card').all()){
    const bounds=await card.locator('.platform-sync-actions button').evaluateAll(buttons=>buttons.map(b=>{const r=b.getBoundingClientRect();return {top:r.top,width:r.width,height:r.height,left:r.left,right:r.right};}));
    assert.equal(bounds.length,2);
    assert.ok(Math.abs(bounds[0].top-bounds[1].top)<1&&Math.abs(bounds[0].width-bounds[1].width)<1&&bounds[0].right<=bounds[1].left&&bounds.every(b=>b.height>=44),'Both platforms use equal-width side-by-side mobile actions');
   }
  }
  assert.equal(await page.locator('.sync-history-row[data-platform="xbox"]').count(),1);
  assert.equal(await page.locator('.sync-history-row[data-platform="nintendo"]').count(),1);
  const historyNintendo=page.locator('.sync-history-row[data-platform="nintendo"]');
  assert.equal(await historyNintendo.locator('.history-delta').innerText(),'2 款');
  assert.doesNotMatch(await historyNintendo.innerText(),/Nintendo Switch|已保存游玩记录|游戏数据/);
  assert.equal(await historyNintendo.locator('.sync-history-icon').getAttribute('aria-label'),'Nintendo Switch');
  const historyGeometry=await historyNintendo.evaluate(el=>{const c=el.querySelector('.sync-history-copy').getBoundingClientRect(),d=el.querySelector('.history-delta').getBoundingClientRect();return {overlap:c.right>d.left+1,overflow:el.scrollWidth>el.clientWidth+1};});
  assert.deepEqual(historyGeometry,{overlap:false,overflow:false});
  assert.deepEqual(await page.locator('.sync-history-row').evaluateAll(rows=>rows.map(row=>row.dataset.platform)),['nintendo','xbox'],
    'Xbox and Nintendo sync events share one reverse-chronological history');
  assert.equal(await page.locator('.xbox-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
  assert.equal(await page.locator('.nintendo-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
  assert.equal(await page.locator('.sync-history-panel .text-button').count(),1,'The cloud refresh action remains available in the unified history header');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
  const switchTab=async(name)=>page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name,exact:true}).evaluate(el=>el.click());
  assert.equal(await page.getByRole('button',{name:'锁定档案',exact:true}).count(),0);
  assert.equal(await page.locator('.platform-sync-card').getByRole('button',{name:'管理展示',exact:true}).count(),0);
  const openDisplay=async()=>{
   await switchTab('管理');
   await page.locator('.display-management-entry').click();
   await page.locator('.display-platform-group[data-platform="nintendo"]').waitFor();
  };
  // Restore a short-lived mock session to exercise the actual authorization UI without a live Worker.
  await page.evaluate(()=>{
   localStorage.setItem('playlog-nintendo-auth-session-v2',JSON.stringify({sessionId:'fixture',authorizationUrl:'https://accounts.nintendo.com/connect/1.0.0/authorize?state=fixture',expiresAt:Date.now()+900000}));
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__nintendoCopied=value;}}});
  });
  await switchTab('概览');await switchTab('管理');
  const authPanel=page.locator('.nintendo-auth-panel');
  await authPanel.waitFor();
  assert.deepEqual((await authPanel.locator('button').allTextContents()).map(value=>value.trim()).filter(Boolean),['复制链接，在 Edge 打开','手动粘贴']);
  assert.equal(await authPanel.locator('a,p,strong').count(),0,'No alternate links or explanatory copy in the authorization panel');
  await authPanel.getByRole('button',{name:'复制链接，在 Edge 打开'}).click();
  assert.equal(await page.evaluate(()=>window.__nintendoCopied),'https://accounts.nintendo.com/connect/1.0.0/authorize?state=fixture');
  await authPanel.getByRole('button',{name:'手动粘贴',exact:true}).click();
  const paste=authPanel.getByRole('textbox',{name:'Nintendo 授权链接'}).or(authPanel.locator('input[aria-label="Nintendo 授权链接"]'));
  await paste.waitFor();
  assert.equal(await paste.getAttribute('type'),'password');
  assert.equal(await authPanel.getByRole('button',{name:'确认授权'}).isDisabled(),true);
  await paste.fill('npf5c38e31cd085304b://auth#session_token_code=fixture');
  assert.equal(await authPanel.getByRole('button',{name:'确认授权'}).isEnabled(),true);
  assert.equal(await authPanel.evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'Authorization panel fits the viewport');
  await authPanel.getByRole('button',{name:'取消授权'}).click();
  await authPanel.waitFor({state:'hidden'});
  assert.equal(await reauthorize.count(),1,'Cancellation restores the reconnect action');
  assert.equal(await page.evaluate(()=>localStorage.getItem('playlog-nintendo-auth-session-v2')),null);
  await switchTab('概览');
  const originalStats=await page.locator('.stats').innerText();
  await openDisplay();
  assert.deepEqual(await page.locator('.display-platform-group').evaluateAll(groups=>groups.map(g=>g.dataset.platform)),['xbox','nintendo']);
  assert.equal(await page.locator('.display-platform-group[data-platform="nintendo"] .display-game-choice').count(),2);
  const filter=page.getByRole('group',{name:'展示管理平台筛选'});
  await filter.getByRole('button',{name:'Switch',exact:true}).click();
  assert.equal(await page.locator('.display-platform-group[data-platform="xbox"]').count(),0);
  assert.equal(await page.locator('.display-game-choice').count(),2);
  await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).uncheck();
  await filter.getByRole('button',{name:'Xbox',exact:true}).click();
  assert.equal(await page.locator('.display-platform-group[data-platform="nintendo"]').count(),0);
  await filter.getByRole('button',{name:'Switch',exact:true}).click();
  assert.equal(await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).isChecked(),false,'Switching filters preserves unsaved selections');
  await page.getByRole('textbox',{name:'搜索展示管理中的游戏'}).fill('Empty');
  assert.equal(await page.locator('.display-game-choice').count(),1);
  await page.getByRole('textbox',{name:'搜索展示管理中的游戏'}).fill('');
  assert.equal(await page.locator('.display-game-choice').count(),2);
  await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
  await page.getByRole('dialog',{name:'游戏库显示管理'}).waitFor({state:'hidden'});
  await switchTab('游戏库');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').count(),0);
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:empty"]').count(),1);
  await switchTab('概览');
  assert.equal(await page.locator('.recent-game-card[data-game-id="nintendo:title:fixture"]').count(),0);
  assert.equal(await page.locator('.stats').innerText(),originalStats);
  assert.equal(await page.locator('.ah-month-played-game[data-game-id="nintendo:title:fixture"]').count(),1,'Historical monthly activity remains included, just as for Xbox');
  await page.reload();
  const passwordField=page.getByLabel('应用访问密码');
  await page.locator('.app-page-heading,.entry-screen input[type="password"]').first().waitFor();
  if(await passwordField.isVisible()){
   await passwordField.fill(password);
   await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  }
  await page.locator('.app-page-heading').waitFor();
  await openDisplay();
  assert.equal(await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).isChecked(),false,'Nintendo hidden selection persists after reload');
  await page.getByRole('checkbox',{name:'仅看已隐藏',exact:true}).check();
  assert.equal(await page.locator('.display-game-choice').count(),1);
  await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).click();
  await page.locator('.display-game-choice').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
  await page.getByRole('dialog',{name:'游戏库显示管理'}).waitFor({state:'hidden'});
  await switchTab('游戏库');
  await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').waitFor();
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 }
}
