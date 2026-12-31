import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, clockAt, forecast } from './fixtures.js';

function travelDay() {
  const data = forecast();
  // The first raw sample is 13:00. The displayed strip starts at 14:00.
  data.hourly.apparent_temperature[5] = 15;
  data.hourly.relative_humidity_2m[5] = 96;
  data.hourly.wind_speed_10m[5] = 31;
  data.daily.sunrise[8] = data.daily.time[8] + 4 * 3600 + 52 * 60;
  data.daily.sunset[8] = data.daily.time[8] + 19 * 3600 + 51 * 60;
  return data;
}

async function open(page, data) {
  await page.clock.setFixedTime(clockAt());
  await page.route(FORECAST, route => route.fulfill({ json: data }));
  await page.goto('/');
}

const hour = (page, time) => page.locator('#hourly button').filter({ hasText: time });

test('keyboard preview follows the selected hour and local date, then restores current conditions', async ({ page }) => {
  const calls = [];
  page.on('request', req => {
    if (req.url().includes('open-meteo.com')) calls.push(new URL(req.url()).pathname);
  });
  await open(page, travelDay());
  await hour(page, '18:00').press('Enter');
  await expect(page.locator('#feels')).toBeVisible();
  await expect(page.locator('#feels')).toHaveText('体感 15°');
  await expect(page.locator('#hourReading')).toContainText('18:00');
  await expect(page.locator('#hourReading')).toContainText('体感 15°');
  await expect(page.locator('dt').filter({ hasText: '预报风速' })).toBeVisible();
  await expect(page.locator('dt').filter({ hasText: '预报湿度' })).toBeVisible();
  await expect(page.locator('#windSpeed')).toHaveText('31 km/h');
  await expect(page.locator('#humidity')).toHaveText('96%');
  await page.getByRole('button', { name: '华氏度' }).press('Enter');
  await expect(page.locator('#feels')).toHaveText('体感 59°');
  await expect(page.locator('#hourReading')).toContainText('体感 59°');
  await expect(page.locator('#windSpeed')).toHaveText('31 km/h');
  await hour(page, '00:00').press('Enter');
  await expect(page.locator('#date')).toContainText('2026-06-19');
  await expect(page.locator('#sunrise')).toHaveText('04:52');
  await expect(page.locator('#sunset')).toHaveText('19:51');
  await page.keyboard.press('Escape');
  await expect(page.locator('#feels')).toHaveText('体感 83°');
  await expect(page.locator('dt').filter({ hasText: '当前风速' })).toBeVisible();
  await expect(page.locator('dt').filter({ hasText: '当前湿度' })).toBeVisible();
  await expect(page.locator('#windSpeed')).toHaveText('12 km/h');
  await expect(page.locator('#humidity')).toHaveText('62%');
  await expect(page.locator('#sunrise')).toHaveText('04:46');
  await expect(page.locator('#sunset')).toHaveText('19:45');
  expect(calls).toEqual(['/v1/forecast']);
});

test('unavailable hourly readings and sunrise never borrow current values or hide genuine zeroes', async ({ page }) => {
  const data = travelDay();
  for (const field of ['apparent_temperature', 'relative_humidity_2m', 'wind_speed_10m']) {
    data.hourly[field][5] = null;
    data.hourly[field][6] = 0;
  }
  data.daily.sunrise[8] = null;
  await open(page, data);
  await hour(page, '18:00').click();
  await expect(page.locator('#feels')).toHaveText('体感 —');
  await expect(page.locator('#windSpeed')).toHaveText('—');
  await expect(page.locator('#humidity')).toHaveText('—');
  await hour(page, '19:00').click();
  await expect(page.locator('#feels')).toHaveText('体感 0°');
  await expect(page.locator('#windSpeed')).toHaveText('0 km/h');
  await expect(page.locator('#humidity')).toHaveText('0%');
  await hour(page, '00:00').click();
  await expect(page.locator('#sunrise')).toHaveText('—');
  await expect(page.locator('#sunset')).toHaveText('19:51');
});

test.describe('mobile departure conditions', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('touch preview remains readable with motion reduced and at 320px', async ({ page }) => {
    await open(page, travelDay());
    await hour(page, '18:00').tap();
    await expect(page.locator('#feels')).toHaveText('体感 15°');
    await expect(page.locator('#windSpeed')).toHaveText('31 km/h');
    await expect(page.locator('#humidity')).toHaveText('96%');
    expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0);
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    await page.setViewportSize({ width: 320, height: 844 });
    for (const selector of ['html', '#hourInfo', '.details', '#hero']) {
      expect(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth), selector).toBe(true);
    }
    await page.locator('#clearHour').tap();
    await expect(page.locator('#feels')).toHaveText('体感 29°');
  });
});

test('the two fall-back hours use separate wind samples and allow keyboard traversal', async ({ page }) => {
  const data = forecast({ hour: 0 });
  const midnight = Date.parse('2026-11-01T00:00:00-04:00') / 1000;
  const delta = midnight - data.daily.time[7];
  data.timezone = 'America/New_York';
  data.utc_offset_seconds = -4 * 3600;
  data.current.time += delta;
  for (const series of [data.hourly.time, data.daily.time, data.daily.sunrise, data.daily.sunset]) {
    series.forEach((time, i) => { series[i] = time + delta; });
  }
  // A local 06:46 sunrise occurs at the post-transition offset, not midnight's.
  data.daily.sunrise[7] = Date.parse('2026-11-01T06:46:00-05:00') / 1000;
  data.hourly.wind_speed_10m[1] = 15;
  data.hourly.wind_speed_10m[2] = 24;
  data.hourly.wind_direction_10m.splice(1, 2, 45, 225);
  await page.clock.setFixedTime(new Date(data.current.time * 1000));
  await page.route(FORECAST, route => route.fulfill({ json: data }));
  await page.goto('/');
  await hour(page, '01:00①').press('Enter');
  await expect(page.locator('#hourReading')).toContainText('01:00①');
  await expect(page.locator('#windSpeed')).toHaveText('15 km/h');
  await expect(page.locator('#windTime')).toHaveText('11/01 01:00①');
  await expect(page.locator('#windDirection')).toHaveText('东北风 45°');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('#hourReading')).toContainText('01:00②');
  await expect(page.locator('#windSpeed')).toHaveText('24 km/h');
  await expect(page.locator('#windTime')).toHaveText('11/01 01:00②');
  await expect(page.locator('#windDirection')).toHaveText('西南风 225°');
  await expect(page.locator('#sunrise')).toHaveText('06:46');
});
