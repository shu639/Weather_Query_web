// Each point is an actual forecast sample. Share a scale between any series
// being compared. Gaps in time or temperature always break the line.
export const adjacent = (samples, i) => i > 0 && samples[i].validAt - samples[i - 1].validAt === 3600000;
export const position = (i, count) => count === 1 ? 50 : 100 * i / (count - 1);

export function temperatureScale(samples, top, bottom) {
  const values = samples.map(s => s.temp).filter(Number.isFinite);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return n => min === max ? (top + bottom) / 2 : bottom - (n - min) / (max - min) * (bottom - top);
}

export function temperatureLine(plot, samples, height) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  const line = document.createElementNS(svg.namespaceURI, 'path');
  let path = '';
  samples.forEach(({temp}, i) => {
    if (temp == null) return;
    const x = position(i, samples.length);
    const joined = adjacent(samples, i) && samples[i - 1].temp != null;
    path += (joined ? 'L' : 'M') + x + ' ' + height(temp);
    const dot = document.createElement('i');
    dot.style.left = x + '%';
    dot.style.top = height(temp) + '%';
    plot.append(dot);
  });
  line.setAttribute('d', path);
  svg.append(line);
  plot.prepend(svg);
}
