import { windReading, nextAngle } from './wind.js';
import { adjacent, position } from './hour-chart.js';

const get = id => document.getElementById(id);
let lastAngle;

function plot(report, hourLabel) {
  const { current, hourly } = report;
  const data = [current, ...hourly];
  const track = get('windBars');
  const ticks = get('windTicks');
  track.replaceChildren();
  ticks.replaceChildren();
  get('windTrend').hidden = !hourly.length || !data.some(sample => sample.wind != null);
  const max = Math.max(1, ...data.map(s => s.wind ?? 0));
  const gap = hourly.some((_, i) => i && !adjacent(hourly, i));
  const labels = new Set([0, hourly.length]);
  if (hourly.length >= 6) labels.add(Math.round(hourly.length / 2));
  if (hourly.length >= 16) {
    labels.add(Math.round(hourly.length / 4));
    labels.add(Math.round(3 * hourly.length / 4));
  }
  get('windLegend').textContent = (gap ? '有断档 · ' : '') + '罗盘标出风的来向';
  for (const [i, sample] of data.entries()) {
    const x = position(i, data.length) + '%';
    const bar = document.createElement('i');
    bar.style.left = x;
    bar.style.height = (sample.wind ?? 0) / max * 100 + '%';
    if (sample.wind == null) bar.className = 'missing';
    track.append(bar);
    if (!labels.has(i)) continue;
    const tick = document.createElement('span');
    tick.textContent = i ? hourLabel(sample, hourly) : '当前';
    tick.style.left = x;
    ticks.append(tick);
  }
}

// The wind timeline and the hourly strip have one selection. The leading
// sample is the model reading, which can be a fraction of an hour from 1.
export function renderWind(report, ui, hourLabel, onHour, previewOnly) {
  const reading = report.hourly[ui.hour] ?? report.current;
  const { speed, label, bearing } = windReading(reading);
  const clock = ui.hour < 0 ? reading.time.slice(11) : hourLabel(reading, report.hourly);
  const stamp = reading.time.slice(5, 10).replace('-', '/') + ' ' + clock;
  const slider = get('windRange');
  const rotor = get('windRotor');
  if (!previewOnly) {
    plot(report, hourLabel);
    get('windTicks').firstElementChild.textContent = ui.stale ? '模型' : '当前';
    slider.max = report.hourly.length;
    slider.oninput = () => {
      const index = slider.valueAsNumber - 1;
      if (index !== ui.hour) onHour(index, 'wind');
    };
  }
  const index = ui.hour + 1;
  slider.value = index;
  const bars = get('windBars');
  bars.querySelector('.selected')?.classList.remove('selected');
  bars.children[index].classList.add('selected');
  slider.setAttribute('aria-valuetext', [ui.stale ? '已过期' : ui.hour < 0 ? '当前' : '预报',
    stamp, label === '—' ? '风向暂缺' : label, '风速 ' + speed].join('，'));
  get('windDirection').textContent = label === '—' ? '风向 —' : label;
  get('windTime').textContent = stamp;
  get('windTime').dateTime = new Date(ui.hour < 0 ? report.validAt : reading.validAt).toISOString();
  get('windSpeed').textContent = speed;
  rotor.hidden = bearing == null;
  lastAngle = bearing == null ? null : nextAngle(lastAngle, bearing);
  if (lastAngle != null) rotor.style.transform = 'rotate(' + lastAngle + 'deg)';
  return label + '，风速 ' + speed;
}
