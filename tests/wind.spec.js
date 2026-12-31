import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, clockAt, forecast } from './fixtures.js';

async function open(page, data) {
  const calls = [];
  await page.clock.setFixedTime(clockAt());
  await page.route(FORECAST, route => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({json: data});
  });
  await page.goto('/');
  await expect(page.locator('#windRange')).toHaveValue('0');
  return calls;
}

test('wind and home previews stay in sync, take the short turn across north and restore focus', async ({page}) => {
  const data = forecast();
  // Index 0 in the raw response is 13:00. The first displayed hour is 14:00.
  data.hourly.wind_direction_10m.splice(1, 2, 355, 5);
  data.hourly.wind_direction_10m[32] = 225; // Tomorrow 21:00
  const calls = await open(page, data);
  const range = page.locator('#windRange');
  const rotor = page.locator('#windRotor');
  const angle = () => rotor.evaluate(el => Number(el.style.transform.match(/rotate\(([-.\d]+)deg\)/)?.[1]));
  const hours = page.locator('#hourly button');
  await expect(range).toHaveAccessibleName(/风/);
  await expect(page.locator('#windDirection')).toContainText(/西北风.*315°/);
  await expect(page.locator('#windTime')).toContainText('13:30');
  await hours.first().press('Enter');
  await expect(range).toHaveValue('1');
  await expect(page.locator('#windDirection')).toContainText(/北风.*355°/);
  const before = await angle();
  await range.press('ArrowRight');
  await expect(range).toBeFocused();
  await expect(hours.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(hours.first()).toHaveCSS('transition-property', 'transform');
  await expect(page.locator('#windDirection')).toContainText(/北风.*5°/);
  await expect(page.locator('#windTime')).toContainText('15:00');
  await expect(page.locator('#windSpeed')).toHaveText('18 km/h');
  await expect(page.locator('#hourReading')).toContainText('15:00');
  expect(await angle() - before).toBeCloseTo(10);
  await range.press('End');
  await expect(range).toHaveValue('24');
  await expect(hours.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#date')).toContainText('2026-06-19');
  await expect(page.locator('#windTime')).toContainText('13:00');
  await page.keyboard.press('Escape');
  await expect(range).toBeFocused();
  await expect(range).toHaveValue('0');
  await expect(page.locator('#windSpeed')).toHaveText('12 km/h');
  await expect(page.locator('#windDirection')).toContainText('西北风');
  await expect(page.locator('#hourly [aria-pressed=true]')).toHaveCount(0);

  await page.locator('#daily > ol > li > button').nth(1).press('Enter');
  await page.locator('#planRange').press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#planTime')).toHaveText('21:00');
  await expect(page.locator('#planDirection')).toContainText('西南风');
  await expect(range).toHaveValue('0');
  expect(calls).toEqual(['/v1/forecast']);
});

test('calm, missing, faint wind and either spelling of north have distinct readings', async ({page}) => {
  const data = forecast();
  data.hourly.wind_speed_10m.splice(1, 6, 0, 14, null, 0.3, 9, 13);
  data.hourly.wind_direction_10m.splice(1, 6, 270, null, 180, 90, 0, 360);
  const calls = await open(page, data);
  const range = page.locator('#windRange');
  const direction = page.locator('#windDirection');
  const speed = page.locator('#windSpeed');
  const rotor = page.locator('#windRotor');
  for (const [reading, label] of [['0 km/h', '静风'], ['14 km/h', '—'], ['—', '—']]) {
    await range.press('ArrowRight');
    await expect(speed).toHaveText(reading);
    await expect(direction).toContainText(label);
    await expect(rotor).toBeHidden();
  }
  await range.press('ArrowRight');
  await expect(speed).not.toHaveText('0 km/h');
  await expect(direction).toContainText('东风');
  await expect(rotor).toBeVisible();
  for (const expected of ['9 km/h', '13 km/h']) {
    await range.press('ArrowRight');
    await expect(speed).toHaveText(expected);
    await expect(direction).toContainText('北风');
    await expect(rotor).toBeVisible();
  }
  expect(calls).toEqual(['/v1/forecast']);
});

test.describe('touch wind forecast', () => {
  test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, reducedMotion: 'reduce'});
  test('dragging across midnight updates the same forecast at 390 and fits 320 without animation', async ({page}) => {
    const data = forecast();
    data.hourly.wind_direction_10m[12] = 135;
    const calls = await open(page, data);
    const range = page.locator('#windRange');
    await range.scrollIntoViewIfNeeded();
    const box = await range.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    try {
      for (let i = 0; i <= 12; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{x: box.x + 12 + (box.width - 24) * i / 24, y: box.y + box.height / 2}],
        });
      }
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    } finally {
      await cdp.detach();
    }
    await expect(range).toHaveValue('12');
    expect(Math.abs((await range.boundingBox()).y - box.y)).toBeLessThan(2);
    await expect(page.locator('#windTime')).toContainText('01:00');
    await expect(page.locator('#windDirection')).toContainText('东南风');
    await expect(page.locator('#hourly button').nth(11)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#date')).toContainText('2026-06-19');
    const panel = page.locator('#details');
    expect(await panel.evaluate(el => el.getAnimations({subtree:true}).length)).toBe(0);
    const audit = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(audit.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844});
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetWidth <= innerWidth)).toBe(true);
    }
    await page.locator('#clearHour').tap();
    await expect(range).toHaveValue('0');
    expect(calls).toEqual(['/v1/forecast']);
  });
});
