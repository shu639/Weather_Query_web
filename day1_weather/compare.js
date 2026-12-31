import { byId, region, temperature, value } from './view.js';
import { condition, fetchWeather, rainIntervals } from './weather.js';
import { alignedGrid, commonHours, compareClock } from './common-hours.js';
import { difference } from './temperature.js';
import { paintScene } from './scene.js';
import { adjacent, position, temperatureLine, temperatureScale } from './hour-chart.js';
import { windReading } from './wind.js';

const details = (place, coordinates) => [region(place), coordinates && place.lat + '°, ' + place.lon + '°'].filter(Boolean).join(' · ');
const name = (place, coordinates = false) => [place.name, details(place, coordinates)].filter(Boolean).join(' · ');

function makeColumn(container, {place, report}, unit, coordinates) {
  const {timezone, hourly} = report;
  const clock = compareClock(timezone);
  const intervals = new Map();
  container.replaceChildren(byId('compareTemplate').content.cloneNode(true));
  const find = key => container.querySelector('.compare-' + key);
  find('city').textContent = place.name;
  find('region').textContent = details(place, coordinates);
  let sky;
  return sample => {
    const {icon, label} = condition(sample.code, sample.isDay);
    const state = icon + '/' + sample.isDay;
    if (sky !== state) {
      paintScene(find('sky'), icon, sample.isDay);
      sky = state;
    }
    const day = sample.time.slice(0, 10);
    if (!intervals.has(day)) {
      intervals.set(day, rainIntervals(timezone, day, hourly[0].validAt - 3600000, hourly.at(-1).validAt));
    }
    const interval = intervals.get(day)(sample.validAt);
    const time = clock(sample);
    find('clock').textContent = time;
    find('clock').dateTime = new Date(sample.validAt).toISOString();
    find('weather').textContent = label;
    find('temp').textContent = temperature(sample.temp, unit);
    find('feels').textContent = temperature(sample.feels, unit);
    const wind = windReading(sample);
    find('wind').textContent = wind.speed;
    find('direction').textContent = wind.label;
    find('humidity').textContent = value(sample.humidity, '%');
    find('rain').textContent = value(sample.probability, '%');
    find('interval').textContent = interval;
    return [name(place, coordinates), time, label, '气温 ' + find('temp').textContent,
      '体感 ' + find('feels').textContent, '风速 ' + wind.speed, '风向 ' + wind.label,
      '湿度 ' + find('humidity').textContent, interval + ' 降水概率 ' + find('rain').textContent].join('，');
  };
}

function drawTrends(pairs) {
  const plot = byId('comparePlot');
  const cursor = byId('compareCursor');
  plot.replaceChildren();
  const height = temperatureScale(pairs.flat(), 14, 86);
  const series = [0, 1].map(n => pairs.map(pair => pair[n]));
  for (const samples of series) {
    const layer = document.createElement('div');
    temperatureLine(layer, samples, height);
    plot.append(layer);
  }
  return index => {
    cursor.style.left = position(index, pairs.length) + '%';
    pairs[index].forEach(({temp}, column) => {
      const point = cursor.children[column];
      point.hidden = temp == null;
      if (!point.hidden) point.style.top = height(temp) + '%';
    });
  };
}

function drawPair(left, right, pairs, unit, selected) {
  const coordinates = name(left.place) === name(right.place);
  const updateLeft = makeColumn(byId('compareLeft'), left, unit, coordinates);
  const updateRight = makeColumn(byId('compareRight'), right, unit, coordinates);
  const slider = byId('compareRange');
  const clock = compareClock(left.report.timezone);
  const describe = place => left.place.name === right.place.name ? name(place, coordinates) : place.name;
  const last = pairs.length - 1;
  const gap = pairs.map(([a]) => a).some((_, i, samples) => i && !adjacent(samples, i));
  const mark = drawTrends(pairs);
  slider.max = last;
  if (!last && document.activeElement === slider) byId('compareCity').focus();
  slider.disabled = !last;
  byId('compareTrack').hidden = byId('compareEnds').hidden = !last;
  byId('compareLabel').textContent = last ? '拖动查看 · ' + left.place.name + '时间 · ' + (last + 1) + ' 个时刻' + (gap ? ' · 有断档' : '') : '仅 1 个共同预报时刻';
  byId('compareStart').textContent = clock(pairs[0][0]);
  byId('compareEnd').textContent = last ? clock(pairs[last][0]) : '';
  function choose(index) {
    const [a, b] = pairs[index];
    mark(index);
    const leftText = updateLeft(a);
    const rightText = updateRight(b);
    const delta = difference(b.temp, a.temp, unit);
    const summary = delta == null ? '气温缺测，暂无温差' : delta === 0 ? '两地气温相同'
      : describe(right.place) + '比' + describe(left.place) + (delta > 0 ? '暖 ' : '冷 ') + Math.abs(delta) + '°' + unit;
    byId('compareDelta').textContent = summary;
    slider.setAttribute('aria-valuetext', [leftText, rightText, summary].join('。'));
    slider.value = index;
  }
  slider.oninput = () => choose(slider.valueAsNumber);
  choose(Math.max(0, pairs.findIndex(([a]) => a.validAt === selected)));
}

export function cityComparison({ current, ui, key, cachedForecast, remember, expired }) {
  const dialog = byId('saved');
  const toggle = byId('openCompare');
  const panel = byId('comparison');
  const city = byId('compareCity');
  const result = byId('compareResult');
  const retry = byId('compareRetry');
  const cancel = byId('compareCancel');
  const message = byId('compareMessage');
  let options = new Map();
  let pending;
  let left;
  let right;
  let pairs = [];

  function feedback(text, allowRetry = false) {
    if ((document.activeElement === cancel && !pending) || (document.activeElement === retry && !allowRetry)) {
      city.focus();
    }
    message.textContent = text;
    retry.hidden = !allowRetry;
    cancel.hidden = !pending;
  }

  function stop() {
    pending?.abort();
    pending = null;
    right = null;
    pairs = [];
    if (dialog.open && result.contains(document.activeElement)) city.focus();
    result.hidden = true;
    byId('compareLeft').replaceChildren();
    byId('compareRight').replaceChildren();
    byId('comparePlot').replaceChildren();
    byId('compareDelta').textContent = '';
    byId('compareRange').removeAttribute('aria-valuetext');
    byId('compareRange').oninput = null;
  }

  function checkAge() {
    if (panel.hidden) return;
    if (expired(left.report)) {
      stop();
      feedback(left.place.name + '数据已过期，请先关闭收藏并刷新天气。');
      return;
    }
    if (right && expired(right.report)) {
      const target = name(right.place);
      stop();
      feedback(target + ' 数据已过期。', true);
      return;
    }
    if (!right || pairs[0]?.[0].validAt > Date.now()) return;
    const selected = pairs[byId('compareRange').valueAsNumber]?.[0].validAt;
    if (!alignedGrid(left.report) || !alignedGrid(right.report)) {
      stop();
      feedback('时区偏移不是整小时，无法可靠对齐两地的预报时刻。请返回收藏，分别查看单城天气。');
      return;
    }
    pairs = commonHours(left.report, right.report, Date.now());
    if (!pairs.length) {
      stop();
      feedback('两地没有共同的逐小时预报时刻，无法直接比较。');
      return;
    }
    drawPair(left, right, pairs, ui.unit, selected);
    result.hidden = false;
  }

  // Keep this request independent of the primary page and cancel it whenever
  // the user selects a different destination, exits, or removes the city.
  async function compare(refresh = false) {
    stop();
    const place = options.get(city.value);
    if (!place) return feedback('');
    if (expired(left.report)) return checkAge();
    const cached = !refresh && cachedForecast(place);
    let report = cached;
    if (!report) {
      const controller = new AbortController();
      pending = controller;
      feedback('正在查询' + name(place) + '…');
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        report = await fetchWeather(place, controller.signal);
        if (pending !== controller || !dialog.open) return;
        if (controller.signal.aborted) throw new Error();
        remember(place, report);
      } catch (error) {
        if (pending !== controller) return;
        pending = null;
        feedback(name(place) + ' · ' + (controller.signal.aborted ? '查询超时，请稍后重试。' : error.message), true);
        return;
      } finally {
        clearTimeout(timer);
      }
      pending = null;
    }
    right = { place, report };
    feedback('同一时刻 · 各列按当地时间显示 · °' + ui.unit + (cached || left.cached ? ' · 含缓存' : ''));
    checkAge();
  }

  function switchView(open) {
    stop();
    left = open ? current() : null;
    panel.hidden = !open;
    byId('savedMain').hidden = open;
    byId('savedTitle').textContent = open ? '两地天气' : '收藏的城市';
    dialog.setAttribute('aria-describedby', open ? 'compareWith' : 'storageInfo');
    toggle.setAttribute('aria-expanded', open);
    toggle.textContent = open ? '返回收藏' : '两地对比';
    city.value = '';
    feedback('');
    dialog.scrollTop = 0;
    if (open) {
      const duplicate = [...options.values()].some(place => name(left.place) === name(place));
      byId('compareWith').textContent = '选择与' + (duplicate ? name(left.place, true) : left.place.name) + '对比的收藏城市';
      city.focus();
      checkAge();
    } else if (dialog.open) {
      (toggle.hidden ? byId('closeSaved') : toggle).focus();
    }
  }

  function sync(items) {
    const origin = current();
    const previous = city.value;
    options = new Map(items.filter(place => origin && key(place) !== key(origin.place))
      .map(place => [key(place), place]));
    toggle.hidden = !options.size;
    city.replaceChildren(new Option('选择一座收藏城市', ''));
    for (const [id, place] of options) {
      const duplicate = [origin.place, ...options.values()].some(p => p !== place && name(p) === name(place));
      city.add(new Option(name(place, duplicate), id));
    }
    if (panel.hidden) return;
    if (origin !== left || !options.size) return switchView(false);
    if (!previous || options.has(previous)) city.value = previous;
    else {
      stop();
      feedback('该城市已移出收藏，请重新选择。');
      city.focus();
    }
  }

  toggle.onclick = () => switchView(panel.hidden);
  city.onchange = () => compare();
  retry.onclick = () => { city.focus(); compare(true); };
  cancel.onclick = () => {
    stop();
    city.value = '';
    feedback('已取消查询。');
    city.focus();
  };
  dialog.addEventListener('close', () => switchView(false));
  dialog.addEventListener('cancel', event => {
    if (panel.hidden) return;
    event.preventDefault();
    switchView(false);
  });
  return { sync, checkAge };
}
