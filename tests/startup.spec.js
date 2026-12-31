import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FORECAST, SEARCH, locations, mockWeather } from './fixtures.js';

const key = 'weather.saved.v1';
const places = locations.map(({ name, admin1, country, latitude, longitude }) => ({
  name, admin1, admin2: '', country, lat: latitude, lon: longitude,
}));
const beijing = [39.9042, 116.4074];
const coords = p => [p.lat, p.lon];
const entry = (page, place) => page.locator('#savedList li').filter({ hasText: place.admin1 });
const toggle = (page, place) => entry(page, place).locator('.startup');
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const seed = (page, rows) => page.evaluate(([k, value]) => localStorage.setItem(k, JSON.stringify(value)), [key, rows]);

async function open(page) {
  const calls = [];
  await mockWeather(page);
  page.on('request', request => {
    const url = new URL(request.url());
    if (!url.hostname.endsWith('.open-meteo.com')) return;
    calls.push(url.pathname === '/v1/forecast'
      ? ['latitude', 'longitude'].map(k => Number(url.searchParams.get(k)))
      : url.pathname);
  });
  await page.goto('/');
  await expect(page.locator('#city')).toHaveText('北京');
  return calls;
}

test('keyboard selection distinguishes namesakes and loads only the chosen coordinates on startup', async ({ page }) => {
  const calls = await open(page);
  for (const [i, place] of places.entries()) {
    const held = Promise.withResolvers();
    await page.route(SEARCH, route => held.resolve(route), { times: 1 });
    await page.locator('#cityInput').fill(place.name);
    await page.locator('#cityInput').press('Enter');
    const request = await held.promise;
    const choices = page.locator('#matches button');
    await expect(choices).toHaveCount(0);
    await request.fulfill({json:{results:locations}});
    await expect(choices.first()).toBeFocused();
    if (i) await page.keyboard.press('ArrowDown');
    await expect(choices.filter({ hasText: place.admin1 })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#region')).toContainText(place.admin1);
    await page.locator('#saveCity').press('Space');
  }
  expect(calls).toEqual([beijing, '/v1/search', coords(places[0]), '/v1/search', coords(places[1])]);
  calls.length = 0;
  await page.locator('#openSaved').press('Enter');
  const preferred = toggle(page, places[0]);
  await expect(preferred).toHaveAttribute('aria-pressed', 'false');
  await preferred.press('Space');
  await expect(preferred).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle(page, places[1])).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#region')).toContainText(places[1].admin1);
  expect(await stored(page)).toEqual(expect.arrayContaining([places[1], { ...places[0], startup: true }]));
  await page.keyboard.press('Escape');
  await expect(page.locator('#openSaved')).toBeFocused();
  expect(calls).toEqual([]);
  await page.reload();
  await expect(page.locator('#region')).toContainText(places[0].admin1);
  expect(calls).toEqual([coords(places[0])]);

  await page.locator('#saveCity').press('Space');
  expect(await stored(page)).toEqual([places[1]]);
  await page.reload();
  await expect(page.locator('#city')).toHaveText('北京');
  expect(calls).toEqual([coords(places[0]), beijing]);
});

test('a rate-limited startup retries that city and removing it restores Beijing on next load', async ({ page }) => {
  const calls = await open(page);
  const chosen = places[1];
  await seed(page, [places[0], { ...chosen, startup: true }]);
  await page.route(FORECAST, route => route.fulfill({ status: 429 }), { times: 1 });
  await page.reload();
  await expect(page.locator('#retry')).toBeVisible();
  await expect(page.locator('#message')).toContainText(chosen.admin1);
  await expect(page.locator('#report')).toBeHidden();
  expect(calls).toEqual([beijing, coords(chosen)]);
  await page.locator('#retry').click();
  await expect(page.locator('#region')).toContainText(chosen.admin1);
  await page.locator('#openSaved').click();
  await entry(page, chosen).locator('.remove').click();
  expect(await stored(page)).toEqual([places[0]]);
  await page.reload();
  await expect(page.locator('#city')).toHaveText('北京');
  expect(calls).toEqual([beijing, coords(chosen), coords(chosen), beijing]);
});

test('ambiguous or malformed preferences are ignored and denied storage disables startup choices', async ({ page }) => {
  const calls = await open(page);
  for (const rows of [
    places.map(place => ({ ...place, startup: true })),
    [{ ...places[0], startup: 'true' }, places[1]],
  ]) {
    await seed(page, rows);
    await page.reload();
    await expect(page.locator('#city')).toHaveText('北京');
    await page.locator('#openSaved').click();
    await expect(page.locator('#savedList .startup[aria-pressed="false"]')).toHaveCount(2);
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Access denied', 'SecurityError'); },
    });
  });
  await page.reload();
  await expect(page.locator('#city')).toHaveText('北京');
  await page.locator('#saveCity').click();
  await page.locator('#openSaved').click();
  await expect(page.locator('#savedList .startup')).toBeDisabled();
  expect(calls).toEqual([beijing, beijing, beijing, beijing]);
});

test('tabs sync a changed choice without fetching, and failed writes retain the persisted default', async ({ page, context }) => {
  const calls = await open(page);
  await seed(page, places);
  const other = await context.newPage();
  const otherCalls = await open(other);
  await page.locator('#openSaved').click();
  await other.locator('#openSaved').click();
  await toggle(page, places[0]).click();
  await expect(toggle(other, places[0])).toHaveAttribute('aria-pressed', 'true');
  await toggle(other, places[1]).click();
  await expect(toggle(page, places[0])).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle(page, places[1])).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(k => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException('Storage full', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, key);
  await toggle(page, places[0]).click();
  await expect(page.locator('#savedNotice')).toContainText('无法');
  await expect(toggle(page, places[0])).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle(page, places[1])).toHaveAttribute('aria-pressed', 'true');
  expect((await stored(other)).filter(place => place.startup)).toEqual([{ ...places[1], startup: true }]);
  for (const tab of [page, other]) await expect(tab.locator('#city')).toHaveText('北京');
  expect(calls).toEqual([beijing]);
  expect(otherCalls).toEqual([beijing]);
  await other.close();
});

test.describe('mobile default city', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  test('tap to set and cancel the default, keeping both namesakes usable at 320px', async ({ page }) => {
    const calls = await open(page);
    await seed(page, places);
    await page.locator('#openSaved').tap();
    const chosen = toggle(page, places[0]);
    const before = await chosen.boundingBox();
    await chosen.tap();
    expect(Math.abs((await chosen.boundingBox()).y - before.y)).toBeLessThan(2);
    await expect(chosen).toHaveAttribute('aria-pressed', 'true');
    const dialog = page.locator('#saved');
    expect(await dialog.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetWidth <= innerWidth)).toBe(true);
    }
    await chosen.tap();
    await expect(chosen).toHaveAttribute('aria-pressed', 'false');
    expect(await stored(page)).toEqual(expect.arrayContaining(places));
    await page.reload();
    await expect(page.locator('#city')).toHaveText('北京');
    expect(calls).toEqual([beijing, beijing]);
  });
});
