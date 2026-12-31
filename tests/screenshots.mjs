// Run against the same entry as the browser tests. The badge is confined to captures.
import { chromium } from '@playwright/test';
import { FORECAST, SEARCH, forecast, mockWeather } from './fixtures.js';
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
    const evening = page.locator('#outingList button').filter({hasText: '19:00–22:00'});
    if (phone) await evening.tap();
    else await evening.press('Enter');
    await page.locator('#planTime').filter({hasText: '20:00'}).waitFor();
    await page.mouse.move(0, 0);
    const badge = page.getByText('测试数据 · 非实时');
    await badge.evaluate(el => Object.assign(el.style, {position:'sticky', top:'0px', zIndex:10}));
    await tomorrow.evaluate((el, top) => window.scrollBy(0, el.getBoundingClientRect().top - top), phone ? 83 : 178);
    await page.screenshot({path: new URL('outing-' + width + '.png', folder).pathname});
    await badge.evaluate(el => el.style.position = 'static');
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
    await page.locator('#closeSaved').click();
    // Local 01:30 EDT is the same instant as 13:30 in China on this test date.
    const ny = forecast({hour: 1, temp: 16, code: 0});
    ny.timezone = 'America/New_York';
    ny.utc_offset_seconds = -14400;
    ny.current.time += 12 * 3600;
    for (const series of [ny.hourly.time, ny.daily.time, ny.daily.sunrise, ny.daily.sunset]) {
      series.forEach((t, i) => { series[i] = t + 12 * 3600; });
    }
    for (const series of [ny.hourly.temperature_2m, ny.hourly.apparent_temperature, ny.daily.temperature_2m_max,
      ny.daily.temperature_2m_min, ny.daily.temperature_2m_mean]) {
      series.forEach((n, i) => { series[i] = n - 4; });
    }
    await page.route(SEARCH, route => route.fulfill({json: {results: [
      {name: '纽约', country: '美国', latitude: 40.71, longitude: -74.01},
    ]}}), {times: 1});
    await page.route(FORECAST, route => route.fulfill({json: ny}), {times: 1});
    await page.locator('#cityInput').fill('纽约');
    await page.locator('#cityInput').press('Enter');
    await page.locator('#city').filter({hasText: '纽约'}).waitFor();
    await page.locator('#saveCity').click();
    await page.locator('#quick').getByRole('button', { name: '北京' }).click();
    await page.locator('#openSaved').click();
    await page.locator('#openCompare').click();
    await page.locator('#compareCity').selectOption('40.71,-74.01');
    const shared = page.locator('#compareRange');
    if (phone) {
      const box = await shared.boundingBox();
      await shared.tap({position: {x: 12 + (box.width - 24) / 23, y: box.height / 2}});
    } else await shared.press('ArrowRight');
    await page.locator('#compareRight .compare-clock').filter({hasText: '03:00'}).waitFor();
    await page.locator('#savedStatus').filter({hasText: /^$/}).waitFor({state: 'attached'});
    await page.mouse.move(0, 0);
    await page.screenshot({path: new URL('cities-' + width + '.png', folder).pathname});
    await page.locator('#closeSaved').click();
    await page.locator('#future').click();
    const wind = page.locator('#windRange');
    await wind.scrollIntoViewIfNeeded();
    if (phone) {
      const box = await wind.boundingBox();
      await wind.tap({position: {x:box.width / 2, y:box.height / 2}});
    } else {
      await wind.press('Home');
      for (let i = 0; i < 12; i++) await wind.press('ArrowRight');
    }
    await page.locator('#windTime').filter({hasText:'06/19 01:00'}).waitFor();
    await badge.evaluate(el => el.style.position = 'sticky');
    await page.locator('.hours').evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 38));
    await page.mouse.move(0, 0);
    await page.screenshot({path: new URL('wind-' + width + '.png', folder).pathname});
    await page.close();
  }
} finally {
  await browser.close();
}
