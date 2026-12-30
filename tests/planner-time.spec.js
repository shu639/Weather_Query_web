import { test, expect } from '@playwright/test';
import { FORECAST, SEARCH, forecast } from './fixtures.js';

const newYork = { name: '纽约', country: '美国', latitude: 40.71, longitude: -74.01 };
const kathmandu = { name: '加德满都', country: '尼泊尔', latitude: 27.72, longitude: 85.32 };

// Start at 13:30 the day before the date being inspected. Keep the service's
// daily boundaries at its fixed offset, and the hourly timestamps in UTC.
function localForecast(timezone, yesterday, offset) {
  const data = forecast();
  const delta = Date.parse(yesterday + 'T13:30:00' + offset) / 1000 - data.current.time;
  data.timezone = timezone;
  data.utc_offset_seconds = (Date.parse(yesterday + 'T13:30:00Z') / 1000) - (data.current.time + delta);
  data.current.time += delta;
  for (const series of [data.daily.time, data.daily.sunrise, data.daily.sunset, data.hourly.time]) {
    series.forEach((time, i) => { series[i] = time + delta; });
  }
  return data;
}

function sample(data, epoch, temp, feels, wind, humidity, rain) {
  const h = data.hourly;
  const index = h.time.indexOf(epoch);
  expect(index).toBeGreaterThanOrEqual(0);
  h.temperature_2m[index] = temp;
  h.apparent_temperature[index] = feels;
  h.wind_speed_10m[index] = wind;
  h.relative_humidity_2m[index] = humidity;
  h.precipitation_probability[index] = rain;
}

async function openTomorrow(page, city, data) {
  await page.clock.setFixedTime(new Date(data.current.time * 1000));
  await page.route(SEARCH, route => route.fulfill({ json: { results: [city] } }));
  await page.route(FORECAST, route => {
    const lat = new URL(route.request().url()).searchParams.get('latitude');
    // The landing page's default city must not receive the test city's data.
    return route.fulfill(Number(lat) === city.latitude ? { json: data } : { status: 503 });
  });
  await page.goto('/');
  await page.locator('#cityInput').fill(city.name);
  await page.locator('#cityInput').press('Enter');
  await expect(page.locator('#city')).toHaveText(city.name);
  const row = page.locator('#daily > ol > li').nth(1);
  await row.locator(':scope > button').press('Enter');
  const slider = row.locator('#planRange');
  await slider.press('Home');
  return slider;
}

async function readings(page, expected) {
  const fields = ['Time', 'Temp', 'Feels', 'Wind', 'Humidity', 'Rain'];
  for (const [index, field] of fields.entries()) {
    await expect(page.locator('#plan' + field)).toHaveText(expected[index]);
  }
}

test('New York fall-back keeps both 01:00 readings and the preceding real hour distinct', async ({ page }) => {
  const data = localForecast('America/New_York', '2026-10-31', '-04:00');
  sample(data, 1793509200, 22, 23, 18, 75, 11); // 05:00 UTC, EDT
  sample(data, 1793512800, 19, 18, 24, 89, 72); // 06:00 UTC, EST
  const slider = await openTomorrow(page, newYork, data);
  await expect(slider).toHaveAttribute('max', '24');
  await slider.press('ArrowRight');
  await readings(page, ['01:00①', '22°', '23°', '18 km/h', '75%', '11%']);
  await expect(page.locator('#planInterval')).toContainText(/00:00.*GMT-4.*01:00.*GMT-4/);
  await slider.press('ArrowRight');
  await readings(page, ['01:00②', '19°', '18°', '24 km/h', '89%', '72%']);
  await expect(page.locator('#planInterval')).toContainText(/01:00.*GMT-4.*01:00.*GMT-5/);
});

test('Kathmandu midnight uses the preceding local date even at a fractional UTC offset', async ({ page }) => {
  const data = localForecast('Asia/Kathmandu', '2026-10-31', '+05:45');
  sample(data, 1793470500, 20, 19, 7, 93, 64); // 18:15 UTC on October 31
  await openTomorrow(page, kathmandu, data);
  await readings(page, ['00:00', '20°', '19°', '7 km/h', '93%', '64%']);
  await expect(page.locator('#planInterval')).toContainText(/前日\s*23:00.*00:00/);
});

test('New York spring-forward skips 02:00 without inventing a two-hour interval', async ({ page }) => {
  const data = localForecast('America/New_York', '2026-03-07', '-05:00');
  sample(data, Date.parse('2026-03-08T07:00:00Z') / 1000, 21, 20, 16, 82, 39);
  const slider = await openTomorrow(page, newYork, data);
  await expect(slider).toHaveAttribute('max', '22');
  await slider.press('ArrowRight');
  await expect(page.locator('#planTime')).toHaveText('01:00');
  await slider.press('ArrowRight');
  await readings(page, ['03:00', '21°', '20°', '16 km/h', '82%', '39%']);
  await expect(page.locator('#planInterval')).toContainText(/01:00.*GMT-5.*03:00.*GMT-4/);
});
