import { test, expect } from '@playwright/test';
import { FORECAST, clockAt, forecast } from './fixtures.js';

async function open(page, data = forecast()) {
  await page.clock.setFixedTime(clockAt());
  await page.route(FORECAST, route => route.fulfill({ json: data }));
  await page.goto('/');
  await expect(page.locator('#daylight')).toBeVisible();
}

const hour = (page, time) => page.locator('#hourly button').filter({ hasText: time });

test('daylight follows the selected local instant without new requests', async ({ page }) => {
  const calls = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.hostname.endsWith('.open-meteo.com')) calls.push(url.pathname);
  });
  await open(page);
  const event = page.locator('#sunEvent');
  await expect(page.locator('#date')).toContainText('13:30');
  await expect(page.locator('#daylight')).toHaveAttribute('data-phase', 'day');
  await expect(event).toContainText('距日落约 6 小时 15 分');
  await expect(page.locator('#sunDuration')).toContainText('昼长约 14 小时 59 分');
  await hour(page, '18:00').press('Enter');
  await expect(event).toContainText('距日落约 1 小时 45 分');
  await hour(page, '21:00').press('Space');
  await expect(event).toContainText('距日出约 7 小时 46 分');
  await expect(page.locator('.sun-point')).toBeHidden();
  await expect(page.locator('#daylight')).not.toHaveAttribute('data-phase', 'day');
  await hour(page, '00:00').press('Enter');
  await expect(page.locator('#date')).toContainText('2026-06-19');
  await expect(event).toContainText('距日出约 4 小时 46 分');
  await page.keyboard.press('Escape');
  await expect(event).toContainText('距日落约 6 小时 15 分');
  expect(calls).toEqual(['/v1/forecast']);
});

test('a sunset after local midnight belongs to the daylight interval that started yesterday', async ({ page }) => {
  const data = forecast();
  const midnight = data.daily.time[8];
  data.daily.sunset[7] = midnight + 100 * 60;
  data.hourly.is_day = data.hourly.time.map((time, i) =>
    time < data.daily.sunset[7] ? 1 : data.hourly.is_day[i]);
  await open(page, data);
  await hour(page, '00:00').click();
  await expect(page.locator('#daylight')).toHaveAttribute('data-phase', 'day');
  await expect(page.locator('#sunEvent')).toContainText('距日落约 1 小时 40 分');
  await expect(page.locator('#sunrise')).toHaveText('前日 04:46');
  await expect(page.locator('#sunset')).toHaveText('01:40');
  await hour(page, '02:00').click();
  await expect(page.locator('#sunEvent')).toContainText('距日出约 2 小时 46 分');
});

test('polar day, polar night and absent events are distinct on refresh', async ({ page }) => {
  const data = forecast();
  const midnight = data.daily.time[7];
  data.daily.sunrise[7] = midnight;
  data.daily.sunset[7] = midnight + 86400;
  await open(page, data);
  const event = page.locator('#sunEvent');
  await expect(event).toContainText('极昼');
  await expect(page.locator('#daylight')).not.toContainText('00:00');
  data.daily.sunset[7] = midnight;
  data.current.is_day = 0;
  await page.locator('#update').click();
  await expect(event).toContainText('极夜');
  await expect(page.locator('#daylight')).not.toContainText('00:00');
  data.daily.sunrise[7] = data.daily.sunset[7] = null;
  await page.locator('#update').click();
  await expect(event).toContainText('升落时间暂缺');
  await expect(page.locator('#daylight')).not.toContainText(/极昼|极夜|NaN|距日[出落]/);
});

test.describe('mobile daylight preview', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('touch updates daylight without motion or horizontal overflow', async ({ page }) => {
    await open(page);
    await hour(page, '18:00').tap();
    await expect(page.locator('#sunEvent')).toContainText('距日落约 1 小时 45 分');
    const daylight = page.locator('#daylight');
    const fraction = await daylight.evaluate(el => {
      const plot = el.querySelector('.sun-plot').getBoundingClientRect();
      const point = el.querySelector('.sun-point').getBoundingClientRect();
      return ((point.left + point.width / 2 - plot.left) / plot.width * 320 - 18) / 284;
    });
    expect(fraction).toBeCloseTo((18*60 - 286) / (19*60 + 45 - 286), 3);
    expect(await daylight.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await daylight.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.locator('#clearHour').tap();
    await expect(page.locator('#sunEvent')).toContainText('距日落约 6 小时 15 分');
  });
});
