import { condition } from './weather.js';
import { paintScene } from './scene.js';

export const byId = id => document.getElementById(id);
export const region = place => [...new Set([place.admin2, place.admin1, place.country])]
  .filter(part => part && part !== place.name).join(' · ');

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const dateLabel = date => {
  const [, m, d] = date.split('-');
  return Number(m) + '/' + Number(d);
};
const weekday = date => '周' + '日一二三四五六'[new Date(date + 'T00:00Z').getUTCDay()];
const value = (n, suffix) => n == null ? '—' : Math.round(n) + suffix;
const clock = time => time?.slice(11) || '—';
function solarLabel(timestamp, date) {
  if (!timestamp || timestamp.startsWith(date)) return clock(timestamp);
  return (timestamp.slice(0, 10) < date ? '前日 ' : '次日 ') + clock(timestamp);
}
const iconUrl = icon => './icons/' + icon + '.svg';

function weatherIcon(code, isDay) {
  const { icon, label } = condition(code, isDay);
  const image = element('img');
  image.src = iconUrl(icon);
  image.alt = label;
  image.title = label;
  return image;
}

function scale(values) {
  const numbers = values.filter(Number.isFinite);
  const lo = Math.min(...numbers);
  const hi = Math.max(...numbers);
  return n => hi === lo ? 0.5 : (n - lo) / (hi - lo);
}

// Draw one segment per consecutive pair. Never interpolate through a missing sample.
function trend(items) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 ' + items.length * 100 + ' 52');
  svg.setAttribute('preserveAspectRatio', 'none');
  const position = scale(items.map(item => item.temp));
  const path = document.createElementNS(ns, 'path');
  let line = '';
  items.forEach(({temp}, i) => {
    if (temp == null) return;
    const x = i * 100 + 50;
    const y = 45 - position(temp) * 38;
    const prev = items[i - 1];
    const adjacent = prev?.temp != null && items[i].validAt - prev.validAt === 3600000;
    line += (adjacent ? 'L' : 'M') + x + ' ' + y;
    const point = document.createElementNS(ns, 'circle');
    point.setAttribute('cx', x);
    point.setAttribute('cy', y);
    point.setAttribute('r', 4);
    svg.append(point);
  });
  path.setAttribute('d', line);
  svg.prepend(path);
  return svg;
}

export function updateArrows() {
  const rail = byId('hourly');
  byId('back').disabled = rail.scrollLeft < 2;
  byId('forward').disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
}

export function moveHours(direction) {
  const rail = byId('hourly');
  rail.scrollBy({left: direction * rail.clientWidth * 0.9});
}

// During an autumn DST rollback the same wall time may occur twice.
function hourLabel(hour, items) {
  const duplicates = items.filter(item => item.time === hour.time);
  return clock(hour.time) + (duplicates.length < 2 ? '' : duplicates[0] === hour ? '①' : '②');
}

function renderHours({hourly, current}, temp, ui, onHour) {
  const rail = byId('hourly');
  const scroll = rail.scrollLeft;
  byId('rainChart').disabled = !hourly.length;
  if (!hourly.length) {
    rail.textContent = '暂无逐小时数据';
    updateArrows();
    return;
  }
  const strip = element('ol');
  for (const [i, hour] of hourly.entries()) {
    const li = element('li');
    const cell = element('button');
    cell.setAttribute('aria-pressed', i === ui.hour);
    cell.onclick = () => onHour(i);
    const time = element('time', hourLabel(hour, hourly));
    time.dateTime = hour.time;
    if (hour.time.slice(0, 10) !== current.time.slice(0, 10)) {
      time.prepend(element('small', '次日'));
    }
    const rain = element('span', value(hour.probability, '%'), 'probability');
    rain.prepend(element('span', '降水概率', 'sr'));
    cell.append(time, weatherIcon(hour.code, hour.isDay), element('strong', temp(hour.temp)), rain);
    if (ui.rain && hour.probability != null) {
      const bar = element('span', null, 'rain-bar');
      bar.style.height = hour.probability * 0.42 + 'px';
      cell.append(bar);
    }
    li.append(cell);
    strip.append(li);
  }
  const graph = element('div', null, 'graph');
  graph.append(strip);
  if (!ui.rain) graph.append(trend(hourly));
  rail.replaceChildren(graph);
  rail.scrollTo({ left: scroll, behavior: 'instant' });
  updateArrows();
}

function renderDays(days, history, temp, stale, unit) {
  const position = scale(days.flatMap(day => [day.min, day.max]));
  const list = element('ol');
  days.forEach((day, i) => {
    const li = element('li');
    const row = element('button');
    const when = !history && !stale && i < 2 ? ['今天', '明天'][i] : weekday(day.date);
    const date = element('time', when);
    date.dateTime = day.date;
    date.append(element('small', dateLabel(day.date)));
    row.append(date);

    if (history) {
      row.append(element('span', '均温 ' + temp(day.mean), 'mean'));
    } else {
      const rain = element('span', value(day.probability, '%'), 'probability');
      rain.prepend(element('span', '最高小时降水概率', 'sr'));
      row.append(weatherIcon(day.code, true), rain);
    }
    const track = element('span', null, 'track');
    if (day.min != null && day.max != null && day.min <= day.max) {
      const bar = element('span');
      bar.style.left = position(day.min) * 100 + '%';
      bar.style.right = (1 - position(day.max)) * 100 + '%';
      track.append(bar);
    }
    const low = element('span', temp(day.min), 'min');
    const high = element('strong', temp(day.max));
    low.prepend(element('span', '最低温', 'sr'));
    high.prepend(element('span', '最高温', 'sr'));
    row.append(low, track, high);
    const info = element('p', '', 'day-detail');
    info.hidden = true;
    info.id = 'day-' + i;
    const summary = history
      ? '历史均温 ' + temp(day.mean) + ' · 温差 ' + value(day.max == null || day.min == null || day.min > day.max
        ? null : (day.max - day.min) * (unit === 'F' ? 1.8 : 1), '°')
      : condition(day.code, true).label + ' · 日出 ' + solarLabel(day.sunrise, day.date)
        + ' · 日落 ' + solarLabel(day.sunset, day.date);
    info.textContent = summary;
    row.setAttribute('aria-controls', info.id);
    row.setAttribute('aria-expanded', 'false');
    row.onclick = () => {
      const open = info.hidden;
      for (const other of list.querySelectorAll('[aria-expanded=true]')) {
        other.setAttribute('aria-expanded', 'false');
        other.nextElementSibling.hidden = true;
      }
      row.setAttribute('aria-expanded', open);
      info.hidden = !open;
    };
    li.append(row, info);
    list.append(li);
  });
  byId('daily').replaceChildren(list);
  byId('dailyNote').textContent = history
    ? '过去 7 天 · 模型历史均温、最低与最高温'
    : '含当日 7 天 · 日内最大小时降水概率及高低温';
}

export function render({place, report, cached}, ui, onHour, repaint = true, previewOnly = false) {
  const {unit, history, stale, hour} = ui;
  const { current, future, timezone } = report;
  const today = future[0];
  const temp = n => value(n == null || unit === 'C' ? n : n * 1.8 + 32, '°');
  const preview = report.hourly[hour];
  const reading = preview ?? current;
  const {icon, label} = condition(reading.code, reading.isDay);
  if (repaint) {
    const night = reading.isDay === false;
    document.documentElement.dataset.night = night;
    document.querySelector('meta[name="theme-color"]').content = night ? '#101f33' : '#f5f8f8';
    byId('hero').classList.toggle('night', night);
    paintScene(byId('scene'), icon, reading.isDay);
  }
  byId('now').hidden = byId('report').hidden = false;
  byId('city').textContent = place.name;
  byId('region').textContent = region(place);
  const date = reading.time.slice(0, 10);
  const time = preview ? hourLabel(preview, report.hourly) : clock(reading.time);
  byId('preview').hidden = byId('hourInfo').hidden = byId('previewRain').hidden = !preview;
  byId('temps').hidden = !!preview;
  byId('previewRain').textContent = preview ? '前 1 小时降水概率 ' + value(preview.probability, '%') : '';
  byId('hourReading').textContent = preview
    ? dateLabel(date) + ' ' + time + ' · ' + label + ' ' + temp(reading.temp) + ' · ' + value(preview.probability, '%') : '';
  byId('rainChart').setAttribute('aria-pressed', ui.rain);
  byId('rainChart').textContent = ui.rain ? '气温图' : '降水图';
  byId('date').textContent = date + '  ' + weekday(date) + ' · 当地 ' + time;
  byId('degree').textContent = temp(reading.temp);
  byId('degree').setAttribute('role', 'img');
  byId('degree').setAttribute('aria-label', reading.temp == null ? '气温暂缺' : '气温 ' + temp(reading.temp) + unit);
  byId('icon').src = iconUrl(icon);
  byId('description').textContent = label;
  byId('feels').textContent = '体感 ' + temp(current.feels);
  byId('high').textContent = '最高 ' + temp(today.max);
  byId('low').textContent = '最低 ' + temp(today.min);
  byId('asOf').textContent = (cached ? '缓存 · ' : '') + '模型数据 · ' + timezone;
  byId('windSpeed').textContent = value(current.wind, ' km/h');
  byId('humidity').textContent = value(current.humidity, '%');
  byId('sunrise').textContent = solarLabel(today.sunrise, today.date);
  byId('sunset').textContent = solarLabel(today.sunset, today.date);
  byId('stale').textContent = stale
    ? '数据已过期，仅供参考。请刷新后再查看当前天气。' : '';
  if (previewOnly) {
    byId('hourly').querySelectorAll('button').forEach((button, i) => {
      button.setAttribute('aria-pressed', i === hour);
    });
    return;
  }
  renderHours(report, temp, ui, onHour);
  renderDays(history ? report.history : future, history, temp, stale, unit);
  document.title = place.name + '天气 · 天气手记';
}
