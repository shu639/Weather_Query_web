// Run against the same entry as the browser tests. The badge is confined to captures.
import { chromium } from '@playwright/test';
import { mockWeather } from './fixtures.js';
import { mkdir } from 'node:fs/promises';

const folder = new URL('../docs/screens/', import.meta.url);
await mkdir(folder, {recursive: true});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [390, 1440]) {
    const phone = width === 390;
    const page = await browser.newPage({
      viewport: { width, height: phone ? 844 : 1024 }, isMobile: phone, hasTouch: phone,
      locale: 'zh-CN', timezoneId: 'America/Los_Angeles', reducedMotion: 'reduce',
    });
    await mockWeather(page);
    await page.goto(process.env.WEATHER_URL || 'http://127.0.0.1:3957/');
    await page.locator('#report').waitFor();
    await page.evaluate(() => {
      const badge = document.createElement('div');
      badge.textContent = '测试数据 · 非实时';
      badge.setAttribute('style', 'background:#fff2c9;color:#644509;text-align:center;font:13px/26px sans-serif;letter-spacing:1px');
      document.body.prepend(badge);
    });
    async function capture(state) {
      await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
      // Chromium fullPage can re-snap a horizontal scroller when it expands the
      // viewport. Set the final capture height first and verify the selected hour.
      const original = page.viewportSize();
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({width, height});
      await page.evaluate(() => window.scrollTo(0, 0));
      const selected = page.locator('#hourly [aria-pressed=true]');
      if (await selected.count()) {
        await selected.evaluate(el => el.scrollIntoView({inline: 'center', block: 'nearest'}));
        await page.waitForFunction(() => {
          const rail = document.querySelector('#hourly').getBoundingClientRect();
          const item = document.querySelector('#hourly [aria-pressed=true]').getBoundingClientRect();
          return item.left >= rail.left - 1 && item.right <= rail.right + 1;
        });
      }
      await page.screenshot({ path: new URL(state + '-' + width + '.png', folder).pathname });
      await page.setViewportSize(original);
    }
    await capture('day');
    const tomorrow = page.locator('#daily button').nth(1);
    await tomorrow.click();
    await page.mouse.move(0, 0);
    await capture('compare');
    const range = page.locator('#planRange');
    await range.press('End');
    await range.press('ArrowLeft');
    await range.press('ArrowLeft');
    await page.locator('#planTime').filter({hasText: '21:00'}).waitFor();
    await capture('planner');
    await tomorrow.click();
    const hours = page.locator('#hourly button');
    await page.locator('#rainChart').click();
    await hours.nth(7).click();
    await page.mouse.move(0, 0);
    await capture('night');
    await hours.nth(7).press('ArrowLeft');
    await capture('hour-focus');
    await page.locator('#returnNow').click();
    await hours.nth(4).click();
    await page.locator('#history').click();
    await page.mouse.move(0, 0);
    await capture('rain-history');
    await page.locator('#saveCity').click();
    await page.locator('#cityInput').fill('朝阳');
    await page.locator('#cityInput').press('Enter');
    await page.locator('#matches button').first().click();
    await page.locator('#region').filter({hasText: '辽宁省'}).waitFor();
    await page.locator('#saveCity').click();
    await page.locator('#openSaved').click();
    await page.locator('#savedStatus').filter({hasText: /^$/}).waitFor({ state: 'attached' });
    await page.mouse.move(0, 0);
    await page.screenshot({ path: new URL('saved-' + width + '.png', folder).pathname });
    const preferred = page.locator('#savedList .startup').first();
    if (phone) await preferred.tap();
    else await preferred.press('Space');
    await page.locator('#startupPlace').filter({hasText: '辽宁省'}).waitFor();
    await page.screenshot({ path: new URL('startup-' + width + '.png', folder).pathname });
    await page.close();
  }
} finally {
  await browser.close();
}
