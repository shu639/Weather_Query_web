import { dayPlanner } from './planner.js';
import { renderWind } from './wind-view.js';
import { dayComparison, rangeScale } from './temperature.js';
import { daylightAt, formatDuration } from './daylight.js';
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
export const value = (n, suffix) => n == null ? '—' : Math.round(n) + suffix;
export const temperature = (n, unit) => value(n == null || unit === 'C' ? n : n * 1.8 + 32, '°');
const clock = time => time?.slice(11) || '—';
function solarLabel(timestamp, date) {
  if (!timestamp || timestamp.startsWith(date)) return clock(timestamp);
  return (timestamp.slice(0, 10) < date ? '前日 ' : '次日 ') + clock(timestamp);
}
const iconUrl = icon => './icons/' + icon + '.svg';

function polarLabel(polar) {
  return polar === 'day' ? '极昼' : '极夜';
}

function renderDaylight(report, preview, date, time) {
  const { phase, cycle, progress, duration, remaining } =
    daylightAt(report.solar, date, preview?.validAt ?? report.validAt);
  const panel = byId('daylight');
  panel.dataset.phase = phase;
  panel.dataset.twilight = phase === 'day' && (progress < .15 || progress > .85);
  panel.style.setProperty('--sun-progress', progress ?? 0);
  let message;
  if (cycle?.polar) message = cycle.polar === 'day' ? '极昼 · 太阳全天不落' : '极夜 · 太阳全天不升起';
  else if (phase === 'unknown') message = '升落时间暂缺';
  else if (remaining == null) message = '当日已日落';
  else {
    const event = phase === 'day' ? '日落' : '日出';
    message = '距' + event + (remaining < 30000 ? '' : '约 ') + formatDuration(remaining);
  }
  byId('sunEvent').textContent = message;
  byId('sunDuration').textContent = duration ? '昼长约 ' + formatDuration(duration) : '';
  byId('sunrise').textContent = solarLabel(cycle?.sunrise, date);
  byId('sunset').textContent = solarLabel(cycle?.sunset, date);
  byId('sunTimeLabel').textContent = preview ? '预报' : '模型';
  byId('sunTime').textContent = time;
  return message;
}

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

// Only scroll the horizontal list. The upper and lower "now" actions can
// otherwise move the page by a whole screen when restoring keyboard focus.
export function focusHour(index, center = false, focus = true) {
  const rail = byId('hourly');
  const target = rail.querySelectorAll('button')[index];
  if (!target) return;
  if (focus) target.focus({preventScroll: true});
  const viewport = rail.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  if (center || box.left < viewport.left || box.right > viewport.right) {
    rail.scrollBy({left: box.left - viewport.left - (rail.clientWidth - box.width) / 2, behavior: 'instant'});
  }
}

// During an autumn DST rollback the same wall time may occur twice.
function hourLabel(hour, items) {
  const duplicates = items.filter(item => item.time === hour.time);
  return clock(hour.time) + (duplicates.length < 2 ? '' : duplicates[0] === hour ? '①' : '②');
}

function renderHours({hourly, current}, temp, ui, onHour) {
  const rail = byId('hourly');
  const scroll = rail.scrollLeft;
  const hadFocus = rail.contains(document.activeElement);
  byId('rainChart').disabled = !hourly.length;
  if (!hourly.length) {
    for (const key of ['role', 'aria-label', 'aria-describedby']) rail.removeAttribute(key);
    rail.textContent = '暂无逐小时数据';
    updateArrows();
    return;
  }
  rail.setAttribute('role', 'toolbar');
  rail.setAttribute('aria-label', '逐小时天气，可横向滚动');
  rail.setAttribute('aria-describedby', 'hourHelp');
  // Keep focus and selection independent. Arrow navigation does not commit a forecast.
  const remembered = hourly.findIndex(hour => hour.validAt === ui.focusAt);
  const tabStop = remembered < 0 ? Math.max(ui.hour, 0) : remembered;
  const strip = element('ol');
  for (const [i, hour] of hourly.entries()) {
    const li = element('li');
    const cell = element('button');
    cell.setAttribute('aria-pressed', i === ui.hour);
    cell.tabIndex = i === tabStop ? 0 : -1;
    cell.onfocus = () => {
      const previous = rail.querySelector('button[tabindex="0"]');
      if (previous !== cell) {
        if (previous) previous.tabIndex = -1;
        cell.tabIndex = 0;
      }
      ui.focusAt = hour.validAt;
    };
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
  if (hadFocus) focusHour(tabStop);
  updateArrows();
}

function rangeTrack(day, position) {
  const track = element('span', null, 'track');
  track.setAttribute('aria-hidden', 'true');
  if (day.min != null && day.max != null && day.min <= day.max) {
    const bar = element('span');
    bar.style.left = position(day.min) + '%';
    bar.style.right = (100 - position(day.max)) + '%';
    if (day.min === day.max) bar.className = 'point';
    track.append(bar);
  }
  return track;
}

function comparison(day, other, reference, unit, temp) {
  const {low, high, span} = dayComparison(day, other, unit);
  const changes = element('div', null, 'changes');
  const magnitude = n => n == null ? '—' : Math.abs(n) + '°' + unit;
  const movement = (title, n) => {
    const direction = n == null ? ' —' : n === 0 ? '持平' : (n > 0 ? '高 ' : '低 ') + magnitude(n);
    return element('strong', title + direction, n > 0 ? 'warmer' : n < 0 ? 'cooler' : '');
  };
  const section = element('div', null, 'comparison');
  if (other) {
    changes.append(element('span', '比' + reference), movement('最高温', high), movement('最低温', low));
    const position = rangeScale([day, other]);
    section.append(changes);
    for (const record of [day, other]) {
      const range = element('div', null, 'range');
      const name = element('time', dateLabel(record.date));
      name.dateTime = record.date;
      const min = element('span', temp(record.min));
      const max = element('span', temp(record.max));
      min.prepend(element('span', '最低温', 'sr'));
      max.prepend(element('span', '最高温', 'sr'));
      range.append(name, min, rangeTrack(record, position), max);
      section.append(range);
    }
  }
  section.append(element('span', '温差 ' + magnitude(span), 'spread'));
  return section;
}

function renderDays(report, ui, temp) {
  const { history, stale, unit, opened } = ui;
  const scope = history ? 'history' : 'future';
  const days = report[scope];
  const position = rangeScale(days);
  const container = byId('daily');
  const focused = container.contains(document.activeElement)
    ? document.activeElement.querySelector('time')?.dateTime : null;
  const control = container.contains(document.activeElement) ? document.activeElement.id : null;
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
    const low = element('span', temp(day.min), 'min');
    const high = element('strong', temp(day.max));
    low.prepend(element('span', '最低温', 'sr'));
    high.prepend(element('span', '最高温', 'sr'));
    row.append(low, rangeTrack(day, position), high);
    const info = element('div', null, 'day-detail');
    info.id = 'day-' + day.date;
    row.setAttribute('aria-controls', info.id);

    // Build the detail only on demand. Selection is keyed by local date, not
    // row index, so a refresh or a different unit cannot silently change it.
    function show(open) {
      info.hidden = !open;
      row.setAttribute('aria-expanded', open);
      if (!open) {
        info.replaceChildren();
        return;
      }
      const other = history ? days[i - 1] : i === 0 ? report.history.at(-1) : days[0];
      const reference = history || stale ? (other && dateLabel(other.date)) : i === 0 ? '昨天' : '今天';
      const detail = comparison(day, other, reference, unit, temp);
      const events = day.polar ? polarLabel(day.polar)
        : '日出 ' + solarLabel(day.sunrise, day.date) + ' · 日落 ' + solarLabel(day.sunset, day.date);
      const summary = history ? '历史均温 ' + temp(day.mean) : condition(day.code, true).label + ' · ' + events;
      detail.append(element('span', summary, 'day-summary'));
      info.append(detail);
      if (!history) {
        const hours = report.byDate.get(day.date);
        if (hours?.length) {
          info.append(dayPlanner({hours, day, ui, row, temp, hourLabel, timezone: report.timezone, validAt: report.validAt}));
        } else {
          detail.append(element('span', '该日暂无后续分时预报', 'plan-empty'));
        }
      }
    }
    show(opened[scope] === day.date);
    row.onclick = () => {
      const open = info.hidden;
      const previous = list.querySelector('[aria-expanded=true]');
      if (previous && previous !== row) {
        previous.setAttribute('aria-expanded', 'false');
        previous.nextElementSibling.hidden = true;
        previous.nextElementSibling.replaceChildren();
      }
      opened[scope] = open ? day.date : null;
      show(open);
      if (open) li.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    row.onkeydown = event => {
      const count = days.length;
      const index = { ArrowDown: (i + 1) % count, ArrowUp: (i + count - 1) % count,
        Home: 0, End: count - 1 }[event.key];
      if (index == null) return;
      event.preventDefault();
      list.children[index].firstElementChild.focus();
    };
    li.append(row, info);
    list.append(li);
  });
  container.replaceChildren(list);
  if (control) {
    const field = byId(control);
    const fallback = control.startsWith('outing') ? byId('planRange') : null;
    (field?.closest('[hidden]') ? fallback : field ?? fallback)?.focus({preventScroll: true});
  }
  if (focused) list.querySelector('[aria-controls="day-' + focused + '"]')?.focus({preventScroll: true});
  byId('dailyNote').textContent = history
    ? '过去 7 天 · 模型历史均温、最低与最高温'
    : '含当日 7 天 · 日内最大小时降水概率及高低温';
}

export function render({place, report, cached}, ui, onHour, repaint = true, previewOnly = false) {
  const {unit, stale, hour} = ui;
  const { current, future, timezone } = report;
  const today = future[0];
  const temp = n => temperature(n, unit);
  const preview = report.hourly[hour];
  const reading = preview ?? current;
  const {icon, label} = condition(reading.code, reading.isDay);
  if (repaint) {
    const night = reading.isDay === false;
    document.documentElement.dataset.night = night;
    document.querySelector('meta[name="theme-color"]').content = night ? '#101f33' : '#f5f8f8';
    byId('hero').classList.toggle('night', night);
    const scene = byId('scene');
    const sky = icon + '/' + reading.isDay;
    if (scene.dataset.conditions !== sky) {
      paintScene(scene, icon, reading.isDay);
      scene.dataset.conditions = sky;
    }
  }
  byId('now').hidden = byId('report').hidden = false;
  byId('city').textContent = place.name;
  byId('region').textContent = region(place);
  const date = reading.time.slice(0, 10);
  const time = preview ? hourLabel(preview, report.hourly) : clock(reading.time);
  byId('preview').hidden = byId('hourInfo').hidden = byId('previewRain').hidden = !preview;
  byId('rainNote').hidden = byId('high').hidden = byId('low').hidden = !!preview;
  const feels = '体感 ' + temp(reading.feels);
  const wind = renderWind(report, ui, hourLabel, onHour, previewOnly);
  const humidity = value(reading.humidity, '%');
  const rain = preview ? '前 1 小时降水概率 ' + value(preview.probability, '%') : '';
  const sunEvent = renderDaylight(report, preview, date, time);
  byId('previewRain').textContent = rain;
  const hourReading = byId('hourReading');
  if (preview) {
    hourReading.replaceChildren(
      element('strong', dateLabel(date) + ' ' + time + ' · ' + label + ' ' + temp(reading.temp)),
      element('span', feels + ' · ' + rain),
      element('span', wind + '，湿度 ' + humidity + '，' + sunEvent, 'sr'),
    );
  } else hourReading.replaceChildren();
  byId('rainChart').setAttribute('aria-pressed', ui.rain);
  byId('rainChart').textContent = ui.rain ? '气温图' : '降水图';
  byId('date').textContent = date + '  ' + weekday(date) + ' · 当地 ' + time;
  byId('degree').textContent = temp(reading.temp);
  byId('degree').setAttribute('role', 'img');
  byId('degree').setAttribute('aria-label', reading.temp == null ? '气温暂缺' : '气温 ' + temp(reading.temp) + unit);
  byId('icon').src = iconUrl(icon);
  byId('description').textContent = label;
  byId('feels').textContent = feels;
  byId('high').textContent = '最高 ' + temp(today.max);
  byId('low').textContent = '最低 ' + temp(today.min);
  byId('asOf').textContent = (cached ? '缓存 · ' : '') + '模型数据 · ' + timezone;
  byId('details').setAttribute('aria-label', preview ? dateLabel(date) + ' ' + time + ' 预报详情' : '当前天气详情');
  byId('windTitle').textContent = preview ? '预报风速' : '当前风速';
  byId('humidityTitle').textContent = preview ? '预报湿度' : '当前湿度';
  byId('humidity').textContent = humidity;
  byId('stale').textContent = stale
    ? '数据已过期，仅供参考。请刷新后再查看当前天气。' : '';
  if (previewOnly) {
    byId('hourly').querySelectorAll('button').forEach((button, i) => {
      button.setAttribute('aria-pressed', i === hour);
    });
    return;
  }
  renderHours(report, temp, ui, onHour);
  renderDays(report, ui, temp);
  document.title = place.name + '天气 · 天气手记';
}
