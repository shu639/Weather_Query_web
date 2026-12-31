// Open-Meteo cb8253f ForecastapiQuery.swift uses a whole-hour offset to
// read model values but the actual offset for display. Identical timestamps
// alone are not sufficient when either request used a fractional offset.
export function alignedGrid(report) {
  const offset = report?.utcOffsetSeconds;
  return Number.isInteger(offset) && Math.abs(offset) <= 14 * 3600 && offset % 3600 === 0;
}

// Match only exact, still-upcoming instants, even on an aligned grid.
export function commonHours(left, right, now) {
  if (!alignedGrid(left) || !alignedGrid(right)) return [];
  const index = new Map(right.hourly.map(sample => [sample.validAt, sample]));
  const matches = [];
  for (const sample of left.hourly) {
    const other = index.get(sample.validAt);
    if (other && sample.validAt > now) matches.push([sample, other]);
  }
  return matches;
}

export function compareClock(timezone) {
  const formatter = new Intl.DateTimeFormat('en', {timeZone: timezone, timeZoneName: 'shortOffset'});
  return ({ time, validAt }) => {
    const offset = formatter.formatToParts(validAt).find(part => part.type === 'timeZoneName').value;
    return time.slice(5, 10).replace('-', '/') + ' ' + time.slice(11) + ' ' + offset;
  };
}
