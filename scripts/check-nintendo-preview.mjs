import assert from 'node:assert/strict';

export async function runNintendoPreviewChecks({ browser }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const response = await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/nintendo-preview.html', {
      waitUntil: 'networkidle'
    });
    assert.equal(response?.status(), 200, 'Nintendo preview page must be published in the build');
    await page.locator('[data-testid="nintendo-monthly-heatmap"]').waitFor();
    assert.equal(await page.locator('.nintendo-calendar-legend').count(),0,'The heatmap has no explanatory legend');
    assert.equal(await page.locator('[data-testid="month-label"]').textContent(),'2026年12月');
    assert.equal(await page.locator('[data-testid="day-2026-12-02"]').getAttribute('data-level'),'1');
    assert.equal(await page.locator('[data-testid="day-2026-12-05"]').getAttribute('data-level'),'4');
    assert.equal(await page.locator('[aria-pressed="true"]').getAttribute('data-date'),'2026-12-05','The latest activity day is selected when the month opens');

    const dayTwo=page.locator('[data-testid="day-2026-12-02"]');
    assert.equal(await dayTwo.evaluate(el=>getComputedStyle(el).borderRadius),'50%');
    const detail=page.locator('[data-testid="selected-day-detail"]');
    assert.equal(await detail.count(),1,'The selected-date detail bar is always present');
    assert.match(await detail.innerText(),/2026\/12\/05/);
    assert.match(await detail.innerText(),/3 小时/);
    await dayTwo.click();
    assert.match(await detail.innerText(),/2026\/12\/02/);
    assert.match(await detail.innerText(),/30 分钟/);
    await dayTwo.click();
    assert.equal(await detail.innerText(),'本月暂无每日游玩记录','Clicking the selected day again clears the selection without hiding the detail bar');

    const noPlay=page.locator('[data-testid="day-2026-12-01"]');
    assert.equal(await noPlay.getAttribute('data-state'),'no-play');
    assert.notEqual(await noPlay.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','No-play dates use a neutral circular fill');

    await page.evaluate(()=>{document.documentElement.dataset.theme='light';});
    assert.equal(await page.locator('[data-testid="day-2026-12-05"]').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
    assert.equal(await page.locator('[data-testid="day-2026-12-02"]').evaluate(el=>getComputedStyle(el).color),'rgb(159, 18, 57)');
    await page.evaluate(()=>{delete document.documentElement.dataset.theme;});

    await page.locator('[data-testid="month-prev"]').click();
    assert.equal(await page.locator('[data-testid="month-label"]').textContent(), '2026年11月');
    assert.equal(await page.locator('[data-testid="month-prev"]').isDisabled(), false);
    for(let i=0;i<10;i++) await page.locator('[data-testid="month-prev"]').click();
    assert.equal(await page.locator('[data-testid="month-label"]').textContent(), '2026年1月');
    assert.equal(await page.locator('[data-testid="month-prev"]').isDisabled(), true);
    for(let i=0;i<11;i++) await page.locator('[data-testid="month-next"]').click();
    assert.equal(await page.locator('[data-testid="month-label"]').textContent(), '2026年12月');

    await page.setViewportSize({ width: 390, height: 844 });
    const hasHorizontalOverflow = await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    assert.equal(hasHorizontalOverflow, false, 'Nintendo preview must not overflow on mobile');
    await page.locator('[data-testid="day-2026-12-02"]').click();
    assert.match(await page.locator('[data-testid="selected-day-detail"]').innerText(),/2026\/12\/02/);
    assert.match(await page.locator('[data-testid="selected-day-detail"]').innerText(),/30 分钟/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false,'The selected-date detail bar must not create horizontal overflow');
    assert.deepEqual(errors, [], 'Nintendo preview must not throw browser errors');
  } finally {
    await page.close();
  }
}
