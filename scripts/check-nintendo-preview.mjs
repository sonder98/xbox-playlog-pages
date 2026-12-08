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
    assert.equal(await page.locator('.nintendo-calendar-legend').count(), 0, 'The heatmap has no explanatory legend');
    assert.equal(await page.locator('[data-testid="month-label"]').textContent(), '2026年12月');
    assert.equal(await page.locator('[data-testid="day-2026-12-02"]').getAttribute('data-level'), '1');
    assert.equal(await page.locator('[data-testid="day-2026-12-05"]').getAttribute('data-level'), '4');

    const dayTwo = page.locator('[data-testid="day-2026-12-02"]');
    assert.equal(await dayTwo.evaluate(el => getComputedStyle(el).borderRadius), '50%');
    await dayTwo.hover();
    const bubble = page.locator('[data-testid="selected-day-detail"]');
    await bubble.waitFor({ state: 'visible' });
    assert.equal(await bubble.locator(':scope > *').count(), 2, 'The bubble contains only date and duration');
    assert.equal(await bubble.locator('span').textContent(), '12月2日');
    assert.match(await bubble.locator('strong').textContent() || '', /30 分钟/);
    await dayTwo.click();
    await page.mouse.move(0, 0);
    await bubble.waitFor({ state: 'visible' });
    await dayTwo.click();
    await page.mouse.move(0, 0);
    assert.equal(await page.locator('[data-testid="selected-day-detail"]').count(), 0, 'Clicking the selected date again closes its bubble');

    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    assert.equal(await page.locator('[data-testid="day-2026-12-05"]').evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
    assert.equal(await page.locator('[data-testid="day-2026-12-02"]').evaluate(el => getComputedStyle(el).color), 'rgb(133, 21, 34)');
    await page.evaluate(() => { delete document.documentElement.dataset.theme; });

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
    assert.equal(await page.locator('[data-testid="selected-day-detail"]').count(), 1, 'Touch tap opens the date bubble on mobile');
    assert.equal(await page.locator('[data-testid="selected-day-detail"]').evaluate(el => el.children.length), 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false, 'The bubble must not create horizontal overflow');
    assert.deepEqual(errors, [], 'Nintendo preview must not throw browser errors');
  } finally {
    await page.close();
  }
}
