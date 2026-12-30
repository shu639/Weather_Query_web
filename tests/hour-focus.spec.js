import { test, expect } from '@playwright/test';
import { FORECAST, clockAt, forecast, mockWeather } from './fixtures.js';

// Measure clipping by the horizontal rail independently of the page's vertical scroll.
function visibleFraction(cell) {
  return cell.evaluate(button => {
    const rail = button.closest('#hourly').getBoundingClientRect();
    const box = button.getBoundingClientRect();
    const pixels = Math.min(rail.right, box.right) - Math.max(rail.left, box.left);
    return Math.max(0, pixels) / box.width;
  });
}

test('24 forecast hours occupy one Tab stop in either direction', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  const rail = page.locator('#hourly');
  const hours = rail.locator('button');
  const peak = page.locator('#peak');
  await expect(rail).toHaveRole('toolbar');
  await expect(rail).toHaveAccessibleName(/.+/);
  await expect(hours).toHaveCount(24);
  await peak.focus();
  await page.keyboard.press('Tab');
  await expect(hours.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#future')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(hours.first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(peak).toBeFocused();

  await page.keyboard.press('Tab');
  await page.keyboard.press('End');
  await expect(hours.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(hours.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(hours.nth(1)).toBeFocused();
  await expect(page.locator('#preview')).toBeHidden();
  await page.keyboard.press('Space');
  await expect(hours.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#returnNow').press('Enter');
  await expect(page.locator('#preview')).toBeHidden();
  await expect(page.locator('#update')).toBeFocused();
});

test('chart changes and expiry preserve the focused hour independently of the preview', async ({ page }) => {
  let calls = 0;
  await page.clock.install({ time: clockAt() });
  await page.route(FORECAST, route => {
    calls++;
    return route.fulfill({ json: forecast() });
  });
  await page.goto('/');
  const hours = page.locator('#hourly button');
  const selected = hours.last();
  const cursor = hours.nth(22);
  await hours.first().press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await expect(cursor).toBeFocused();
  await expect(cursor).toContainText('12:00');
  await expect(selected).toHaveAttribute('aria-pressed', 'true');

  const chart = page.locator('#rainChart');
  await chart.click();
  await expect(chart).toBeFocused();
  await page.locator('#peak').press('Tab');
  await expect(cursor).toBeFocused();
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await page.clock.fastForward(61 * 60000);
  await expect(page.locator('#stale')).toContainText('过期');
  await expect(cursor).toBeFocused();
  await expect(cursor).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => visibleFraction(cursor)).toBeGreaterThanOrEqual(0.98);
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#date')).toContainText('2026-06-19');
  await expect(page.locator('#date')).toContainText('13:00');
  expect(calls).toBe(1);
});

test.describe('touch paging', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('returning from a scrolled preview reveals the original hour', async ({ page }) => {
    await mockWeather(page);
    await page.goto('/');
    const original = page.locator('#hourly button').nth(1);
    await original.tap();
    await expect(original).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#forward').tap();
    await expect.poll(() => visibleFraction(original)).toBe(0);
    await page.locator('#clearHour').tap();
    await expect(original).toBeFocused();
    await expect(original).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => visibleFraction(original)).toBeGreaterThanOrEqual(0.98);
    await page.keyboard.press('Tab');
    await expect(page.locator('#future')).toBeFocused();
  });
});

test('an empty hourly series leaves no empty toolbar or keyboard stop', async ({ page }) => {
  const data = forecast();
  data.hourly = { time: [] };
  await page.clock.setFixedTime(clockAt());
  await page.route(FORECAST, route => route.fulfill({ json: data }));
  await page.goto('/');
  const rail = page.locator('#hourly');
  await expect(rail).toContainText('暂无逐小时数据');
  await expect(rail).not.toHaveRole('toolbar');
  expect(await rail.getAttribute('tabindex')).toBeNull();
  await expect(rail.locator('button')).toHaveCount(0);
  await page.locator('#update').press('Tab');
  await expect(page.locator('#future')).toBeFocused();
});
