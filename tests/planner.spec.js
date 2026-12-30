import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, SEARCH, locations, clockAt, forecast } from './fixtures.js';

const row = (page, i = 1) => page.locator('#daily > ol > li').nth(i).locator(':scope > button');
const planner = page => page.locator('#daily .day-detail #planner');
const slider = page => planner(page).locator('#planRange');

function trip() {
  const data = forecast();
  // 13:30 in the city. The home strip ends at 13:00 tomorrow.
  const i = data.hourly.time.indexOf(Date.parse('2026-06-19T21:00:00+08:00') / 1000);
  data.hourly.temperature_2m[i] = 24;
  data.hourly.apparent_temperature[i] = 22;
  data.hourly.weather_code[i] = 80;
  data.hourly.precipitation_probability[i] = 72;
  data.hourly.wind_speed_10m[i] = 19;
  data.hourly.relative_humidity_2m[i] = 91;
  return data;
}

async function visit(page, data = trip()) {
  const calls = [];
  await page.clock.install({ time: clockAt() });
  await page.route(FORECAST, route => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    expect(url.searchParams.get('forecast_hours')).toBe('170');
    const target = url.searchParams.get('latitude') === String(locations[0].latitude);
    return route.fulfill({ json: target ? data : forecast() });
  });
  await page.route(SEARCH, route => {
    calls.push('/v1/search');
    return route.fulfill({json: {results: locations}});
  });
  await page.goto('/');
  await expect(page.locator('#hourly button')).toHaveCount(24);
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  await page.locator('#cityInput').fill('朝阳');
  if (touch) {
    await page.getByRole('button', { name: '查询' }).tap();
    await page.locator('#matches button').first().tap();
  } else {
    await page.locator('#cityInput').press('Enter');
    await expect(page.locator('#matches button').first()).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('#region')).toContainText('辽宁省');
  await expect(page.locator('#hourly button time').last()).toHaveAttribute('datetime', '2026-06-19T13:00');
  return calls;
}

async function evening(page) {
  await slider(page).press('End');
  await expect(page.locator('#planTime')).toHaveText('23:00');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(slider(page)).toHaveValue('21');
}

async function checkEvening(page) {
  await expect(row(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#planTime')).toHaveText('21:00');
  await expect(page.locator('#planWeather')).toHaveText('小阵雨');
  await expect(page.locator('#planTemp')).toHaveText('24°');
  await expect(page.locator('#planFeels')).toHaveText('22°');
  await expect(page.locator('#planRain')).toHaveText('72%');
  await expect(page.locator('#planInterval')).toHaveText('20:00–21:00');
  await expect(page.locator('#planWind')).toHaveText('19 km/h');
  await expect(page.locator('#planHumidity')).toHaveText('91%');
  await expect(page.locator('#planSky')).toHaveAttribute('data-night', 'true');
}

test('tomorrow at 21:00 and the seventh day without changing the home preview or requesting again', async ({ page }) => {
  const data = trip();
  data.hourly.wind_speed_10m[6 * 24 + 23 - 13] = 33;
  const calls = await visit(page, data);
  const selected = page.locator('#hourly button').first();
  await selected.press('Enter');
  await page.locator('#history').press('Tab');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(slider(page)).toBeFocused();
  await evening(page);
  await checkEvening(page);
  await page.locator('#planPrev').press('Enter');
  await expect(page.locator('#planTime')).toHaveText('20:00');
  await page.locator('#planNext').press('Enter');
  await expect(page.locator('#planTime')).toHaveText('21:00');
  await page.keyboard.press('Escape');
  await expect(row(page)).toBeFocused();
  await expect(planner(page)).toHaveCount(0);
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#date')).toContainText('14:00');
  await row(page, 6).press('Enter');
  await slider(page).press('End');
  await expect(page.locator('#planWind')).toHaveText('33 km/h');
  expect(calls).toEqual(['/v1/forecast', '/v1/search', '/v1/forecast']);
});

test('unit, chart and stale updates preserve the time and restore the active control', async ({ page }) => {
  await visit(page);
  await row(page).press('Enter');
  await evening(page);
  await page.getByRole('button', { name: '华氏度' }).click();
  await page.locator('#rainChart').click();
  await expect(page.locator('#planTemp')).toHaveText('75°');
  await expect(page.locator('#planFeels')).toHaveText('72°');
  await expect(page.locator('#planRain')).toHaveText('72%');
  await slider(page).focus();
  await page.clock.fastForward(61 * 60000);
  await expect(page.locator('#planStale')).toContainText('过期');
  await expect(slider(page)).toHaveValue('21');
  await expect(slider(page)).toBeFocused();
  await page.locator('#closePlan').click();
  await expect(row(page)).toBeFocused();
});

test('missing readings, gaps, a missing day and a one-sample day never borrow values', async ({ page }) => {
  const data = trip();
  for (const key of ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m']) data.hourly[key][32] = null;
  data.hourly.wind_speed_10m[32] = 0;
  data.hourly.precipitation_probability[32] = 0;
  for (const series of Object.values(data.hourly)) {
    series.splice(35, 47);
    series.splice(16, 1);
  }
  await visit(page, data);
  await row(page).click();
  await expect(page.locator('#planHint')).toContainText('断档');
  await slider(page).press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  for (const key of ['planTemp', 'planFeels', 'planHumidity']) {
    await expect(page.locator('#' + key)).toHaveText('—');
  }
  await expect(page.locator('#planWind')).toHaveText('0 km/h');
  await expect(page.locator('#planRain')).toHaveText('0%');
  await row(page, 2).click();
  await expect(page.locator('.plan-empty')).toBeVisible();
  await expect(planner(page)).toHaveCount(0);
  await row(page, 3).click();
  await expect(slider(page)).toBeDisabled();
  await expect(page.locator('#planTime')).toHaveText('23:00');
  await page.locator('#history').click();
  await row(page, 3).click();
  await expect(planner(page)).toHaveCount(0);
});

test.describe('touch planner', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('dragging to tomorrow at 21:00 leaves the date in place without overflow or extra requests', async ({ page }) => {
    const calls = await visit(page);
    await row(page).tap();
    const range = slider(page);
    await expect(range).toHaveValue('12');
    await range.scrollIntoViewIfNeeded();
    const box = await range.boundingBox();
    const startY = (await row(page).boundingBox()).y;
    const cdp = await page.context().newCDPSession(page);
    try {
      for (let step = 0; step <= 12; step++) {
        const index = 12 + 9 * step / 12;
        await cdp.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: box.x + 12 + (box.width - 24) * index / 23, y: box.y + box.height / 2 }],
        });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await cdp.detach();
    }
    await expect(range).toHaveValue('21');
    await checkEvening(page);
    expect(Math.abs((await row(page).boundingBox()).y - startY)).toBeLessThan(2);
    expect(await planner(page).evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(audit.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await planner(page).evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetWidth <= innerWidth)).toBe(true);
    }
    await page.locator('#closePlan').tap();
    await expect(planner(page)).toHaveCount(0);
    await expect(row(page)).toBeFocused();
    expect(calls).toEqual(['/v1/forecast', '/v1/search', '/v1/forecast']);
  });
});
