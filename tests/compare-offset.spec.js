import { test, expect } from '@playwright/test';
import { FORECAST, forecast } from './fixtures.js';

// Synthetic reports. Both cities return the same sequence of displayed Unix
// timestamps. The request's fixed offset also determines its daily boundaries.
function report(first, timezone, offset) {
  const current = first - 1800;
  const hour = Math.floor(((current + offset) % 86400) / 3600);
  const data = forecast({ hour });
  const shift = current - data.current.time;
  data.timezone = timezone;
  data.utc_offset_seconds = offset;
  data.current.time = current;
  for (const series of [data.daily.time, data.daily.sunrise, data.daily.sunset, data.hourly.time]) {
    series.forEach((t, i) => { series[i] = t + shift; });
  }
  expect(data.hourly.time[1]).toBe(first);
  return data;
}

async function open(page, cities) {
  const saved = cities.map(({ name, country, lat, lon }, index) => ({
    name, country, lat, lon, admin1: '', admin2: '', ...(index === 0 ? { startup: true } : {}),
  }));
  await page.addInitScript(rows => localStorage.setItem('weather.saved.v1', JSON.stringify(rows)), saved);
  await page.clock.setFixedTime(new Date(cities[0].data.current.time * 1000));
  const calls = [];
  await page.route(FORECAST, route => {
    const query = new URL(route.request().url()).searchParams;
    const city = cities.find(c => c.lat === Number(query.get('latitude')) && c.lon === Number(query.get('longitude')));
    calls.push(city.name);
    return route.fulfill({ json: city.data });
  });
  await page.goto('/');
  await expect(page.locator('#city')).toHaveText(cities[0].name);
  return calls;
}

test.describe('fractional offsets on mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('equal 12:30 UTC labels cannot establish the same model hour for Adelaide and St. John’s', async ({ page }) => {
    // 2027-01-15 12:30 UTC. With the server's offset truncation, the underlying
    // model reads are 13:00 and 12:00 UTC respectively, despite identical labels.
    const first = 1800016200;
    const calls = await open(page, [
      { name: '阿德莱德', country: '澳大利亚', lat: -34.93, lon: 138.6, data: report(first, 'Australia/Adelaide', 37800) },
      { name: '圣约翰斯', country: '加拿大', lat: 47.56, lon: -52.71, data: report(first, 'America/St_Johns', -12600) },
    ]);
    const hour = page.locator('#hourly time').first();
    await expect(hour).toHaveText('23:00');
    await page.locator('#openSaved').tap();
    await page.locator('#openCompare').tap();
    expect(calls).toEqual(['阿德莱德']);
    await page.locator('#compareCity').selectOption('47.56,-52.71');
    await expect(page.locator('#compareMessage')).toContainText('无法可靠对齐');
    await expect(page.locator('#compareResult')).toBeHidden();
    await expect(page.locator('#compareDelta')).toBeEmpty();
    await expect(page.locator('#city')).toHaveText('阿德莱德');
    await page.locator('#openCompare').tap();
    await page.locator('#savedList .visit').filter({ hasText: '圣约翰斯' }).tap();
    await expect(page.locator('#city')).toHaveText('圣约翰斯');
    await expect(hour).toHaveText('09:00');
    expect(calls).toEqual(['阿德莱德', '圣约翰斯']);
  });
});

test('keyboard comparison preserves both New York 01:00 instants and local dates across fall-back', async ({ page }) => {
  const first = 1793509200;
  const ny = report(first, 'America/New_York', -14400);
  expect(ny.hourly.time[2]).toBe(1793512800);
  ny.hourly.temperature_2m.splice(1, 2, 22, 19);
  ny.hourly.precipitation_probability.splice(1, 2, 11, 72);
  const calls = await open(page, [
    { name: '洛杉矶', country: '美国', lat: 34.05, lon: -118.24, data: report(first, 'America/Los_Angeles', -25200) },
    { name: '纽约', country: '美国', lat: 40.71, lon: -74.01, data: ny },
  ]);
  await page.locator('#openSaved').press('Enter');
  await page.locator('#openCompare').press('Enter');
  await expect(page.locator('#compareCity')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const left = page.locator('#compareLeft .compare-clock');
  const right = page.locator('#compareRight');
  const clock = right.locator('.compare-clock');
  await expect(left).toHaveText('10/31 22:00 GMT-7');
  await expect(clock).toHaveText('11/01 01:00 GMT-4');
  await expect(clock).toHaveAttribute('datetime', '2026-11-01T05:00:00.000Z');
  await expect(right.locator('.compare-temp')).toHaveText('22°');
  await expect(right.locator('.compare-rain')).toHaveText('11%');
  await expect(right.locator('.compare-interval')).toContainText(/00:00.*GMT-4.*01:00.*GMT-4/);
  await page.locator('#compareRange').press('ArrowRight');
  await expect(left).toHaveText('10/31 23:00 GMT-7');
  await expect(clock).toHaveText('11/01 01:00 GMT-5');
  await expect(clock).toHaveAttribute('datetime', '2026-11-01T06:00:00.000Z');
  await expect(right.locator('.compare-temp')).toHaveText('19°');
  await expect(right.locator('.compare-rain')).toHaveText('72%');
  await expect(right.locator('.compare-interval')).toContainText(/01:00.*GMT-4.*01:00.*GMT-5/);
  expect(calls).toEqual(['洛杉矶', '纽约']);
});
