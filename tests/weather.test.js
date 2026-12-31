import assert from 'node:assert/strict';
import test from 'node:test';
import { searchPlaces, fetchWeather, condition } from '../day1_weather/weather.js';

const place = { name: '北京', lat: 39.9, lon: 116.4 };
const seconds = iso => Date.parse(iso) / 1000;
const offset = 8 * 3600;
const midnight = seconds('2026-01-01T00:00:00+08:00');

// Synthetic Open-Meteo response. This date is still Dec 31 in UTC.
function fixture() {
  const days = Array.from({ length: 14 }, (_, i) => midnight + (i - 7) * 86400);
  return {
    timezone: 'Asia/Shanghai', utc_offset_seconds: offset,
    current_units: {
      time: 'unixtime', temperature_2m: '°C', apparent_temperature: '°C',
      wind_speed_10m: 'km/h', relative_humidity_2m: '%', wind_direction_10m: '°',
    },
    current: {
      time: midnight + 900, temperature_2m: 0, apparent_temperature: -1.4,
      is_day: 0, weather_code: 0, wind_speed_10m: 0, relative_humidity_2m: 72, wind_direction_10m: 270,
    },
    hourly_units: {
      time: 'unixtime', temperature_2m: '°C', precipitation_probability: '%',
      apparent_temperature: '°C', relative_humidity_2m: '%', wind_speed_10m: 'km/h', wind_direction_10m: '°',
    },
    hourly: {
      time: [-1, 0, 1, 2, 24, 25].map(h => midnight + h * 3600),
      apparent_temperature: [-1, 1, -2.5, 0, null, 4],
      relative_humidity_2m: [78, 64, 0, 100, 101, 66], wind_speed_10m: [4, 7, 15, 0, -1, 9],
      wind_direction_10m: [315, 355, 0, 270, 120, 180],
      temperature_2m: [-1, 0, 0.3, -0.5, 2, 3], precipitation_probability: [0, 5, 0, 100, null, 5],
      is_day: [0, 0, 0, 0, 0, 0], weather_code: [0, 1, 2, 3, 61, 80],
    },
    daily_units: {
      time: 'unixtime', temperature_2m_min: '°C', temperature_2m_max: '°C',
      temperature_2m_mean: '°C', precipitation_probability_max: '%',
      sunrise: 'unixtime', sunset: 'unixtime',
    },
    daily: {
      time: days, temperature_2m_min: days.map((_, i) => i - 10), temperature_2m_max: days.map((_, i) => i),
      temperature_2m_mean: days.map((_, i) => i - 5), weather_code: days.map(() => 2),
      precipitation_probability_max: days.map(() => 50),
      sunrise: days.map(t => t + 7 * 3600), sunset: days.map(t => t + 17 * 3600),
    },
  };
}

function respond(t, data) {
  return t.mock.method(globalThis, 'fetch', async () => Response.json(data));
}

test('search preserves qualifiers, distinguishes namesakes and drops unusable coordinates', async t => {
  const candidate = { name: '朝阳', admin1: '辽宁省', country: '中国', latitude: 41.6, longitude: 120.5 };
  const request = respond(t, { results: [
    null, { ...candidate, latitude: 91 }, { ...candidate, longitude: null }, candidate, candidate,
    { name: '朝阳', admin1: '北京市', country_code: 'CN', latitude: 39.9, longitude: 116.4 },
  ] });
  await assert.rejects(searchPlaces('京'), /至少两个字/);
  assert.equal(request.mock.callCount(), 0);
  const results = await searchPlaces(' 朝阳，中国 ');
  const url = new URL(request.mock.calls[0].arguments[0]);
  assert.equal(url.origin + url.pathname, 'https://geocoding-api.open-meteo.com/v1/search');
  assert.equal(url.searchParams.get('name'), '朝阳,中国');
  assert.equal(url.searchParams.get('language'), 'zh');
  assert.ok(Number(url.searchParams.get('count')) > 1);
  assert.deepEqual(results, [
    { name: '朝阳', admin1: '辽宁省', admin2: '', country: '中国', lat: 41.6, lon: 120.5 },
    { name: '朝阳', admin1: '北京市', admin2: '', country: 'CN', lat: 39.9, lon: 116.4 },
  ]);
});

test('no matches are distinct from malformed, rate limited or cancelled requests', async t => {
  const mock = respond(t, { generationtime_ms: 0.1 }).mock;
  assert.deepEqual(await searchPlaces('no matches'), []);
  mock.mockImplementation(async () => new Response('invalid JSON'));
  await assert.rejects(searchPlaces('北京'), /数据无效/);
  mock.mockImplementation(async () => new Response('', { status: 429 }));
  await assert.rejects(fetchWeather(place), /上限/);
  mock.mockImplementation(async () => new Response('', { status: 500 }));
  await assert.rejects(fetchWeather(place), /不可用/);
  mock.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(fetchWeather(place), /网络/);
  const signal = AbortSignal.abort();
  mock.mockImplementation(async (_, options) => options.signal.throwIfAborted());
  await assert.rejects(fetchWeather(place, signal), { name: 'AbortError' });
});

test('one forecast request, local day boundaries and unrounded temperature values', async t => {
  const request = respond(t, fixture());
  await assert.rejects(fetchWeather({ lat: null, lon: 180 }), /坐标/);
  const { validAt, current, hourly, future, history } = await fetchWeather(place);
  assert.equal(validAt, Date.parse('2025-12-31T16:15:00Z'));
  assert.equal(request.mock.callCount(), 1);
  const url = new URL(request.mock.calls[0].arguments[0]);
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
  for (const [key, value] of Object.entries({
    latitude: '39.9', longitude: '116.4', timezone: 'auto', timeformat: 'unixtime',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', past_days: '7', forecast_days: '7', forecast_hours: '170',
  })) assert.equal(url.searchParams.get(key), value);
  assert.equal(url.searchParams.has('past_hours'), false);
  for (const key of ['hourly', 'current', 'daily']) {
    const { time, ...fields } = fixture()[key];
    assert.deepEqual(url.searchParams.get(key).split(',').sort(), Object.keys(fields).sort());
  }
  assert.deepEqual(current, {
    time: '2026-01-01T00:15', temp: 0, feels: -1.4, isDay: false, code: 0, humidity: 72, wind: 0, direction: null,
  });
  assert.deepEqual(hourly.map(h => h.time), ['2026-01-01T01:00', '2026-01-01T02:00', '2026-01-02T00:00']);
  assert.deepEqual(hourly.map(h => h.probability), [0, 100, null]);
  assert.equal(history.length, 7);
  assert.deepEqual(history[0], { date: '2025-12-25', min: -10, max: 0, mean: -5 });
  assert.equal(history[6].date, '2025-12-31');
  assert.equal(future.length, 7);
  assert.deepEqual(future[0], {
    date: '2026-01-01', min: -3, max: 7, probability: 50, code: 2,
    sunrise: '2026-01-01T07:00', sunset: '2026-01-01T17:00', polar: null,
  });
  assert.equal(future[6].date, '2026-01-07');
});

test('wind bearings preserve north at 0° and 360° and require a positive unrounded speed', async t => {
  const data = fixture();
  respond(t, data);
  const read = async () => {
    const {current, hourly} = await fetchWeather(place);
    return [current, ...hourly].map(h => [h.wind, h.direction]);
  };
  assert.deepEqual(await read(), [[0, null], [15, 0], [0, null], [null, null]]);
  data.current.wind_speed_10m = 0.1;
  data.current.wind_direction_10m = 360;
  data.hourly.wind_speed_10m.splice(2, 3, 0.2, 5, null);
  data.hourly.wind_direction_10m.splice(2, 3, 360, 22.5, 75);
  assert.deepEqual(await read(), [[0.1, 360], [0.2, 360], [5, 22.5], [null, null]]);
  data.current_units.wind_speed_10m = 'mph';
  data.hourly_units.wind_speed_10m = 'mph';
  assert.deepEqual(await read(), Array(4).fill([null, null]));
});

test('missing or invalid directions never shift readings or invalidate speed', async t => {
  const data = fixture();
  // Keep non-finite values intact for this validation test. JSON would turn them into null.
  t.mock.method(globalThis, 'fetch', async () => ({ok: true, json: async () => data}));
  data.current.wind_speed_10m = 8;
  data.hourly.wind_speed_10m.fill(12);
  const check = async () => {
    const {current, hourly} = await fetchWeather(place);
    assert.deepEqual([current, ...hourly].map(h => [h.wind, h.direction]),
      [[8, null], [12, null], [12, null], [12, null]]);
  };
  data.current_units.wind_direction_10m = 'rad';
  delete data.hourly_units.wind_direction_10m;
  await check();
  data.current_units.wind_direction_10m = data.hourly_units.wind_direction_10m = '°';
  data.current.wind_direction_10m = -1;
  data.hourly.wind_direction_10m.splice(2, 3, NaN, 360.1, '45');
  await check();
  delete data.current.wind_direction_10m;
  data.hourly.wind_direction_10m = [5, 10, 20, 30, 40];
  await check();
});

test('hourly apparent temperature, wind and humidity reject incompatible units and invalid samples', async t => {
  const data = fixture();
  respond(t, data);
  const details = async () => (await fetchWeather(place)).hourly.map(h => [h.feels, h.humidity, h.wind]);
  assert.deepEqual(await details(), [[-2.5, 0, 15], [0, 100, 0], [null, null, null]]);
  data.hourly_units.apparent_temperature = '°F';
  data.hourly.relative_humidity_2m.splice(1, 1);
  data.hourly_units.wind_speed_10m = 'mph';
  assert.deepEqual(await details(), Array(3).fill([null, null, null]));
});

test('repeated and missing timestamps never shift an adjacent measurement', async t => {
  const data = fixture();
  data.daily.time[7] = data.daily.time[6];
  data.daily.temperature_2m_max.splice(2, 1);
  data.hourly.time[3] = data.hourly.time[2];
  data.hourly.precipitation_probability[2] = 120;
  data.current.temperature_2m = null;
  data.current.is_day = null;
  data.current_units.wind_speed_10m = 'mph';
  data.daily.sunrise[8] = null;
  respond(t, data);
  const { current, hourly, history, future } = await fetchWeather(place);
  assert.equal(current.temp, null);
  assert.equal(current.wind, null);
  assert.equal(current.isDay, null);
  assert.equal(history[6].mean, 1);
  assert.equal(future[0].min, null);
  assert.equal(future[1].min, -2);
  assert.equal(future[1].sunrise, null);
  assert.equal(future[1].max, null);
  assert.equal(hourly.length, 2);
  assert.equal(hourly[0].temp, 0.3);
  assert.equal(hourly[0].probability, null);
});

test('rejects missing time, unknown zone and incompatible Celsius metadata', async t => {
  const data = fixture();
  respond(t, data);
  data.current_units.temperature_2m = '°F';
  await assert.rejects(fetchWeather(place), /单位/);
  data.current_units.temperature_2m = '°C';
  data.timezone = 'invalid';
  await assert.rejects(fetchWeather(place), /时区/);
  data.current.time = null;
  await assert.rejects(fetchWeather(place), /时间/);
});

test('hourly instants follow daylight saving while daily labels keep the API offset', async t => {
  const data = fixture();
  data.timezone = 'America/New_York';
  data.utc_offset_seconds = -5 * 3600;
  const start = seconds('2026-03-08T00:00:00-05:00');
  data.current.time = start;
  data.hourly.time = Array.from({ length: 26 }, (_, i) => start + i * 3600);
  data.daily.time = data.daily.time.map(t => start + t - midnight);
  respond(t, data);
  const { hourly, future } = await fetchWeather(place);
  assert.equal(hourly.length, 24);
  assert.equal(hourly[0].time, '2026-03-08T01:00');
  assert.equal(hourly[1].time, '2026-03-08T03:00');
  assert.equal(hourly[23].time, '2026-03-09T01:00');
  assert.equal(future[1].date, '2026-03-09');
  assert.equal(future[1].min, -2);
});

test('local date groups preserve gaps, discard duplicate and past instants and stop after day seven', async t => {
  const data = fixture();
  data.current.time = midnight + 3600;
  data.hourly = {
    time: [25, 1, 0, 2, 4, 25, 26, 167, 168, 169].map(h => midnight + h * 3600),
    temperature_2m: [5, 7, 3, 0, null, 95, 8, 12, 15, 13],
    precipitation_probability: [65, 75, 2, 15, 0, 90, 51, 35, 66, 44],
  };
  respond(t, data);
  const { byDate, hourly, future } = await fetchWeather(place);
  assert.deepEqual([...byDate.keys()], future.map(d => d.date));
  assert.deepEqual([...byDate.values()].map(samples => samples.length), [2, 2, 0, 0, 0, 0, 1]);
  assert.deepEqual(byDate.get('2026-01-01').map(h => [h.time, h.temp]), [
    ['2026-01-01T02:00', 0], ['2026-01-01T04:00', null],
  ]);
  const tomorrow = byDate.get('2026-01-02');
  assert.deepEqual(tomorrow.map(h => [h.temp, h.probability]), [[5, 65], [8, 51]]);
  assert.equal(byDate.get('2026-01-07')[0].time, '2026-01-07T23:00');
  assert.equal(hourly.length, 3);
  assert.equal(hourly.at(-1), tomorrow[0]); // inclusive at current + 24 h
  delete data.hourly;
  const missing = await fetchWeather(place);
  assert.deepEqual([...missing.byDate.values()], [[], [], [], [], [], [], []]);
  assert.deepEqual(missing.hourly, []);
});

function week(timezone, start, utcOffset, firstHour = 0) {
  const data = fixture();
  data.timezone = timezone;
  data.utc_offset_seconds = utcOffset;
  data.current.time = seconds(start);
  const shift = data.current.time - midnight;
  for (const key of ['time', 'sunrise', 'sunset']) data.daily[key] = data.daily[key].map(t => t + shift);
  data.hourly = {
    time: Array.from({ length: 170 }, (_, i) => data.current.time + (i + firstHour) * 3600),
    temperature_2m: Array.from({ length: 170 }, (_, i) => i % 24),
  };
  return data;
}

test('spring-forward and fall-back dates have 23 and 25 hours without shifting the home strip', async t => {
  const zone = 'America/New_York';
  const spring = week(zone, '2026-03-07T00:00:00-05:00', -5 * 3600);
  const request = respond(t, spring);
  const first = await fetchWeather(place);
  const short = first.byDate.get('2026-03-08');
  assert.equal(short.length, 23);
  assert.equal(short[2].time, '2026-03-08T03:00');
  assert.equal(short.at(-1).time, '2026-03-08T23:00');
  assert.equal(first.hourly.length, 24);
  assert.equal(first.hourly.at(-1), short[0]);

  const autumn = week(zone, '2026-10-31T00:00:00-04:00', -4 * 3600);
  request.mock.mockImplementation(async () => Response.json(autumn));
  const second = await fetchWeather(place);
  const long = second.byDate.get('2026-11-01');
  assert.equal(long.length, 25);
  assert.equal(long[1].time, '2026-11-01T01:00');
  assert.equal(long[1].time, long[2].time);
  assert.equal(long[2].validAt - long[1].validAt, 3600000);
  assert.notEqual(long[1].temp, long[2].temp);
  assert.equal(long.at(-1).time, '2026-11-01T23:00');
  assert.equal(second.hourly.length, 24);
  assert.equal(second.hourly.at(-1), long[0]);
});

test('a fractional offset and an autumn clock change can require all 170 samples', async t => {
  const data = week('Pacific/Chatham', '2026-04-05T00:00:00+13:45', 49500, -1);
  respond(t, data);
  const { byDate, hourly } = await fetchWeather(place);
  assert.equal(hourly.length, 24);
  assert.equal(byDate.size, 7);
  const last = byDate.get('2026-04-11').at(-1);
  assert.equal(last.time, '2026-04-11T23:00');
  assert.equal(last.validAt, data.hourly.time[169] * 1000);
});

test('fractional UTC offset preserves local midnight, day boundaries and solar instants', async t => {
  const data = fixture();
  data.timezone = 'Asia/Kathmandu';
  data.utc_offset_seconds = 20700;
  const shift = offset - data.utc_offset_seconds;
  data.current.time = midnight + shift;
  for (const key of ['time', 'sunrise', 'sunset']) data.daily[key] = data.daily[key].map(t => t + shift);
  data.hourly.time = data.hourly.time.map(t => t + shift);
  respond(t, data);
  const { current, future, history, hourly, utcOffsetSeconds } = await fetchWeather(place);
  assert.equal(utcOffsetSeconds, 20700);
  assert.equal(current.time, '2026-01-01T00:00');
  assert.equal(history[6].date, '2025-12-31');
  assert.equal(future[0].date, '2026-01-01');
  assert.equal(future[0].sunrise, '2026-01-01T07:00');
  assert.equal(future[0].sunset, '2026-01-01T17:00');
  assert.equal(hourly[0].time, '2026-01-01T01:00');
});

test('polar day and night placeholders do not appear as real midnight sunrises', async t => {
  const data = fixture();
  data.daily.sunrise[7] = data.daily.sunset[7] = midnight;
  data.daily.sunrise[8] = midnight + 86400;
  data.daily.sunset[8] = midnight + 86400 * 2;
  respond(t, data);
  const { future, solar } = await fetchWeather(place);
  assert.deepEqual(future.slice(0, 2).map(d => d.polar), ['night', 'day']);
  assert.equal(solar[0].date, '2025-12-31');
  assert.equal(solar[0].riseAt, (midnight - 86400 + 7 * 3600) * 1000);
  for (const item of future.slice(0, 2)) {
    assert.equal(item.sunrise, null);
    assert.equal(item.sunset, null);
  }
});

test('weather symbols cover the documented WMO set and never default to sun', () => {
  const groups = {
    sun: [0, 1], partly: [2], cloud: [3], fog: [45, 48], drizzle: [51, 53, 55],
    sleet: [56, 57, 66, 67], rain: [61, 63, 65, 80, 81, 82],
    snow: [71, 73, 75, 77, 85, 86], storm: [95, 96, 97, 99],
  };
  for (const [icon, codes] of Object.entries(groups)) {
    for (const code of codes) assert.equal(condition(code, true).icon, icon);
  }
  for (const code of [null, '0', 44]) assert.equal(condition(code, true).icon, 'unknown');
  assert.equal(condition(0).icon, 'unknown');
  assert.equal(condition(0, false).icon, 'moon');
  assert.equal(condition(2, false).icon, 'partly-night');
  assert.match(condition(66).label, /冻雨/);
});
