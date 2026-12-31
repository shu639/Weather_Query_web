import { localClock } from './weather.js';

const hour = 3600000;
const minutes = label => Number(label.slice(11, 13)) * 60 + Number(label.slice(14, 16));

// Input is one civil date of normalized, ordered samples. Probability belongs
// to the 3600 seconds ending at validAt. Never join across a missing hour.
export function outingHours(samples, date, timezone, now, limit) {
  const local = localClock(timezone);
  const at = local(Math.floor(now / 1000));
  const today = at.slice(0, 10);
  const earliest = today < date ? 6 : today > date ? 22 :
    Math.max(6, Math.ceil((minutes(at) + now % 60000 / 60000) / 60));
  const available = Math.max(0, 22 - earliest);
  if (available < 2) return { windows: [], tooLate: true, incomplete: false };

  const runs = [];
  let known = 0;
  samples.forEach(({validAt, time, probability}, index) => {
    const start = validAt - hour;
    if (start < now || time.slice(0, 10) !== date || minutes(time) > 22 * 60) return;
    const from = local(start / 1000);
    // Do not promise a civil time range through a clock jump or repeated hour.
    if (from.slice(0, 10) !== date || minutes(from) < 6 * 60 || minutes(time) - minutes(from) !== 60) return;
    if (!Number.isFinite(probability) || probability < 0 || probability > 100) return;
    known++;
    if (probability > limit) return;
    const last = runs.at(-1);
    if (last && last.end === start) {
      last.end = validAt;
      last.until = time.slice(11);
      last.last = index;
      last.peak = Math.max(last.peak, probability);
    } else {
      runs.push({ start, end: validAt, from: from.slice(11), until: time.slice(11),
        first: index, last: index, peak: probability });
    }
  });
  return {
    windows: runs.filter(run => run.end - run.start >= 2 * hour),
    tooLate: false, incomplete: known < available,
  };
}
