import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { locations, mockWeather } from './fixtures.js';

const key = 'weather.saved.v1';
const savedPlaces = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const entry = (page, region) => page.locator('#savedList li').filter({ hasText: region });

async function open(page) {
  await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#city')).toHaveText('北京');
}

test('two namesakes survive reload as distinct public places, without background lookups', async ({ page }) => {
  const calls = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.hostname !== '127.0.0.1') calls.push(url);
  });
  await open(page);
  const save = page.locator('#saveCity');
  const count = page.locator('#savedCount');
  for (const location of locations) {
    await page.locator('#cityInput').fill('朝阳');
    await page.locator('#cityInput').press('Enter');
    await page.locator('#matches button').filter({hasText: location.admin1}).click();
    await expect(page.locator('#region')).toContainText(location.admin1);
    await expect(save).toHaveAttribute('aria-pressed', 'false');
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(count).toHaveText('2');
  const stored = await savedPlaces(page);
  expect(stored).toHaveLength(2);
  for (const { name, country, admin1, latitude, longitude } of locations) {
    expect(stored).toContainEqual({ name, country, admin1, admin2: '', lat: latitude, lon: longitude });
  }
  expect(calls.map(url => url.pathname)).toEqual([
    '/v1/forecast', '/v1/search', '/v1/forecast', '/v1/search', '/v1/forecast',
  ]);

  await page.reload();
  await expect(page.locator('#city')).toHaveText('北京');
  await expect(count).toHaveText('2');
  await page.locator('#openSaved').click();
  await expect(page.locator('#savedList li')).toHaveCount(2);
  expect(calls).toHaveLength(6);
  for (const {admin1, latitude, longitude} of locations) {
    await entry(page, admin1).locator('.visit').click();
    await expect(page.locator('#saved')).toBeHidden();
    await expect(page.locator('#region')).toContainText(admin1);
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    expect(calls.at(-1).pathname).toBe('/v1/forecast');
    expect(calls.at(-1).searchParams.get('latitude')).toBe(String(latitude));
    expect(calls.at(-1).searchParams.get('longitude')).toBe(String(longitude));
    await page.locator('#openSaved').click();
  }
  await entry(page, locations[0].admin1).locator('.visit').click();
  await expect(page.locator('#region')).toContainText(locations[0].admin1);
  await expect(page.locator('#asOf')).toContainText('缓存');
  expect(calls).toHaveLength(8);
});

test('keyboard removal keeps focus inside the dialog and Escape restores its trigger', async ({ page }) => {
  await open(page);
  const trigger = page.locator('#openSaved');
  const save = page.locator('#saveCity');
  await save.press('Space');
  await page.locator('#quick').getByRole('button', {name:'上海'}).click();
  await expect(page.locator('#city')).toHaveText('上海');
  await save.press('Space');
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(/收藏/);
  await entry(page, '上海').locator('.remove').press('Enter');
  await expect(page.locator('#savedList li')).toHaveCount(1);
  await expect(dialog.locator('button:focus')).toHaveCount(1);
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await entry(page, '北京').locator('.remove').press('Enter');
  await expect(page.locator('#savedEmpty')).toBeVisible();
  await expect(dialog.locator('button:focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.reload();
  await trigger.click();
  await expect(page.locator('#savedEmpty')).toBeVisible();
  await expect(page.locator('#savedList li')).toHaveCount(0);
});

test('corrupt or invalid local records never break search or create bogus destinations', async ({ page }) => {
  await open(page);
  for (const invalid of [
    '{broken',
    JSON.stringify([null, {name:'错误', lat:91, lon:115}, {name:'错误', lat:21, lon:'115'}]),
  ]) {
    await page.evaluate(([k, value]) => localStorage.setItem(k, value), [key, invalid]);
    await page.reload();
    await expect(page.locator('#city')).toHaveText('北京');
    await page.locator('#openSaved').click();
    await expect(page.locator('#savedEmpty')).toBeVisible();
    await expect(page.locator('#savedList li')).toHaveCount(0);
    await page.locator('#closeSaved').click();
    await page.locator('#saveCity').click();
    await expect(page.locator('#savedCount')).toHaveText('1');
    expect(await savedPlaces(page)).toHaveLength(1);
  }
});

test('denied browser storage keeps the weather usable and limits saves to this page', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage disabled', 'SecurityError'); },
    });
  });
  await open(page);
  await page.locator('#saveCity').click();
  await expect(page.locator('#savedStatus')).toContainText('仅在本页');
  await expect(page.locator('#savedCount')).toHaveText('1');
  await page.locator('#quick').getByRole('button', {name:'杭州'}).click();
  await expect(page.locator('#city')).toHaveText('杭州');
  await page.locator('#openSaved').click();
  await entry(page, '北京').locator('.visit').click();
  await expect(page.locator('#city')).toHaveText('北京');
  await page.reload();
  await expect(page.locator('#city')).toHaveText('北京');
  await page.locator('#openSaved').click();
  await expect(page.locator('#savedEmpty')).toBeVisible();
});

test.describe('mobile saved places', () => {
  test.use({ viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  test('the open list supports touch, stays in the viewport and passes accessibility checks', async ({ page }) => {
    await open(page);
    await page.locator('#saveCity').tap();
    await page.locator('#openSaved').tap();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const {x, y, width, height} = await dialog.boundingBox();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(390);
    expect(y + height).toBeLessThanOrEqual(844);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(node => node.target)])).toEqual([]);
    await page.locator('#closeSaved').tap();
    await page.locator('#saveCity').tap();
    await expect(page.locator('#saveCity')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#openSaved').tap();
    await expect(page.locator('#savedEmpty')).toBeVisible();
  });
});

test('eight saved cities remain intact at the limit and changes in another tab stay in sync', async ({ page, context }) => {
  await open(page);
  const places = Array.from({length: 8}, (_, i) => ({
    name: '城市' + i, admin1: '', admin2: '', country: '中国', lat: 30 + i, lon: 120,
  }));
  await page.evaluate(([k, value]) => localStorage.setItem(k, JSON.stringify(value)), [key, places]);
  const other = await context.newPage();
  await open(other);
  const save = other.locator('#saveCity');
  await save.click();
  await expect(other.locator('#savedStatus')).toContainText('8');
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  expect(await savedPlaces(other)).toEqual(places);
  await other.locator('#openSaved').click();
  await entry(other, '城市3').locator('.remove').click();
  await expect(page.locator('#savedCount')).toHaveText('7');
  await page.locator('#saveCity').click();
  await expect(other.locator('#savedCount')).toHaveText('8');
  await expect(entry(other, '北京')).toBeVisible();
  await expect(entry(other, '城市3')).toHaveCount(0);
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await other.close();
});
