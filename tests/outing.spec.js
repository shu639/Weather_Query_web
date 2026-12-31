import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { clockAt, forecast, locations } from './fixtures.js';

const day = (page, index) => page.locator('#daily > ol > li > button').nth(index);
const windows = page => page.locator('#outingList button');

// Start at the public entry with the browser and the forecast in different time zones.
async function visit(page, data = forecast(), hour = 13) {
  const requests = [];
  await page.clock.install({ time: clockAt(hour) });
  await page.route(/^https:/, route => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    if (url.hostname === 'api.open-meteo.com') return route.fulfill({ json: data });
    if (url.hostname === 'geocoding-api.open-meteo.com') return route.fulfill({ json: { results: locations } });
    return route.abort();
  });
  await page.goto('/');
  await expect(page.locator('#hourly button')).toHaveCount(24);
  return requests;
}

test('keyboard filtering and choosing tomorrow evening keep the home hour and city unchanged', async ({page}) => {
  const requests = await visit(page);
  await page.locator('#cityInput').fill('朝阳');
  await page.locator('#cityInput').press('Enter');
  await expect(page.locator('#matches button').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#region')).toContainText('辽宁省');
  const preview = page.locator('#hourly button').first();
  await preview.press('Enter');
  await day(page, 1).press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('#planRange')).toBeFocused();
  const limit = page.locator('#outingLimit');
  await expect(limit).toHaveValue('30');
  await expect(windows(page)).toHaveCount(2);
  await expect(windows(page).first()).toHaveAccessibleName(/09:00–16:00.*28%/);
  await limit.press('Home');
  await expect(limit).toHaveValue('10');
  await expect(windows(page)).toHaveText([/11:00–15:00/, /20:00–22:00/]);
  await limit.press('End');
  await expect(limit).toHaveValue('50');
  await expect(windows(page)).toHaveText([/08:00–17:00/, /19:00–22:00/]);
  await limit.press('ArrowUp');
  await expect(limit).toHaveValue('30');
  const evening = windows(page).last();
  await expect(evening).toHaveAccessibleName(/19:00–22:00.*22%/);
  await evening.press('Enter');
  await expect(evening).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#planRange')).toHaveValue('20');
  await expect(page.locator('#planTime')).toHaveText('20:00');
  await expect(page.locator('#planInterval')).toHaveText('19:00–20:00');
  await expect(page.locator('#planRain')).toHaveText('22%');
  await expect(page.locator('#outingBands > .selected')).toHaveCount(1);
  await page.locator('#planRange').press('End');
  await expect(evening).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#outingBands > .selected')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(day(page, 1)).toBeFocused();
  await expect(preview).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#region')).toContainText('辽宁省');
  expect(requests).toEqual(['/v1/forecast', '/v1/search', '/v1/forecast']);
});

test('only complete future hours remain as time passes and stale reports lose the filter', async ({page}) => {
  const requests = await visit(page);
  await day(page, 0).click();
  // At 13:30, the probability ending at 14:00 covers an hour already in progress.
  await expect(windows(page)).toHaveText([/14:00–17:00/, /19:00–22:00/]);
  await expect(windows(page).first()).toHaveAccessibleName(/30%/);
  await windows(page).first().press('Enter');
  await page.clock.fastForward(31 * 60000);
  await expect(windows(page)).toHaveText([/15:00–17:00/, /19:00–22:00/]);
  await expect(page.locator('#outingLimit')).toBeFocused();
  await page.clock.fastForward(30 * 60000);
  await expect(page.locator('#planStale')).toContainText('过期');
  await expect(page.locator('#outing')).toBeHidden();
  await expect(page.locator('#planRange')).toBeFocused();
  expect(requests).toEqual(['/v1/forecast']);
});

test('zero is valid, missing probabilities and missing timestamps both split runs', async ({page}) => {
  const data = forecast();
  const h = data.hourly;
  const start = h.time.indexOf(Date.parse('2026-06-19T10:00:00+08:00') / 1000);
  h.precipitation_probability.fill(90);
  h.precipitation_probability.splice(start, 8, 0, 0, null, 0, 0, 0, 0, 0);
  for (const series of Object.values(h)) series.splice(start + 5, 1);
  const requests = await visit(page, data);
  await day(page, 1).click();
  await expect(windows(page)).toHaveText([/09:00–11:00/, /12:00–14:00/, /15:00–17:00/]);
  await expect(page.locator('#outingNote')).toContainText('缺');
  await windows(page).last().click();
  await expect(page.locator('#planTime')).toHaveText('16:00');
  await expect(page.locator('#planRain')).toHaveText('0%');
  await day(page, 2).click();
  await expect(windows(page)).toHaveCount(0);
  await expect(page.locator('#outingNote')).toContainText('没有');
  expect(requests).toEqual(['/v1/forecast']);
});

test('night, no future pair today and a changed limit on a new date keep useful feedback', async ({page}) => {
  const data = forecast({hour:21});
  const requests = await visit(page, data, 21);
  await expect(page.locator('#stale')).toBeEmpty();
  await day(page, 0).click();
  await expect(page.locator('#outingNote')).toContainText('不足');
  await expect(windows(page)).toHaveCount(0);
  await page.locator('#outingLimit').selectOption('10');
  await day(page, 1).click();
  await expect(page.locator('#outingLimit')).toHaveValue('10');
  await expect(windows(page).last()).toContainText('20:00–22:00');
  await expect(page.locator('html')).toHaveAttribute('data-night', 'true');
  const audit = await new AxeBuilder({page}).include('#planner').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(audit.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  expect(requests).toEqual(['/v1/forecast']);
});

test.describe('mobile outing filter', () => {
  test.use({ viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  test('tapping a last-day window works at 390 and 320 without motion or overflow', async ({page}) => {
    const requests = await visit(page);
    await day(page, 6).tap();
    const panel = page.locator('#outing');
    await expect(windows(page)).toHaveText([/08:00–17:00/, /18:00–22:00/]);
    for (const [width, index, time] of [[390, 1, '19:00'], [320, 0, '09:00']]) {
      await page.setViewportSize({width, height: 844});
      await windows(page).nth(index).tap();
      await expect(page.locator('#planTime')).toHaveText(time);
      await expect(windows(page).nth(index)).toHaveAttribute('aria-pressed', 'true');
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetWidth <= innerWidth)).toBe(true);
      expect(await panel.evaluate(el => el.getAnimations({subtree: true}).length)).toBe(0);
    }
    const audit = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(audit.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    await page.locator('#closePlan').tap();
    await expect(day(page, 6)).toBeFocused();
    expect(requests).toEqual(['/v1/forecast']);
  });
});
