import assert from 'node:assert/strict';
import test from 'node:test';
import { outingHours } from '../day1_weather/outing.js';
import { localClock } from '../day1_weather/weather.js';

const date = '2026-11-01';
const timezone = 'America/New_York';
const hour = 3600000;
const six = Date.parse(date + 'T06:00:00-05:00');
const local = localClock(timezone);
const samples = probabilities => probabilities.map((probability, i) => {
  const validAt = six + (i + 1) * hour;
  return {validAt, time:local(validAt / 1000), probability};
});
const find = (values, now = six, limit = 30) => outingHours(samples(values), date, timezone, now, limit);
const spans = result => result.windows.map(w => [w.from, w.until, w.peak]);
const all = Array(16).fill(30);

test('maximal runs include the limit, stop at unknowns and never combine probabilities', () => {
  const result = find([0,30,26,31,22,null,0,0,undefined,12,1,40,30,25,12,3]);
  assert.deepEqual(spans(result), [['06:00','09:00',30], ['12:00','14:00',0],
    ['15:00','17:00',12], ['18:00','22:00',30]]);
  assert.ok(result.incomplete);
  assert.deepEqual(result.windows[0], {start:six, end:six+3*hour, first:0, last:2, peak:30, from:'06:00', until:'09:00'});
  assert.deepEqual(spans(find(all, six, 10)), []);
  assert.equal(find(all, six, 10).incomplete, false);
  assert.deepEqual(spans(find([0, -2, 0, 101, 0, '3', 0])), []);
});

test('calendar-day limits, a missing timestamp and an already-started hour split the window', () => {
  const data = samples([...all, 0, 0]);
  data.splice(2, 1);
  data.unshift({validAt:six, time:date+'T06:00', probability:0});
  const result = outingHours(data,date,timezone,six-2*hour,30);
  assert.deepEqual(spans(result), [['06:00','08:00',30], ['09:00','22:00',30]]);
  assert.ok(result.incomplete);
  assert.deepEqual(spans(find(all, six+1)), [['07:00','22:00',30]]);
  assert.deepEqual(spans(find(all, six+14*hour)), [['20:00','22:00',30]]);
  assert.ok(find(all, six+14*hour+1).tooLate);
  assert.ok(find(all, six+24*hour).tooLate);
  assert.ok(find([]).incomplete);
});

test('Nepal and New York use the local date of the forecast even on the US fall-back day', () => {
  const kathmandu = 'Asia/Kathmandu';
  const base = 1793470500000;
  const localTime = localClock(kathmandu);
  const data = Array.from({length:24}, (_, index) => {
    const validAt = base + index * hour;
    return {validAt, time:localTime(validAt / 1000), probability:index > 21 ? 45 : 0};
  });
  const result = outingHours(data, date, kathmandu, base + 13.5 * hour, 30);
  assert.deepEqual(spans(result), [['14:00','21:00',0]]);
  assert.equal(result.incomplete, false);
  assert.deepEqual(spans(find(all, six - 7 * hour)), [['06:00','22:00',30]]);
});
