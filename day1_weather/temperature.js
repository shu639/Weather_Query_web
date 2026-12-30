// Daily endpoints come from the same location and the same fixed-offset day
// boundaries. Convert intervals without the 32° offset used for absolute °F.
export function difference(n, reference, unit) {
  if (!Number.isFinite(n) || !Number.isFinite(reference)) return null;
  const delta = (n - reference) * (unit === 'F' ? 1.8 : 1);
  return Math.sign(delta) * Math.round(Math.abs(delta) * 10 + 1e-9) / 10 || 0;
}

export function dayComparison(day, reference, unit) {
  const valid = d => d && (d.max == null || d.min == null || d.min <= d.max);
  const comparable = valid(day) && valid(reference);
  return {
    high: comparable ? difference(day.max, reference.max, unit) : null,
    low: comparable ? difference(day.min, reference.min, unit) : null,
    span: valid(day) ? difference(day.max, day.min, unit) : null,
  };
}

export function rangeScale(days) {
  const points = days.flatMap(d => d.min != null && d.max != null && d.min <= d.max
    ? [d.min, d.max] : []);
  const min = Math.min(...points);
  const max = Math.max(...points);
  return value => min === max ? 50 : (value - min) * 100 / (max - min);
}
