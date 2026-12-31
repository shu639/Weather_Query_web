// Synthetic API responses, used by Playwright only. Never imported by the site.
export const FORECAST = 'https://api.open-meteo.com/v1/forecast?*';
export const SEARCH = 'https://geocoding-api.open-meteo.com/v1/search?*';
export const locations = [
  { name: '朝阳', country: '中国', admin1: '辽宁省', latitude: 41.57, longitude: 120.45 },
  { name: '朝阳', country: '中国', admin1: '北京市', latitude: 39.92, longitude: 116.44 },
];

const midnight = Date.parse('2026-06-18T00:00:00+08:00') / 1000;
const daylight = h => h >= 5 && h < 20 ? 1 : 0;
export const clockAt = (hour = 13) => new Date((midnight + hour * 3600 + 1800) * 1000);

export function forecast({ hour = 13, code = 2, temp = 27 } = {}) {
  const days = Array.from({ length: 14 }, (_, i) => midnight + (i - 7) * 86400);
  const hours = Array.from({ length: 170 }, (_, i) => i + hour);
  const byHour = profile => hours.map(h => profile[h % 24]);
  const minimum = [18, 18, 16, 19, 20, 21, 20, 19, 18, 20, 22, 21, 18, 17];
  const maximum = [26, 25, 26, 28, 32, 31, 29, 30, 26, 29, 33, 31, 27, 28];
  const units = { time: 'unixtime', is_day: '', weather_code: 'wmo code', temperature_2m: '°C' };
  const data = {
    timezone: 'Asia/Shanghai', utc_offset_seconds: 28800,
    current_units: { ...units, apparent_temperature: '°C', wind_speed_10m: 'km/h', relative_humidity_2m: '%', wind_direction_10m: '°' },
    current: {
      time: clockAt(hour).valueOf() / 1000, interval: 900, is_day: daylight(hour),
      temperature_2m: temp, apparent_temperature: temp == null ? null : temp + 1.5,
      weather_code: code, relative_humidity_2m: 62, wind_speed_10m: 12, wind_direction_10m: 315,
    },
    hourly_units: {
      ...units, precipitation_probability: '%', apparent_temperature: '°C',
      relative_humidity_2m: '%', wind_speed_10m: 'km/h', wind_direction_10m: '°',
    },
    hourly: {
      time: hours.map(h => midnight + h * 3600), is_day: hours.map(h => daylight(h % 24)),
      temperature_2m: byHour([21, 20, 20, 19, 19, 19, 20, 21, 22, 23, 24, 25, 26, 27, 29, 30, 29, 27, 25, 24, 23, 23, 22, 21]),
      apparent_temperature: byHour([21, 20, 19, 19, 19, 18, 19, 21, 21, 23, 24, 26, 27, 29, 31, 32, 30, 26, 23, 23, 23, 22, 21, 20]),
      relative_humidity_2m: byHour([80, 81, 82, 85, 87, 86, 86, 85, 91, 81, 79, 71, 63, 62, 59, 56, 63, 70, 88, 87, 79, 76, 77, 78]),
      wind_speed_10m: byHour([8, 9, 10, 11, 9, 11, 12, 10, 9, 11, 11, 10, 12, 13, 16, 18, 21, 23, 25, 17, 11, 9, 9, 8]),
      wind_direction_10m: byHour([110, 130, 150, 165, 174, 180, 196, 215, 232, 240, 255, 271, 290, 310, 326, 341, 355, 5, 18, 32, 45, 60, 78, 96]),
      weather_code: byHour([1, 0, 0, 0, 2, 2, 2, 61, 80, 3, 2, 1, 0, 2, 0, 1, 2, 3, 80, 61, 2, 0, 0, 1]),
      precipitation_probability: byHour([5, 0, 0, 0, 5, 10, 20, 58, 62, 42, 25, 10, 5, 5, 5, 8, 15, 30, 65, 50, 20, 5, 0, 0]),
    },
    daily_units: {
      time: 'unixtime', temperature_2m_min: '°C', temperature_2m_max: '°C', temperature_2m_mean: '°C',
      precipitation_probability_max: '%', sunrise: 'unixtime', sunset: 'unixtime', weather_code: 'wmo code',
    },
    daily: {
      time: days, temperature_2m_min: minimum, temperature_2m_max: maximum,
      temperature_2m_mean: minimum.map((low, i) => (low + maximum[i]) / 2),
      sunrise: days.map(t => t + 4 * 3600 + 46 * 60), sunset: days.map(t => t + 19 * 3600 + 45 * 60),
      weather_code: [2, 61, 0, 1, 2, 3, 2, 80, 61, 2, 0, 1, 95, 3],
      precipitation_probability_max: [15, 60, 5, 0, 10, 25, 15, 65, 72, 24, 0, 5, 85, 35],
    },
  };
  // Constrain the synthetic profiles to the synthetic daily extrema. The site
  // itself never reconstructs an hour from daily aggregates or vice versa.
  const h = data.hourly;
  hours.forEach((time, i) => {
    const day = 7 + Math.floor(time / 24);
    if (day <= 7 || day >= days.length) return;
    const before = h.temperature_2m[i];
    const fraction = (before - minimum[7]) / (maximum[7] - minimum[7]);
    const after = Math.round(minimum[day] + fraction * (maximum[day] - minimum[day]));
    h.temperature_2m[i] = after;
    h.apparent_temperature[i] += after - before;
    const strongest = data.daily.weather_code[day];
    h.weather_code[i] = time % 24 === 18 ? strongest : Math.min(strongest, h.weather_code[i]);
    const probability = data.daily.precipitation_probability_max[day];
    h.precipitation_probability[i] = Math.round(h.precipitation_probability[i] * probability / 65);
  });
  return data;
}

export async function mockWeather(page, options = {}) {
  await page.clock.setFixedTime(clockAt(options.hour));
  await page.route(FORECAST, route => route.fulfill({ json: forecast(options) }));
  await page.route(SEARCH, route => route.fulfill({ json: { results: locations } }));
}
