// Match instants, never labels, positions, or nearest samples. The two sites
// may use different hourly grids or report different amounts of missing data.
export function commonHours(left, right, now) {
  const index = new Map(right.map(sample => [sample.validAt, sample]));
  const matches = [];
  for (const sample of left) {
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
