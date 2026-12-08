import assert from 'node:assert/strict';
import {decryptVault,encryptVault} from '../src/crypto.ts';
export async function runNintendoProductionChecks({browser,envelope,password}){
 const xboxPayload=await decryptVault(envelope,password);
 xboxPayload.records[0].games[0].lastPlayed='2026-12-04T12:00:00Z';
 const xboxEnvelope=await encryptVault(xboxPayload,password,2);
 const game={gameId:'nintendo:title:fixture',titleName:'Nintendo Fixture',totalPlayedMinutes:180,firstPlayedAt:'2023-05-11T00:00:00Z',lastPlayedAt:'2026-12-03T00:00:00Z',imageUrl:'https://covers.example.test/square.svg',dailyActivity:[{date:'2026-11-13',minutes:90},{date:'2026-12-03',minutes:60}]};
 const second={...game,gameId:'nintendo:title:empty',titleName:'Nintendo Empty',totalPlayedMinutes:90,lastPlayedAt:'2026-11-10T00:00:00Z',dailyActivity:[]};
 const nintendo=await encryptVault({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:'2026-11-14T12:00:00Z',games:[game,second],dailyCoverageDates:['2026-11-13','2026-12-03'],syncHistory:[{at:'2026-11-14T12:00:00Z',games:2,minutes:270,mechanism:'schedule'}],dailyLedger:[]},password,2);
 for(const width of [1280,390]){
 const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.clock.install({time:new Date('2026-12-08T12:00:00Z')});
  await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt:'2026-10-30T00:00:00Z'}}));
  await page.route('**/vault.json*',r=>r.fulfill({json:xboxEnvelope}));
  await page.route('**/nintendo-vault.json*',r=>r.fulfill({json:nintendo}));
  await page.route('https://covers.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#222"/></svg>'}));
  await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#library');
  await page.getByLabel('应用访问密码').fill(password);
  await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  const row=page.locator('.library-filter-row');
  await row.waitFor();
  await page.locator('.game-card[data-platform="nintendo"]').first().waitFor();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),2);
  await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();
  assert.equal(await page.locator('.game-card').count(),2);
  assert.equal(await page.locator('.library-icon-pills button').count(),0);
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:fixture"] .progress').getAttribute('aria-valuenow'),'100');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:empty"] .progress').getAttribute('aria-valuenow'),'50');
  const fixtureCard=page.locator('.game-card[data-game-id="nintendo:title:fixture"]');
  const nintendoMetrics=fixtureCard.locator('.game-progress .game-achievement');
  assert.equal(await nintendoMetrics.count(),1);
  assert.match(await nintendoMetrics.innerText(),/最近游玩/);
  assert.match(await nintendoMetrics.innerText(),/3 小时/);
  assert.equal(await fixtureCard.locator('.game-copy .game-last').count(),0,'Nintendo metadata is no longer placed beneath the title');
  assert.equal(await fixtureCard.locator('.game-progress .progress').evaluate(el=>el.previousElementSibling?.classList.contains('game-achievement')),true,'Nintendo metadata sits directly above its progress bar');
  await fixtureCard.click();
  const dialog=page.getByRole('dialog',{name:'Nintendo Fixture · 游戏详情'});
  await dialog.waitFor();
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
  assert.deepEqual(await playedRows.locator('.platform-badge').allTextContents(),['XBOX','SWITCH']);
  assert.equal(await playedRows.locator('.platform-badge svg[stroke="currentColor"]').count(),2,
    'Both platform badges use monochrome outline artwork');

  await page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name:'管理',exact:true}).evaluate(el=>el.click());
  await page.locator('.xbox-sync-card').waitFor();
  assert.equal(await page.locator('.manage-page .platform-sync-card').count(),2);
  assert.equal(await page.locator('.sync-history-row[data-platform="xbox"]').count(),1);
  assert.equal(await page.locator('.sync-history-row[data-platform="nintendo"]').count(),1);
  assert.deepEqual(await page.locator('.sync-history-row').evaluateAll(rows=>rows.map(row=>row.dataset.platform)),['nintendo','xbox'],
    'Xbox and Nintendo sync events share one reverse-chronological history');
  assert.equal(await page.locator('.xbox-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
  assert.equal(await page.locator('.nintendo-sync-card').getByRole('button',{name:'同步 Nintendo'}).count(),1);
  assert.equal(await page.locator('.sync-history-panel .text-button').count(),1,'The cloud refresh action remains available in the unified history header');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 }
}
