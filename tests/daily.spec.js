import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, clockAt, forecast, mockWeather } from './fixtures.js';

const day = (page, index) => page.locator('#daily > ol > li').nth(index);
const row = (page, index) => day(page, index).locator(':scope > button');
const detail = (page, index) => day(page, index).locator('.day-detail');
const selected = page => page.locator('#daily [aria-expanded="true"]');

test('keyboard navigation keeps the chosen local date and converts differences without extra requests', async ({ page }) => {
  const requests = [];
  page.on('request', req => {
    if (req.url().includes('open-meteo.com')) requests.push(new URL(req.url()).pathname);
  });
  await mockWeather(page);
  await page.goto('/');
  await page.locator('#history').focus();
  await page.keyboard.press('Tab');
  await expect(row(page, 0)).toBeFocused();
  await page.keyboard.press('End');
  await expect(row(page, 6)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(row(page, 5)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(row(page, 0)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const tomorrow = row(page, 1);
  const comparison = detail(page, 1);
  await expect(tomorrow).toBeFocused();
  await expect(selected(page)).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(tomorrow).toHaveAttribute('aria-expanded', 'true');
  await expect(comparison).toBeVisible();
  await expect(tomorrow).toHaveAttribute('aria-controls', await comparison.getAttribute('id'));
  await expect(comparison).toContainText('比今天');
  await expect(comparison).toContainText('最高温低 4°C');
  await expect(comparison).toContainText('最低温低 1°C');
  await page.getByRole('button', { name: '华氏度' }).click();
  await expect(comparison).toBeVisible();
  await expect(comparison).toContainText('最高温低 7.2°F');
  await expect(comparison).toContainText('最低温低 1.8°F');
  await page.locator('#rainChart').click();
  await expect(tomorrow).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#hourly li button').first().click();
  await expect(comparison).toBeVisible();
  await page.locator('#history').click();
  await expect(selected(page)).toHaveCount(0);
  await row(page, 3).press('Enter');
  await expect(detail(page, 3)).toBeVisible();
  await page.locator('#future').click();
  await expect(comparison).toBeVisible();
  await expect(tomorrow.locator('time')).toHaveAttribute('datetime', '2026-06-19');
  await page.locator('#history').click();
  await expect(detail(page, 3)).toBeVisible();
  await expect(row(page, 3).locator('time')).toHaveAttribute('datetime', '2026-06-14');
  await row(page, 3).press('Enter');
  await expect(detail(page, 3)).toBeHidden();
  expect(requests).toEqual(['/v1/forecast']);
});

test('failed city change preserves the comparison, successful change clears both ranges', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await row(page, 1).click();
  await page.locator('#history').click();
  await row(page, 2).click();
  await page.route(FORECAST, route => route.fulfill({ status: 429 }), { times: 1 });
  await page.locator('#quick').getByRole('button', {name: '上海'}).click();
  await expect(page.locator('#message')).toContainText('北京');
  await expect(detail(page, 2)).toBeVisible();
  await page.locator('#retry').click();
  await expect(page.locator('#city')).toHaveText('上海');
  await expect(selected(page)).toHaveCount(0);
  await page.locator('#future').click();
  await expect(selected(page)).toHaveCount(0);
  await page.locator('#history').click();
  await expect(selected(page)).toHaveCount(0);
});

test('incomplete temperatures remain missing and stale dates lose relative labels at local midnight', async ({ page }) => {
  const data = forecast({ hour: 23 });
  data.daily.temperature_2m_min[8] = null;
  await page.clock.install({ time: clockAt(23) });
  await page.route(FORECAST, route => route.fulfill({ json: data }));
  await page.goto('/');
  await row(page, 1).click();
  await expect(detail(page, 1)).toContainText('—');
  await expect(detail(page, 1)).not.toContainText(/NaN|undefined|null|最低温低 19/);
  await page.clock.fastForward(31 * 60000);
  await expect(page.locator('#stale')).toContainText('过期');
  await expect(detail(page, 1)).toBeVisible();
  await expect(day(page, 1)).not.toContainText(/昨天|今天|明天/);
});

test.describe('daily comparison on touch screens', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('one tap changes the comparison without motion, overflow or contrast failures', async ({ page }) => {
    await mockWeather(page);
    await page.goto('/');
    await row(page, 0).tap();
    await expect(detail(page, 0)).toContainText('比昨天');
    await row(page, 1).tap();
    await expect(detail(page, 0)).toBeHidden();
    await expect(detail(page, 1)).toBeVisible();
    await expect(selected(page)).toHaveCount(1);
    expect(await page.locator('#daily').evaluate(el => el.getAnimations({subtree: true}).length)).toBe(0);
    const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    await page.getByRole('button', {name: '华氏度'}).tap();
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(detail(page, 1)).toBeVisible();
      expect(await detail(page, 1).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await row(page, 1).tap();
    await expect(selected(page)).toHaveCount(0);
  });
});
