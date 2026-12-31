import { solarInterval } from './daylight.js';

// https://open-meteo.com/en/docs (WMO weather interpretation codes)
const conditions = new Map([
  [0, ['晴', 'sun']], [1, ['大部晴朗', 'sun']], [2, ['多云', 'partly']], [3, ['阴', 'cloud']],
  [45, ['雾', 'fog']], [48, ['雾凇', 'fog']],
  [51, ['轻微细雨', 'drizzle']], [53, ['细雨', 'drizzle']], [55, ['密集细雨', 'drizzle']],
  [56, ['轻微冻结细雨', 'sleet']], [57, ['强冻结细雨', 'sleet']],
  [61, ['小雨', 'rain']], [63, ['中雨', 'rain']], [65, ['大雨', 'rain']],
  [66, ['轻微冻雨', 'sleet']], [67, ['强冻雨', 'sleet']],
  [71, ['小雪', 'snow']], [73, ['中雪', 'snow']], [75, ['大雪', 'snow']], [77, ['米雪', 'snow']],
  [80, ['小阵雨', 'rain']], [81, ['中阵雨', 'rain']], [82, ['强阵雨', 'rain']],
  [85, ['小阵雪', 'snow']], [86, ['强阵雪', 'snow']],
  [95, ['雷暴', 'storm']], [96, ['雷暴伴小冰雹', 'storm']],
  [97, ['强雷暴', 'storm']], [99, ['雷暴伴大冰雹', 'storm']],
]);

export function condition(code, isDay = null) {
  const [label, icon] = conditions.get(code) ?? ['天气未知', 'unknown'];
  if (icon !== 'sun' && icon !== 'partly') return { label, icon };
  if (isDay === true) return { label, icon };
  if (isDay === false) return { label, icon: icon === 'sun' ? 'moon' : 'partly-night' };
  return { label, icon: 'unknown' };
}

async function request(endpoint, params, signal) {
  let response;
  let data;
  try {
    response = await fetch(endpoint + '?' + new URLSearchParams(params), { signal });
    if (response.ok) data = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!response) throw new Error('无法连接天气服务，请检查网络后重试。');
  }
  if (response.status === 429) throw new Error('查询次数已达上限，请稍后再试。');
  if (!response.ok) throw new Error('天气服务暂时不可用，请稍后再试。');
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.error) {
    throw new Error('天气服务返回的数据无效，请稍后重试。');
  }
  return data;
}

const clean = (value) => typeof value === 'string' ? value.trim() : '';
const validLocation = (lat, lon) => Number.isFinite(lat) && Math.abs(lat) <= 90
  && Number.isFinite(lon) && Math.abs(lon) <= 180;

export async function searchPlaces(query, signal) {
  const name = clean(query).replaceAll('，', ',');
  if ([...name.split(',')[0].trim()].length < 2) throw new Error('请输入至少两个字的城市名。');
  const { results } = await request('https://geocoding-api.open-meteo.com/v1/search', {
    name, language: 'zh', count: 8,
  }, signal);
  if (results === undefined) return [];
  if (!Array.isArray(results)) throw new Error('地点数据无效，请稍后重试。');
  const places = [];
  for (const item of results) {
    const { latitude: lat, longitude: lon } = item ?? {};
    if (!validLocation(lat, lon) || !clean(item.name)) continue;
    if (places.some(p => p.lat === lat && p.lon === lon)) continue;
    places.push({
      name: clean(item.name), admin1: clean(item.admin1), admin2: clean(item.admin2),
      country: clean(item.country) || clean(item.country_code), lat, lon,
    });
  }
  if (results.length && !places.length) throw new Error('地点坐标无效，请尝试其他名称。');
  return places;
}

const finite = (n) => Number.isFinite(n) ? n : null;
const percent = (n) => Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
const daylight = (n) => n === 1 ? true : n === 0 ? false : null;
const timestamp = (t) => Number.isInteger(t) && t > 0 && t < 1e10;
const day = 86400;
// An hourly window can start one sample early at fractional UTC offsets.
// Leave another hour for a fall-back day within the seven local dates.
const forecastHours = 7 * 24 + 2;

// Open-Meteo uses the request's fixed UTC offset for daily aggregations, even
// across DST. Convert individual instants with the place's actual IANA rules.
export function localClock(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') throw new Error('缺少地点时区。');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
  } catch {
    throw new Error('无法识别地点时区。');
  }
  return t => {
    if (!timestamp(t)) return null;
    const parts = formatter.formatToParts(t * 1000);
    const { year, month, day, hour, minute } = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${year}-${month}-${day}T${hour}:${minute}`;
  };
}

// Keep each value at its original index. A short series may be missing an
// interior element, so do not let a shifted value land on the wrong date.
function rows(series, units) {
  const times = series?.time;
  const result = new Map();
  if (!Array.isArray(times) || units?.time !== 'unixtime') return result;
  times.forEach((t, i) => {
    if (!timestamp(t) || result.has(t)) return;
    result.set(t, (key, unit) => {
      const values = series[key];
      if (!Array.isArray(values) || values.length !== times.length) return null;
      if (unit && units[key] !== unit) return null;
      return finite(values[i]);
    });
  });
  return result;
}

// These are instantaneous measurements. Only probability refers to an interval.
function conditionsAt(read) {
  const wind = read('wind_speed_10m', 'km/h');
  const direction = read('wind_direction_10m', '°');
  return {
    temp: read('temperature_2m', '°C'), code: read('weather_code'),
    feels: read('apparent_temperature', '°C'), isDay: daylight(read('is_day')),
    humidity: percent(read('relative_humidity_2m', '%')),
    wind: wind < 0 ? null : wind,
    // A calm vector can still have a numeric bearing. Both 0° and 360° mean north.
    direction: wind > 0 && direction != null && direction >= 0 && direction <= 360 ? direction : null,
  };
}

function normalize(data) {
  const { current: c, current_units: units, timezone, utc_offset_seconds: offset } = data;
  if (!timestamp(c?.time) || units?.time !== 'unixtime'
    || !Number.isInteger(offset) || Math.abs(offset) > 14 * 3600) {
    throw new Error('缺少有效的天气时间，请稍后重试。');
  }
  if (c.temperature_2m != null && units.temperature_2m !== '°C') {
    throw new Error('气温单位不匹配，请稍后重试。');
  }

  const local = localClock(timezone);
  const current = {
    time: local(c.time),
    ...conditionsAt((key, unit) => unit && units[key] !== unit ? null : finite(c[key])),
  };

  const daily = rows(data.daily, data.daily_units);
  const midnight = Math.floor((c.time + offset) / day) * day - offset;
  const history = [];
  const future = [];
  const solar = [];
  for (let i = -7; i < 7; i++) {
    const t = midnight + i * day;
    const date = new Date((t + offset) * 1000).toISOString().slice(0, 10);
    const read = daily.get(t) ?? (() => null);
    const lowHigh = { date, min: read('temperature_2m_min', '°C'), max: read('temperature_2m_max', '°C') };
    // Include yesterday because its daylight can extend into today.
    if (i >= -1) {
      const times = solarInterval(t, read('sunrise', 'unixtime'), read('sunset', 'unixtime'));
      solar.push({
        date, ...times, sunrise: local(times.riseAt / 1000), sunset: local(times.setAt / 1000),
      });
    }
    if (i < 0) {
      history.push({ ...lowHigh, mean: read('temperature_2m_mean', '°C') });
    } else {
      const { sunrise, sunset, polar } = solar.at(-1);
      future.push({
        ...lowHigh, code: read('weather_code'),
        probability: percent(read('precipitation_probability_max', '%')),
        sunrise, sunset, polar,
      });
    }
  }
  // Group the same samples in two ways. The home strip is a rolling 24-hour
  // interval. Local calendar days can contain 23 or 25 distinct hourly instants.
  const hourly = [];
  const byDate = new Map(future.map(({ date }) => [date, []]));
  const upcoming = [...rows(data.hourly, data.hourly_units)]
    .filter(([t]) => t > c.time && t <= c.time + forecastHours * 3600)
    .sort(([a], [b]) => a - b);
  for (const [t, read] of upcoming) {
    const time = local(t);
    const group = byDate.get(time.slice(0, 10));
    const inStrip = t <= c.time + day && hourly.length < 24;
    if (!group && !inStrip) continue;
    const sample = {
      validAt: t * 1000, time, ...conditionsAt(read),
      probability: percent(read('precipitation_probability', '%')),
    };
    group?.push(sample);
    if (inStrip) hourly.push(sample);
  }
  return { timezone, utcOffsetSeconds: offset, validAt: c.time * 1000, current, hourly, byDate, future, history, solar };
}

export async function fetchWeather({ lat, lon }, signal) {
  if (!validLocation(lat, lon)) throw new Error('地点坐标无效，请重新选择。');
  return normalize(await request('https://api.open-meteo.com/v1/forecast', {
    latitude: lat, longitude: lon, timezone: 'auto', timeformat: 'unixtime',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', past_days: 7, forecast_days: 7,
    // Keeping this explicit avoids requesting past_days worth of hourly history.
    forecast_hours: forecastHours,
    current: 'temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m,wind_direction_10m',
    hourly: 'temperature_2m,weather_code,is_day,precipitation_probability,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m',
    daily: 'temperature_2m_min,temperature_2m_max,temperature_2m_mean,weather_code,precipitation_probability_max,sunrise,sunset',
  }, signal));
}

// Probabilities describe the preceding 3600 seconds. Civil times may skip or
// repeat an hour, so window selection and interval arithmetic use instants.
export function rainWindow({ validAt, timezone, hourly }, now) {
  const hour = 3600000;
  const start = Math.max(validAt, now);
  let peak;
  let count = 0;
  for (const [index, item] of hourly.entries()) {
    if (item.validAt <= start || item.validAt > start + 6 * hour || item.probability == null) continue;
    count++;
    if (!peak || item.probability > peak.probability) peak = { ...item, index };
  }
  if (!peak) return null;

  const reference = localClock(timezone)(Math.floor(start / 1000)).slice(0, 10);
  const interval = rainIntervals(timezone, reference, start - hour, start + 6 * hour);
  return { index: peak.index, probability: peak.probability, count, interval: interval(peak.validAt) };
}

// Format both ends independently: one elapsed hour need not be one wall-clock hour.
export function rainIntervals(timezone, day, from, until) {
  const local = localClock(timezone);
  const offsets = new Intl.DateTimeFormat('en', { timeZone: timezone, timeZoneName: 'shortOffset' });
  const offset = t => offsets.formatToParts(t).find(p => p.type === 'timeZoneName').value;
  const transition = offset(from) !== offset(until);
  const label = t => {
    const time = local(t / 1000);
    const date = time.slice(0, 10);
    const prefix = date === day ? '' : date > day ? '次日 ' : '前日 ';
    return prefix + time.slice(11) + (transition ? ' ' + offset(t) : '');
  };
  return end => label(end - 3600000) + '–' + label(end);
}
