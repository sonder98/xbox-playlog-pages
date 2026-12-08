import assert from 'node:assert/strict';
import {encryptVault} from '../src/crypto.ts';
export async function runNintendoProductionChecks({browser,envelope,password}){
 const game={gameId:'nintendo:title:fixture',titleName:'Nintendo Fixture',totalPlayedMinutes:180,firstPlayedAt:'2023-05-11T00:00:00Z',lastPlayedAt:'2026-11-13T00:00:00Z',imageUrl:'https://covers.example.test/square.svg',dailyActivity:[{date:'2026-11-13',minutes:90}]};
 const second={...game,gameId:'nintendo:title:empty',titleName:'Nintendo Empty',totalPlayedMinutes:90,lastPlayedAt:'2026-11-10T00:00:00Z',dailyActivity:[]};
 const nintendo=await encryptVault({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:'2026-11-14T12:00:00Z',games:[game,second],dailyCoverageDates:['2026-11-13'],dailyLedger:[]},password,2);
 for(const width of [1280,390]){
 const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.clock.install({time:new Date('2026-12-08T12:00:00Z')});
  await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt:'2026-10-30T00:00:00Z'}}));
  await page.route('**/vault.json*',r=>r.fulfill({json:envelope}));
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
  assert.match(await fixtureCard.locator('.game-last').innerText(),/最近游玩/);
  assert.match(await fixtureCard.locator('.game-last').innerText(),/3 小时/);
  assert.equal(await fixtureCard.locator('.game-progress .game-playtime').count(),0,'Nintendo playtime appears beside last-played date, not beside the progress bar');
  await fixtureCard.click();
  const dialog=page.getByRole('dialog',{name:'Nintendo Fixture · 游戏详情'});
  await dialog.waitFor();
  assert.equal(await dialog.locator('.nintendo-detail-played-range').count(),1);
  assert.match(await dialog.locator('[data-testid="nintendo-first-played"]').innerText(),/首次游玩\s*2023/);
  assert.match(await dialog.locator('[data-testid="nintendo-last-played"]').innerText(),/最后游玩\s*2026/);
  assert.equal(await dialog.locator('[data-testid="nintendo-first-played"] svg').count(),1);
  assert.equal(await dialog.locator('[data-testid="nintendo-last-played"] svg').count(),1);
  const detailCover=dialog.locator('.detail-cover');
  assert.equal(await detailCover.locator('.detail-backdrop').count(),1,'A square Nintendo source is shown with the existing blurred backdrop fallback');
  assert.match(await detailCover.locator('.cover-artwork').getAttribute('src')||'',/square\.svg$/);
  assert.equal(await detailCover.evaluate(el=>el.classList.contains('has-landscape')),false);
  assert.equal(await dialog.locator('.nintendo-calendar-day').count(),31);
  assert.equal(await dialog.locator('.nintendo-calendar-legend').count(),0);
  await dialog.getByRole('button',{name:'上个月'}).click();
  assert.equal(await dialog.locator('.nintendo-calendar-day').count(),30);
  assert.equal(await dialog.locator('[data-date="2026-11-13"]').getAttribute('data-state'),'activity');
  await dialog.locator('[data-date="2026-11-13"]').hover();
  assert.match(await dialog.locator('[data-testid="selected-day-detail"]').innerText(),/11月13日/);
  assert.match(await dialog.locator('[data-testid="selected-day-detail"]').innerText(),/1 小时 30 分钟/);
  await dialog.getByRole('button',{name:'关闭详情'}).click();
  await page.locator('.game-card[data-game-id="nintendo:title:empty"]').click();
  await page.locator('.nintendo-monthly-heatmap').waitFor();
  assert.equal(await page.locator('.nintendo-calendar-day').count(),31);
  await page.getByRole('button',{name:'关闭详情'}).click();
  await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();
  await row.getByRole('button',{name:'Mythic',exact:true}).click();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),0);
  await row.getByRole('button',{name:'全部',exact:true}).click();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 }
}
