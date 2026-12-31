import { condition, rainIntervals } from './weather.js';
import { paintScene } from './scene.js';
import { adjacent, position, temperatureLine, temperatureScale } from './hour-chart.js';
import { outingFilter } from './outing-view.js';
import { windReading } from './wind.js';

const hour = 3600000;

function drawPlot(plot, ticks, samples, labels) {
  const height = temperatureScale(samples, 8, 48);
  temperatureLine(plot, samples, height);
  samples.forEach(({probability}, i) => {
    const x = position(i, samples.length);
    if (probability != null) {
      const bar = document.createElement('span');
      bar.style.left = x + '%';
      bar.style.height = probability * .40 + '%';
      plot.append(bar);
    }
  });
  const count = Math.min(samples.length, 5);
  for (let j = 0; j < count; j++) {
    const span = samples.length >= 16 ? samples.length : samples.length - 1;
    const i = count < 2 ? 0 : Math.min(samples.length - 1, Math.round(j * span / (count - 1)));
    const tick = document.createElement('span');
    tick.style.left = position(i, samples.length) + '%';
    tick.textContent = labels[i];
    ticks.append(tick);
  }
  return height;
}

export function dayPlanner({ hours, day, ui, row, temp, hourLabel, timezone, validAt }) {
  const part = document.getElementById('planTemplate').content.cloneNode(true);
  const el = Object.fromEntries([...part.querySelectorAll('[id]')].map(node => [node.id, node]));
  const { planRange: slider, planPrev: prev, planNext: next } = el;
  const last = hours.length - 1;
  const labels = hours.map(h => hourLabel(h, hours));
  const interval = rainIntervals(timezone, day.date, hours[0].validAt - hour, hours[last].validAt);
  const intervals = hours.map(h => interval(h.validAt));
  if (intervals.some(text => text.includes('GMT'))) el.planInterval.closest('.plan-legend').classList.add('extended');
  const height = drawPlot(el.planPlot, el.planTicks, hours, labels);
  const gap = hours.some((_, i) => i && !adjacent(hours, i));
  el.planner.setAttribute('aria-label', day.date + ' 分时预报 · ' + timezone);
  el.planStale.hidden = !ui.stale;
  el.planUnit.textContent = '°' + ui.unit;
  el.planHint.textContent = !last ? '仅 1 个时刻' : (gap ? '有断档 · ' : '拖动查看 · ') + hours.length + ' 个时刻';
  slider.max = last;
  slider.disabled = !last;
  let previousSky;
  const reading = (n, suffix) => n == null ? '—' : Math.round(n) + suffix;
  const markOuting = outingFilter(el, hours, day.date, timezone, validAt, ui, choose);

  function choose(i) {
    if (i < 0 || i > last) return;
    const sample = hours[i];
    ui.opened.sample = sample.validAt;
    const { icon, label } = condition(sample.code, sample.isDay);
    const sky = icon + '/' + sample.isDay;
    if (previousSky !== sky) {
      el.planSky.dataset.night = sample.isDay === false;
      paintScene(el.planScene, icon, sample.isDay);
      previousSky = sky;
    }
    el.planTime.dateTime = new Date(sample.validAt).toISOString();
    el.planTime.textContent = labels[i];
    el.planWeather.textContent = label;
    el.planTemp.textContent = temp(sample.temp);
    el.planFeels.textContent = temp(sample.feels);
    const wind = windReading(sample);
    el.planWind.textContent = wind.speed;
    el.planDirection.textContent = wind.label;
    el.planHumidity.textContent = reading(sample.humidity, '%');
    el.planRain.textContent = reading(sample.probability, '%');
    el.planInterval.textContent = intervals[i];
    el.planCursor.style.left = position(i, hours.length) + '%';
    const point = el.planCursor.firstElementChild;
    point.hidden = sample.temp == null;
    if (!point.hidden) point.style.top = height(sample.temp) + '%';
    const reachedEdge = (i === 0 && document.activeElement === prev) || (i === last && document.activeElement === next);
    prev.disabled = i === 0;
    next.disabled = i === last;
    if (reachedEdge) slider.focus({preventScroll: true});
    slider.value = i;
    markOuting(i);
    const description = [
      day.date, labels[i], label, '气温 ' + el.planTemp.textContent + (sample.temp == null ? '' : ui.unit),
      '体感 ' + el.planFeels.textContent, '风速 ' + el.planWind.textContent, '风向 ' + wind.label, '湿度 ' + el.planHumidity.textContent,
      intervals[i] + ' 降水概率 ' + el.planRain.textContent,
    ].join('，');
    slider.setAttribute('aria-valuetext', description);
    if (document.activeElement !== slider) el.planStatus.textContent = description;
  }
  slider.oninput = () => choose(slider.valueAsNumber);
  prev.onclick = () => choose(slider.valueAsNumber - 1);
  next.onclick = () => choose(slider.valueAsNumber + 1);
  function close() {
    row.click();
    row.focus();
  }
  el.closePlan.onclick = close;
  el.planner.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };
  const saved = hours.findIndex(h => h.validAt === ui.opened.sample);
  const noon = hours.findIndex(h => h.time.slice(11) >= '12:00');
  choose(saved >= 0 ? saved : noon >= 0 ? noon : last);
  return part;
}
