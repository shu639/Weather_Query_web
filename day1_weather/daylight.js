const day = 86400;

// Compare the service's polar markers to its raw daily boundary in seconds,
// before formatting anything as a civil time. All internal instants are ms.
export function solarInterval(midnight, rise, set) {
  const empty = { riseAt: null, setAt: null, polar: null };
  if (rise === midnight && (set === rise || set === rise + day)) {
    return { ...empty, polar: set === rise ? 'night' : 'day' };
  }
  // A sunset can be after the next midnight or a sunrise on the previous date.
  const instant = t => Number.isInteger(t) && t >= midnight - day && t < midnight + 2 * day
    ? t * 1000 : null;
  const riseAt = instant(rise);
  const setAt = instant(set);
  if (riseAt != null && setAt != null && (setAt <= riseAt || setAt - riseAt >= day * 1000)) return empty;
  return { riseAt, setAt, polar: null };
}

const complete = d => d?.riseAt != null && d.setAt != null;

// The local calendar date selects the day's endpoints. An adjacent interval
// can still contain this instant, e.g. a midnight outing before a 01:40 sunset.
export function daylightAt(days, date, at) {
  const index = days.findIndex(d => d.date === date);
  const today = days[index];
  const unknown = { phase: 'unknown', cycle: today };
  if (!today || !Number.isFinite(at)) return unknown;
  if (today.polar) return { phase: 'polar-' + today.polar, cycle: today };
  const next = days[index + 1];
  const active = [today, days[index - 1], next].find(d => complete(d) && at >= d.riseAt && at < d.setAt);
  const cycle = active ?? today;
  if (!complete(cycle)) return unknown;
  const duration = cycle.setAt - cycle.riseAt;
  if (active) {
    return {
      phase: 'day', cycle, duration, progress: (at - cycle.riseAt) / duration,
      remaining: cycle.setAt - at,
    };
  }
  const before = at < today.riseAt;
  const sunrise = before ? today.riseAt : next?.riseAt;
  return {
    phase: before ? 'before' : 'after', cycle, duration,
    remaining: sunrise > at && sunrise - at <= day * 1000 ? sunrise - at : null,
  };
}

export function formatDuration(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return '不到 1 分';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && hours + ' 小时', rest && rest + ' 分'].filter(Boolean).join(' ');
}
