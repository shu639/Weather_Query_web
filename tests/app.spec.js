import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, SEARCH, clockAt, forecast, locations, mockWeather } from './fixtures.js';

const city = (page, name) => page.locator('#quick').getByRole('button', { name, exact: true });
const input = page => page.getByRole('searchbox', { name: '搜索城市' });
const setResponse = (page, response) => page.route(FORECAST, route => route.fulfill(response), { times: 1 });

async function open(page, options) {
  await mockWeather(page, options);
  await page.goto('/');
  await expect(page.locator('#city')).toHaveText('北京');
}

async function noPageOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

async function audit(page) {
  // Scan settled text colours, not a transient frame during a fade-in.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(a => Number.isFinite(a.effect.getComputedTiming().endTime))
    .map(a => a.finished.catch(() => {}))));
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map(v => ({
    rule: v.id,
    nodes: v.nodes.map(n => [n.target, n.failureSummary]),
  }))).toEqual([]);
}

test('local time, 24 future hours, distinct seven-day ranges and unit conversion from the public entry', async ({ page }) => {
  const requests = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.hostname !== '127.0.0.1') requests.push(url);
  });
  await open(page);
  await expect(page.locator('#date')).toContainText('13:30');
  await expect(page.locator('#asOf')).toContainText('Asia/Shanghai');
  await expect(page.locator('#degree')).toHaveText('27°');
  await expect(page.locator('#feels')).toContainText('29°');
  await expect(page.locator('#windSpeed')).toHaveText('12 km/h');
  await expect(page.locator('#humidity')).toHaveText('62%');
  await expect(page.locator('#sunrise')).toHaveText('04:46');
  await expect(page.locator('#sunset')).toHaveText('19:45');
  await expect(page.locator('#icon')).toHaveAttribute('src', /partly\.svg$/);
  const hours = page.locator('#hourly li');
  await expect(hours).toHaveCount(24);
  await expect(hours.first()).toContainText('14:00');
  await expect(hours.last()).toContainText('13:00');
  await expect(hours.nth(4)).toContainText('65%');
  const days = page.locator('#daily li');
  await expect(days).toHaveCount(7);
  await expect(days.first()).toContainText('今天');
  await expect(days.first()).toContainText('19°');
  await expect(days.last().locator('time')).toHaveAttribute('datetime', '2026-06-24');
  await page.getByRole('button', { name: '华氏度' }).click();
  await expect(page.locator('#degree')).toHaveText('81°');
  await expect(hours.first()).toContainText('84°');
  await expect(days.first()).toContainText('86°');
  await page.getByRole('button', { name: '摄氏度' }).click();
  await page.locator('#history').click();
  await expect(days).toHaveCount(7);
  await expect(days.first().locator('time')).toHaveAttribute('datetime', '2026-06-11');
  await expect(days.last().locator('time')).toHaveAttribute('datetime', '2026-06-17');
  await expect(days.first()).toContainText('均温');
  await expect(days.first()).toContainText('22°');
  await page.locator('#future').click();
  await expect(days.first().locator('time')).toHaveAttribute('datetime', '2026-06-18');
  expect(requests.map(url => url.hostname)).toEqual(['api.open-meteo.com']);
  expect(requests[0].searchParams.get('latitude')).toBe('39.9042');
  await noPageOverflow(page);
});

test('search with keyboard only, close and reopen the list, then choose the second namesake', async ({ page }) => {
  const requests = [];
  page.on('request', request => {
    if (request.url().includes('open-meteo.com')) requests.push(new URL(request.url()));
  });
  await open(page);
  await page.keyboard.press('Tab');
  await expect(input(page)).toBeFocused();
  await page.keyboard.insertText('朝阳');
  expect(requests).toHaveLength(1);
  await page.keyboard.press('Enter');
  const choices = page.locator('#matches button');
  await expect(choices).toHaveCount(2);
  await expect(choices.first()).toBeFocused();
  await expect(choices.first()).toContainText('辽宁省');
  await page.keyboard.press('Escape');
  await expect(page.locator('#choices')).toBeHidden();
  await expect(input(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(choices.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(choices.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#city')).toHaveText('朝阳');
  await expect(page.locator('#region')).toContainText('北京市');
  expect(requests.map(url => url.pathname)).toEqual(['/v1/forecast', '/v1/search', '/v1/search', '/v1/forecast']);
  expect(requests.at(-1).searchParams.get('latitude')).toBe(String(locations[1].latitude));
  expect(requests.at(-1).searchParams.get('longitude')).toBe(String(locations[1].longitude));
});

test('invalid and unmatched queries do not destroy the current weather or waste forecast calls', async ({ page }) => {
  let calls = 0;
  page.on('request', request => { if (request.url().includes('open-meteo.com')) calls++; });
  await open(page);
  await input(page).fill('京');
  await input(page).press('Enter');
  await expect(page.locator('#message')).toContainText('至少');
  expect(calls).toBe(1);
  await page.route(SEARCH, route => route.fulfill({ json: { generationtime_ms: 1.5 } }));
  await input(page).fill('测试空地点');
  await input(page).press('Enter');
  await expect(page.locator('#message')).toContainText('未找到');
  await expect(page.locator('#city')).toHaveText('北京');
  expect(calls).toBe(2);
});

test('429 and broken network clearly identify old data and allow a retry', async ({ page }) => {
  await open(page);
  await setResponse(page, { status: 429 });
  await city(page, '上海').click();
  await expect(page.locator('#message')).toContainText('上限');
  await expect(page.locator('#message')).toContainText('北京');
  await expect(page.locator('#city')).toHaveText('北京');
  await page.route(FORECAST, route => route.abort('internetdisconnected'), { times: 1 });
  await page.locator('#retry').click();
  await expect(page.locator('#message')).toContainText('网络');
  await expect(page.locator('#degree')).toHaveText('27°');
  await setResponse(page, { json: forecast({ code: 61, temp: 22 }) });
  await page.locator('#retry').click();
  await expect(page.locator('#city')).toHaveText('上海');
  await expect(page.locator('#degree')).toHaveText('22°');
  await expect(page.locator('#description')).toContainText('小雨');
  await expect(page.locator('#feedback')).toBeHidden();
});

test('slow city requests can be cancelled and late results cannot replace the latest location', async ({ page }) => {
  await open(page);
  const held = Promise.withResolvers();
  await page.route(FORECAST, route => held.resolve(route), { times: 1 });
  await city(page, '上海').click();
  const slow = await held.promise;
  await expect(page.locator('#cancel')).toBeVisible();
  await expect(page.locator('#message')).toContainText('上海');
  await expect(page.locator('#city')).toHaveText('北京');
  await city(page, '广州').click();
  await expect(page.locator('#city')).toHaveText('广州');
  await slow.fulfill({ json: forecast({ temp: 10 }) });
  await expect(page.locator('#degree')).toHaveText('27°');
  await expect(page.locator('#city')).toHaveText('广州');
  const waiting = Promise.withResolvers();
  await page.route(FORECAST, route => waiting.resolve(route), { times: 1 });
  await city(page, '杭州').click();
  const pending = await waiting.promise;
  await page.locator('#cancel').click();
  await pending.abort();
  await expect(page.locator('#feedback')).toBeHidden();
  await expect(page.locator('#city')).toHaveText('广州');
});

test('timeout on first visit offers recovery without displaying invented weather', async ({ page }) => {
  await page.clock.install({ time: clockAt() });
  const waiting = Promise.withResolvers();
  await page.route(FORECAST, route => route.fulfill({ json: forecast() }));
  await page.route(FORECAST, route => waiting.resolve(route), { times: 1 });
  await page.goto('/');
  const pending = await waiting.promise;
  await expect(input(page)).toBeEditable();
  await expect(page.locator('#now')).toBeHidden();
  await expect(page.locator('#skeleton')).toBeVisible();
  await page.clock.fastForward(11000);
  await expect(page.locator('#message')).toContainText('超时');
  await expect(page.locator('#skeleton')).toBeHidden();
  await pending.abort();
  await expect(page.locator('#report')).toBeHidden();
  await page.locator('#retry').click();
  await expect(page.locator('#city')).toHaveText('北京');
  await expect(page.locator('#degree')).toHaveText('27°');
});

test('cache reuse, manual refresh, cache expiry, and old data after a long-open tab', async ({ page }) => {
  await page.clock.install({ time: clockAt() });
  let calls = 0;
  await page.route(FORECAST, route => {
    calls++;
    return route.fulfill({ json: forecast({ temp: 20 + calls }) });
  });
  await page.goto('/');
  await expect(page.locator('#degree')).toHaveText('21°');
  await city(page, '上海').click();
  await expect(page.locator('#degree')).toHaveText('22°');
  await city(page, '北京').click();
  await expect(page.locator('#degree')).toHaveText('21°');
  await expect(page.locator('#asOf')).toContainText('缓存');
  expect(calls).toBe(2);
  await page.locator('#update').click();
  await expect(page.locator('#degree')).toHaveText('23°');
  await expect(page.locator('#asOf')).not.toContainText('缓存');
  await page.clock.fastForward(11 * 60_000);
  await city(page, '上海').click();
  await expect(page.locator('#degree')).toHaveText('24°');
  await page.clock.fastForward(51 * 60_000);
  await expect(page.locator('#stale')).toContainText('过期');
  await expect(page.locator('#daily li').first()).not.toContainText('今天');
  expect(calls).toBe(4);
});

test('unknown weather and missing data stay distinct from real zeroes', async ({ page }) => {
  const data = forecast({ code: 1000, temp: null });
  data.current.relative_humidity_2m = 0;
  data.hourly.temperature_2m[1] = null;
  data.hourly.precipitation_probability[1] = 0;
  data.daily.sunrise[7] = null;
  data.daily.temperature_2m_min[7] = null;
  await setResponse(page, { json: data });
  await page.clock.setFixedTime(clockAt());
  await page.goto('/');
  await expect(page.locator('#degree')).toHaveText('—');
  await expect(page.locator('#icon')).toHaveAttribute('src', /unknown\.svg$/);
  await expect(page.locator('#humidity')).toHaveText('0%');
  await expect(page.locator('#sunrise')).toHaveText('—');
  await expect(page.locator('#hourly li').first()).toContainText('0%');
  await expect(page.locator('#hourly li').first()).toContainText('—');
  await expect(page.locator('#daily li').first()).toContainText('—');
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|null/);
});

test('weather scenes follow local darkness and weather codes with motion disabled', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, { hour: 21, code: 0, temp: 23 });
  const scene = page.locator('#scene .lake-print');
  await expect(scene).toHaveAttribute('data-night', 'true');
  await expect(scene).toHaveAttribute('data-sky', 'moon');
  await expect(page.locator('#icon')).toHaveAttribute('src', /moon\.svg$/);
  await expect(page.locator('#date')).toContainText('21:30');
  await expect(page.locator('#hourly li').nth(2)).toContainText('00:00');
  await audit(page);
  for (const [code, icon, temp] of [[61, 'rain', 20], [73, 'snow', -2], [66, 'sleet', 0]]) {
    await setResponse(page, { json: forecast({ hour: 21, code, temp }) });
    await page.locator('#update').click();
    await expect(scene).toHaveAttribute('data-sky', icon);
    await expect(scene).toHaveAttribute('data-night', 'true');
    await expect(page.locator('#degree')).toHaveText(temp + '°');
    await expect(page.locator('#icon')).toHaveAttribute('src', new RegExp(icon + '\\.svg$'));
    expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0);
  }
});

test('desktop supports scrolling and WCAG checks on the weather and disambiguation screens', async ({ page }) => {
  await open(page);
  await page.locator('#forward').click();
  await expect(page.locator('#back')).toBeEnabled();
  await page.locator('#back').click();
  await expect(page.locator('#back')).toBeDisabled();
  await audit(page);
  await input(page).fill('朝阳');
  await page.getByRole('button', {name: '查询'}).click();
  await expect(page.locator('#matches button')).toHaveCount(2);
  await audit(page);
});

test.describe('touch entry', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('touch swipe through the hours, then navigate by tapping', async ({ page }) => {
    await open(page);
    await noPageOverflow(page);
    await audit(page);
    const rail = page.locator('#hourly');
    await rail.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await rail.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    for (let step = 0; step <= 7; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: step ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x + width * (0.85 - step * 0.1), y: y + height / 2 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await cdp.detach();
    await expect.poll(() => rail.evaluate(el => el.scrollLeft)).toBeGreaterThan(30);
    await page.locator('#history').tap();
    await expect(page.locator('#daily li').first()).toContainText('均温');
    await page.locator('#future').tap();
    await city(page, '上海').tap();
    await expect(page.locator('#city')).toHaveText('上海');
    await input(page).fill('朝阳');
    await page.getByRole('button', {name: '查询'}).tap();
    await page.locator('#matches button').first().tap();
    await expect(page.locator('#region')).toContainText('辽宁省');
    await noPageOverflow(page);
  });

  test('long place names and a three-digit Fahrenheit value fit small screens', async ({ page }) => {
    await open(page);
    const name = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch';
    await page.route(SEARCH, route => route.fulfill({json: {results: [{ ...locations[0], name }]}}));
    await setResponse(page, { json: forecast({temp: 39}) });
    await input(page).fill(name);
    await page.getByRole('button', { name: '查询' }).tap();
    await expect(page.locator('#city')).toHaveText(name);
    await page.getByRole('button', { name: '华氏度' }).tap();
    await expect(page.locator('#degree')).toHaveText('102°');
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({width, height: 844});
      await noPageOverflow(page);
    }
  });
});

test('inspect an evening shower, return to current conditions, and expand daily details without refetching', async ({ page }) => {
  let calls = 0;
  page.on('request', req => { if (req.url().includes('open-meteo.com')) calls++; });
  await open(page);
  const shower = page.locator('#hourly li button').nth(4);
  await shower.focus();
  await page.keyboard.press('Enter');
  await expect(shower).toHaveAttribute('aria-pressed', 'true');
  await expect(shower).toBeFocused();
  await expect(page.locator('#preview')).toBeVisible();
  await expect(page.locator('#hourReading')).toContainText('18:00');
  await expect(page.locator('#previewRain')).toContainText('65%');
  await expect(page.locator('#feels')).toHaveText('体感 23°');
  await expect(page.locator('#high')).toBeHidden();
  await expect(page.locator('#low')).toBeHidden();
  await expect(page.locator('#degree')).toHaveText('25°');
  await expect(page.locator('#icon')).toHaveAttribute('src', /rain\.svg$/);
  await page.locator('#rainChart').click();
  await expect(shower.locator('.rain-bar')).toBeVisible();
  await page.locator('#rainChart').click();
  await expect(page.locator('#hourly .graph > svg')).toBeVisible();
  const hours = page.locator('#hourly li button');
  const dusk = hours.nth(6);
  await dusk.click();
  await expect(dusk).toBeFocused();
  await expect(page.locator('#date')).toContainText('20:00');
  await expect(page.locator('#scene .lake-print')).toHaveAttribute('data-sky', 'partly-night');
  await page.keyboard.press('ArrowRight');
  await expect(hours.nth(7)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(hours.nth(7)).toBeFocused();
  await expect(page.locator('#scene .lake-print')).toHaveAttribute('data-sky', 'moon');
  await expect(page.locator('#date')).toContainText('21:00');
  await page.locator('#clearHour').click();
  await expect(hours.nth(7)).toBeFocused();
  await expect(page.locator('#preview')).toBeHidden();
  await expect(page.locator('#degree')).toHaveText('27°');
  await expect(page.locator('#feels')).toBeVisible();
  const rows = page.locator('#daily li');
  await rows.first().getByRole('button').click();
  await expect(rows.first().locator('.day-detail')).toBeVisible();
  await expect(rows.first().locator('.day-detail')).toContainText('04:46');
  await rows.nth(1).getByRole('button').click();
  await expect(rows.first().locator('.day-detail')).toBeHidden();
  await expect(rows.nth(1).locator('.day-detail')).toContainText('小雨');
  await page.locator('#history').click();
  await rows.first().getByRole('button').click();
  await expect(rows.first().locator('.day-detail')).toContainText('温差 8°');
  expect(calls).toBe(1);
});

test('cached data becomes stale at local midnight even when the reading is under one hour old', async ({ page }) => {
  await page.clock.install({ time: clockAt(23) });
  await page.route(FORECAST, route => route.fulfill({ json: forecast({ hour: 23, code: 0, temp: 21 }) }));
  await page.goto('/');
  await expect(page.locator('#daily li').first()).toContainText('今天');
  await page.clock.fastForward(31 * 60_000);
  await expect(page.locator('#stale')).toContainText('过期');
  await expect(page.locator('#daily li').first()).not.toContainText('今天');
  await expect(page.locator('#date')).toContainText('23:30');
});
