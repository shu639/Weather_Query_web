import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, clockAt, forecast } from './fixtures.js';

const beijing = '39.9042,116.4074';
const shanghai = '31.2304,121.4737';
const newYork = '40.71,-74.01';
const kathmandu = '27.72,85.32';
const cities = [
  [beijing, '北京', '中国'], [shanghai, '上海', '中国'],
  [newYork, '纽约', '美国'], [kathmandu, '加德满都', '尼泊尔'],
].map(([key, name, country]) => {
  const [lat, lon] = key.split(',').map(Number);
  return { name, country, lat, lon, admin1: '', admin2: '' };
});

function response(key) {
  const data = forecast();
  if (key === newYork) {
    data.timezone = 'America/New_York';
    data.utc_offset_seconds = -14400;
    // Remove 06:00 UTC. Pair 07:00 UTC with Beijing's second sample, not its first.
    const h = data.hourly;
    h.temperature_2m[2] = 12;
    h.apparent_temperature[2] = 10;
    h.relative_humidity_2m[2] = 91;
    h.wind_speed_10m[2] = 7;
    h.precipitation_probability[2] = 72;
    h.is_day[2] = 0;
    h.temperature_2m[3] = null;
    for (const series of Object.values(h)) series.splice(1, 1);
  } else if (key === kathmandu) {
    data.timezone = 'Asia/Kathmandu';
    data.utc_offset_seconds = 20700;
    data.hourly.time = data.hourly.time.map(t => t + 900);
  }
  return data;
}

async function open(page) {
  const calls = [];
  await page.clock.install({ time: clockAt() });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.hostname === 'api.open-meteo.com') {
      calls.push(url.searchParams.get('latitude') + ',' + url.searchParams.get('longitude'));
    }
  });
  await page.route(FORECAST, route => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: response(params.get('latitude') + ',' + params.get('longitude')) });
  });
  await page.goto('/');
  await expect(page.locator('#city')).toHaveText('北京');
  await page.evaluate(rows => localStorage.setItem('weather.saved.v1', JSON.stringify(rows)), cities);
  return calls;
}

async function enter(page) {
  await page.locator('#openSaved').press('Enter');
  await page.locator('#openCompare').press('Enter');
  await expect(page.locator('#saved #comparison')).toBeVisible();
  return page.locator('#compareCity');
}

test('align instants across time zones and missing samples, keeping the original preview and focus', async ({ page }) => {
  const calls = await open(page);
  const preview = page.locator('#hourly button').nth(4);
  await preview.press('Enter');
  const city = await enter(page);
  await expect(city.locator('option[value="' + beijing + '"]')).toHaveCount(0);
  expect(calls).toEqual([beijing]);
  await city.selectOption(newYork);
  const left = page.locator('#compareLeft');
  const right = page.locator('#compareRight');
  await expect(left.locator('.compare-clock')).toContainText(/15:00.*GMT\+8/);
  await expect(right.locator('.compare-clock')).toContainText(/03:00.*GMT-4/);
  await expect(left.locator('.compare-temp')).toContainText('30°');
  await expect(left.locator('.compare-interval')).toHaveText('14:00–15:00');
  await expect(right.locator('.compare-interval')).toHaveText('02:00–03:00');
  await expect(right.locator('.compare-direction')).toHaveText('北风 341°');
  for (const [field, value] of Object.entries({
    temp: '12°', feels: '10°', wind: '7 km/h', humidity: '91%', rain: '72%',
  })) await expect(right.locator('.compare-' + field)).toContainText(value);
  await expect(page.locator('#compareDelta')).toContainText('18');
  await page.locator('#compareRange').press('ArrowRight');
  await expect(right.locator('.compare-clock')).toContainText('04:00');
  await expect(right.locator('.compare-temp')).toContainText('—');
  await expect(page.locator('#compareCursor i').last()).toBeHidden();
  await expect(page.locator('#comparePlot path').last()).toHaveAttribute('d', /^M[^M]+M/);
  await expect(page.locator('#compareDelta')).not.toContainText(/18|29|NaN/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#openCompare')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#openSaved')).toBeFocused();
  await expect(preview).toHaveAttribute('aria-pressed', 'true');
  expect(calls).toEqual([beijing, newYork]);
});

test('reuse the home cache and never compare misaligned fractional-offset samples', async ({ page }) => {
  const calls = await open(page);
  for (const name of ['上海', '北京']) {
    await page.locator('#quick').getByRole('button', { name }).click();
    await expect(page.locator('#city')).toHaveText(name);
  }
  const city = await enter(page);
  await city.selectOption(shanghai);
  await expect(page.locator('#compareResult')).toBeVisible();
  expect(calls).toEqual([beijing, shanghai]);
  await city.selectOption(kathmandu);
  await expect(page.locator('#compareMessage')).toContainText('无法可靠对齐');
  await expect(page.locator('#compareDelta')).toBeEmpty();
  await expect(page.locator('#compareResult')).toBeHidden();
  expect(calls).toEqual([beijing, shanghai, kathmandu]);
});

test('a gap between two valid whole-hour reports does not invent a forecast', async ({page}) => {
  const calls = await open(page);
  const city = await enter(page);
  const data = response(shanghai);
  for (const values of Object.values(data.hourly)) values.splice(0, 25);
  await page.route(FORECAST, route => route.fulfill({json:data}), {times:1});
  await city.selectOption(shanghai);
  await expect(page.locator('#compareMessage')).toContainText('没有共同');
  await expect(page.locator('#compareResult')).toBeHidden();
  expect(calls).toEqual([beijing, shanghai]);
});

test('rate limiting requires an explicit retry and an expired comparison is no longer shown', async ({ page }) => {
  const calls = await open(page);
  const city = await enter(page);
  await page.route(FORECAST, route => route.fulfill({ status: 429 }), { times: 1 });
  await city.selectOption(shanghai);
  await expect(page.locator('#compareMessage')).toContainText('上限');
  await expect(page.locator('#compareResult')).toBeHidden();
  expect(calls).toEqual([beijing, shanghai]);
  await page.locator('#compareRetry').click();
  await expect(page.locator('#compareResult')).toBeVisible();
  await page.clock.fastForward(61 * 60000);
  await expect(page.locator('#compareMessage')).toContainText('过期');
  await expect(page.locator('#compareResult')).toBeHidden();
  expect(calls).toEqual([beijing, shanghai, shanghai]);
});

test('changing destination and leaving the comparison discard late responses', async ({ page }) => {
  const calls = await open(page);
  const city = await enter(page);
  const held = Promise.withResolvers();
  await page.route(FORECAST, route => held.resolve(route), { times: 1 });
  await city.selectOption(shanghai);
  const first = await held.promise;
  await expect(page.locator('#compareCancel')).toBeVisible();
  await city.selectOption(newYork);
  const clock = page.locator('#compareRight .compare-clock');
  await expect(clock).toContainText('03:00');
  await first.fulfill({ json: forecast() });
  await expect(clock).toContainText('03:00');
  const pending = Promise.withResolvers();
  await page.route(FORECAST, route => pending.resolve(route), { times: 1 });
  await city.selectOption(kathmandu);
  const second = await pending.promise;
  await page.keyboard.press('Escape');
  await expect(page.locator('#openCompare')).toBeFocused();
  await second.fulfill({ json: response(kathmandu) });
  await expect(page.locator('#comparison')).toBeHidden();
  await expect(page.locator('#city')).toHaveText('北京');
  expect(calls).toEqual([beijing, shanghai, newYork, kathmandu]);
});

test.describe('mobile comparison', () => {
  test.use({ viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  test('touch navigation uses no extra requests and fits a narrow viewport', async ({ page }) => {
    const calls = await open(page);
    await page.locator('#openSaved').tap();
    await page.locator('#openCompare').tap();
    await page.locator('#compareCity').selectOption(newYork);
    const range = page.locator('#compareRange');
    await expect(range).toBeVisible();
    await expect(range).toHaveValue('0');
    const box = await range.boundingBox();
    await range.tap({position: {x: box.width * .75, y: box.height / 2}});
    await expect.poll(async () => Number(await range.inputValue())).toBeGreaterThan(0);
    const dialog = page.locator('#saved');
    expect(await dialog.evaluate(el => el.getAnimations({subtree: true}).length)).toBe(0);
    const audit = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(audit.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetWidth <= innerWidth)).toBe(true);
    }
    expect(calls).toEqual([beijing, newYork]);
  });
});

test('cancel, timeout and removal in another tab stop comparison without changing the home city', async ({ page, context }) => {
  const calls = await open(page);
  const city = await enter(page);
  const cancelled = Promise.withResolvers();
  await page.route(FORECAST, route => cancelled.resolve(route), {times:1});
  await city.selectOption(shanghai);
  const first = await cancelled.promise;
  await page.locator('#compareCancel').click();
  await first.fulfill({json: forecast()});
  await expect(city).toBeFocused();
  await expect(page.locator('#compareResult')).toBeHidden();
  const timedOut = Promise.withResolvers();
  await page.route(FORECAST, route => timedOut.resolve(route), {times:1});
  await city.selectOption(shanghai);
  const second = await timedOut.promise;
  await page.clock.fastForward(11000);
  await expect(page.locator('#compareMessage')).toContainText('超时');
  await second.fulfill({json: forecast()});
  expect(calls).toEqual([beijing, shanghai, shanghai]);
  await page.locator('#compareRetry').click();
  await expect(page.locator('#compareResult')).toBeVisible();
  const other = await context.newPage();
  await other.route(FORECAST, route => route.fulfill({json:forecast()}));
  await other.goto('/');
  await other.locator('#openSaved').click();
  await other.locator('#savedList li').filter({hasText: '上海'}).locator('.remove').click();
  await expect(page.locator('#compareMessage')).toContainText('移出收藏');
  await expect(page.locator('#compareResult')).toBeHidden();
  await expect(page.locator('#city')).toHaveText('北京');
  expect(calls).toEqual([beijing, shanghai, shanghai, shanghai]);
  await other.close();
});

test('unit changes scale the difference without adding the Fahrenheit offset', async ({ page }) => {
  await open(page);
  await page.getByRole('button', {name:'华氏度'}).click();
  const city = await enter(page);
  await city.selectOption(newYork);
  await expect(page.locator('#compareDelta')).toContainText('32.4°F');
  await expect(page.locator('#compareRight .compare-temp')).toHaveText('54°');
  await expect(page.locator('#compareLeft .compare-temp')).toHaveText('86°');
  await expect(page.locator('#compareRight .compare-feels')).toHaveText('50°');
});

test('ambiguous names include coordinates and disappearing controls restore keyboard focus', async ({page}) => {
  const calls = await open(page);
  const duplicate = {...cities[0], lat:31.2304, lon:121.4737};
  await page.evaluate(row => localStorage.setItem('weather.saved.v1', JSON.stringify([row])), duplicate);
  const city = await enter(page);
  await expect(page.locator('#compareWith')).toContainText('39.9042°');
  await expect(city.locator('option').last()).toContainText('31.2304°');
  const held = Promise.withResolvers();
  await page.route(FORECAST, route => held.resolve(route), {times:1});
  await page.keyboard.press('ArrowDown');
  const request = await held.promise;
  await page.keyboard.press('Tab');
  await expect(page.locator('#compareCancel')).toBeFocused();
  const data = forecast();
  data.hourly.temperature_2m[1] = 20;
  await request.fulfill({json:data});
  await expect(city).toBeFocused();
  await expect(page.locator('#compareDelta')).toContainText(/31\.2304.*39\.9042/);
  await expect(page.locator('#compareLeft .compare-region')).toContainText('39.9042°');
  await expect(page.locator('#compareRight .compare-region')).toContainText('31.2304°');
  await page.keyboard.press('Tab');
  await expect(page.locator('#compareRange')).toBeFocused();
  await page.clock.fastForward(61 * 60000);
  await expect(city).toBeFocused();
  expect(calls).toEqual([beijing, shanghai]);
});
