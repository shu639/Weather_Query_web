import { fetchWeather, searchPlaces, rainWindow } from './weather.js';
import { byId, element, focusHour, moveHours, region, render, updateArrows } from './view.js';
import { savedCities } from './saved.js';
import { paintScene } from './scene.js';
import { cityComparison } from './compare.js';

const cities = [
  ['北京', 39.9042, 116.4074, ''], ['上海', 31.2304, 121.4737, ''],
  ['广州', 23.1291, 113.2644, '广东'], ['深圳', 22.5431, 114.0579, '广东'],
  ['杭州', 30.2741, 120.1551, '浙江'], ['成都', 30.5728, 104.0668, '四川'],
].map(([name, lat, lon, admin1]) => ({ name, lat, lon, admin1, admin2: '', country: '中国' }));

const input = byId('cityInput');
const cache = new Map();
const ui = { unit: 'C', history: false, stale: false, hour: -1, rain: false, opened: {} };
const key = place => place.lat + ',' + place.lon;
let displayed;
let pending;
const comparison = cityComparison({current: () => displayed, ui, key, cachedForecast, remember, expired});
const { initial, markCity } = savedCities(select, cities[0], comparison.sync);

function notify(message = '', action) {
  byId('message').textContent = message;
  byId('announce').textContent = message;
  byId('feedback').hidden = !message;
  byId('cancel').hidden = !pending;
  byId('skeleton').hidden = !pending || !!displayed;
  byId('feedback').classList.toggle('loading', !!pending);
  byId('retry').hidden = !action;
  byId('retry').onclick = action ?? null;
}

function stop() {
  pending?.abort();
  pending = null;
  byId('choices').hidden = true;
  byId('matches').replaceChildren();
  notify();
}

// Abort network work and guard both success and failure against a newer request.
async function run(message, load, done, retry, target = '') {
  stop();
  const controller = new AbortController();
  pending = controller;
  const timer = setTimeout(() => controller.abort(), 10000);
  notify(message);
  let data;
  try {
    data = await load(controller.signal);
  } catch (error) {
    if (pending !== controller) return;
    pending = null;
    const reason = controller.signal.aborted ? '请求超时，请检查网络后重试。' : error.message;
    const old = displayed ? ' 仍显示' + displayed.place.name + '上次查询的结果。' : '';
    notify((target ? target + ' · ' : '') + reason + old, retry);
    return;
  } finally {
    clearTimeout(timer);
  }
  if (pending !== controller) return;
  pending = null;
  notify();
  done(data);
}

function expired(report) {
  const age = Date.now() - report.validAt;
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: report.timezone });
  return age > 3600000 || age < -900000 || date.format(Date.now()) !== date.format(report.validAt);
}

function display(place, report, cached) {
  if (!displayed || key(displayed.place) !== key(place)) ui.opened = {};
  displayed = {place, report, cached};
  markCity(place);
  ui.stale = expired(report);
  ui.hour = -1;
  ui.focusAt = null;
  byId('hourly').scrollTo({left: 0, behavior: 'instant'});
  render(displayed, ui, previewHour);
  showPeak();
  for (const button of byId('quick').children) {
    button.setAttribute('aria-pressed', button.dataset.key === key(place));
  }
  byId('announce').textContent = place.name + '天气已显示，' + byId('date').textContent;
}

function showPeak() {
  const button = byId('peak');
  const peak = !ui.stale && rainWindow(displayed.report, Date.now());
  button.hidden = !peak;
  if (!peak) {
    button.onclick = null;
    return;
  }
  const coverage = peak.count === 6 ? '未来 6 小时' : '未来 6 小时 · 已知 ' + peak.count + '/6';
  const text = peak.probability > 0 ? peak.interval : '各已知时段';
  byId('peakInterval').textContent = coverage + ' · ' + text;
  byId('peakValue').textContent = peak.probability > 0 ? '最高降水概率 ' + peak.probability + '%' : '降水概率 0%';
  button.onclick = () => {
    if (ui.hour !== peak.index) previewHour(peak.index, 'center');
    else focusHour(peak.index, true);
  };
}

function previewHour(index, focus = 'hour') {
  const lastHour = ui.hour;
  ui.hour = index === ui.hour ? -1 : index;
  render(displayed, ui, previewHour, true, true);
  if (focus === 'wind') focusHour(Math.max(0, index), false, false);
  else if (focus === 'hero') byId('update').focus({preventScroll: true});
  else if (focus !== 'keep') focusHour(index === -1 ? lastHour : index, focus === 'center');
}

byId('returnNow').onclick = () => previewHour(-1, 'hero');
byId('clearHour').onclick = () => previewHour(-1);
byId('rainChart').onclick = () => {
  ui.rain = !ui.rain;
  render(displayed, ui, previewHour, false);
};
byId('hourly').onkeydown = event => {
  if (!event.target.matches('button') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const buttons = [...byId('hourly').querySelectorAll('button')];
  const i = buttons.indexOf(event.target);
  const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: buttons.length - 1 }[event.key];
  if (target == null) return;
  event.preventDefault();
  buttons[target]?.focus();
};

function cachedForecast(place) {
  const hit = cache.get(key(place));
  if (hit && Date.now() - hit.saved < 600000 && !expired(hit.report)) return hit.report;
}

function remember(place, report) {
  cache.set(key(place), {report, saved: Date.now()});
  if (cache.size > 10) cache.delete(cache.keys().next().value);
}

function select(place, refresh = false) {
  stop();
  if (!refresh) input.value = '';
  const cached = !refresh && cachedForecast(place);
  if (cached) {
    display(place, cached, true);
    return;
  }
  const old = displayed ? ' 仍显示' + displayed.place.name + '上次查询的结果。' : '';
  const target = [place.name, region(place)].filter(Boolean).join(' · ');
  run('正在查询' + target + '天气…' + old, signal => fetchWeather(place, signal), report => {
    remember(place, report);
    display(place, report, false);
  }, () => select(place, true), target);
}

function choices(places) {
  if (!places.length) {
    notify('未找到匹配的地点，请检查拼写，或试试城市的英文名。');
    input.focus();
    return;
  }
  if (places.length === 1) return select(places[0]);

  const matches = byId('matches');
  for (const place of places) {
    const button = element('button');
    const coords = [place.lat, place.lon].map(n => n.toFixed(3) + '°').join(', ');
    button.append(element('strong', place.name), element('span', region(place)), element('small', coords));
    button.onclick = () => {
      input.focus({preventScroll: true});
      select(place);
    };
    matches.append(button);
  }
  byId('choices').hidden = false;
  byId('announce').textContent = '找到 ' + places.length + ' 个地点，请选择。';
  matches.firstElementChild.focus({preventScroll: true});
}

function search() {
  const query = input.value.trim();
  run('正在查找城市…', signal => searchPlaces(query, signal), choices, search);
}

byId('search').onsubmit = event => {
  event.preventDefault();
  search();
};
input.oninput = () => {
  if (pending || !byId('choices').hidden || !byId('feedback').hidden) stop();
};
byId('close').onclick = byId('cancel').onclick = () => {
  stop();
  input.focus();
};
document.addEventListener('keydown', event => {
  if (byId('saved').open || event.defaultPrevented) return;
  if (event.key === 'Escape' && (pending || !byId('choices').hidden)) {
    event.preventDefault();
    byId('close').click();
  } else if (event.key === 'Escape' && ui.hour !== -1 && event.target !== input) {
    if (event.target === byId('returnNow') || event.target === byId('clearHour')) event.target.click();
    else previewHour(-1, 'keep');
  }
});
byId('matches').onkeydown = event => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling';
    event.target[next]?.focus();
  }
};

for (const place of cities) {
  const button = element('button', place.name);
  button.dataset.key = key(place);
  button.onclick = () => select(place);
  byId('quick').append(button);
}
byId('update').onclick = () => select(displayed.place, true);
byId('back').onclick = () => moveHours(-1);
byId('forward').onclick = () => moveHours(1);
byId('hourly').onscroll = updateArrows;
window.addEventListener('resize', updateArrows);

function toggle(buttons, update) {
  for (const button of buttons) {
    button.onclick = () => {
      for (const option of buttons) option.setAttribute('aria-pressed', button === option);
      update(button);
      if (displayed) render(displayed, ui, previewHour, false);
    };
  }
}
toggle(document.querySelectorAll('.units button'), button => { ui.unit = button.dataset.unit; });
toggle([byId('future'), byId('history')], button => { ui.history = button.id === 'history'; });

function checkAge() {
  if (!displayed) return;
  comparison.checkAge();
  if (ui.stale !== expired(displayed.report)) {
    ui.stale = expired(displayed.report);
    render(displayed, ui, previewHour, false);
  }
  byId('planner')?.dispatchEvent(new Event('clockchange'));
  showPeak();
}
document.addEventListener('visibilitychange', checkAge);
setInterval(checkAge, 60000);

paintScene(byId('scene'), 'unknown', null);
select(initial);
