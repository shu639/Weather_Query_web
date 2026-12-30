import { test, expect } from '@playwright/test';
import { FORECAST, clockAt, forecast } from './fixtures.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

test('tap the summary to inspect the sixth hour without another forecast request', async ({ page }) => {
  const data = forecast();
  data.hourly.precipitation_probability[6] = 88;
  let calls = 0;
  await page.clock.setFixedTime(clockAt());
  await page.route(FORECAST, route => {
    calls++;
    return route.fulfill({ json: data });
  });
  await page.goto('/');
  const summary = page.locator('#peak');
  const target = page.locator('#hourly button').nth(5);
  await expect(summary).toContainText('18:00–19:00');
  await expect(summary).toContainText('88%');
  // Five fractional-width cells leave less than one pixel of the next one.
  await expect(target).not.toBeInViewport({ratio: 0.01});
  await summary.tap();
  await expect(target).toBeInViewport({ratio: 0.98});
  await expect(target).toBeFocused();
  await expect(page.locator('#date')).toContainText('19:00');
  await expect(page.locator('#previewRain')).toContainText('88%');
  await summary.press('Enter');
  await expect(target).toBeFocused();
  await expect(target).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#preview')).toBeHidden();
  expect(calls).toBe(1);
});

test('partial, missing, zero and stale probability windows are reported honestly', async ({page}) => {
  await page.clock.install({time: clockAt()});
  const data = forecast();
  const values = data.hourly.precipitation_probability;
  values[2] = null;
  await page.route(FORECAST, route => route.fulfill({json: data}));
  await page.goto('/');
  const summary = page.locator('#peak');
  await expect(summary).toContainText('已知 5/6');
  values.fill(null);
  await page.locator('#update').tap();
  await expect(summary).toBeHidden();
  values.fill(0);
  await page.locator('#update').tap();
  await expect(summary).toContainText('降水概率 0%');
  await page.clock.fastForward(61 * 60000);
  await expect(page.locator('#stale')).toContainText('过期');
  await expect(summary).toBeHidden();
});
