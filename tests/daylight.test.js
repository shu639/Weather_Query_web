import test from 'node:test';
import assert from 'node:assert/strict';
import { daylightAt, formatDuration, solarInterval } from '../day1_weather/daylight.js';

const t = Date.parse('2026-06-18T00:00:00Z') / 1000;
const hours = n => n * 3600000;
const cycle = (date, start, end) => ({date, riseAt: start == null ? null : hours(start), setAt: hours(end)});

test('recognizes only the two documented polar patterns, never invents a missing event', () => {
  assert.equal(solarInterval(t, t, t).polar, 'night');
  assert.equal(solarInterval(t, t, t + 86400).polar, 'day');
  for (const [a, b] of [[t+90, t+90], [t+50, t+5], [null, null], [0, 0], [t+2, t+90000]]) {
    assert.deepEqual(solarInterval(t, a, b), {riseAt: null, setAt: null, polar: null});
  }
  assert.deepEqual(solarInterval(t, null, t+10), {riseAt: null, setAt: (t+10)*1000, polar: null});
  assert.equal(solarInterval(t, t-1800, t+50000).riseAt, (t-1800)*1000);
});

test('duration and progress use absolute instants through daylight saving, excluding the sunset', () => {
  const cycle = {
    date: '2026-03-08',
    riseAt: Date.parse('2026-03-08T01:30:00-05:00'),
    setAt: Date.parse('2026-03-08T07:30:00-04:00'),
  };
  const at = ms => daylightAt([cycle], cycle.date, ms);
  assert.equal(at(cycle.riseAt - 1).phase, 'before');
  assert.equal(at(cycle.riseAt).progress, 0);
  const mid = at(Date.parse('2026-03-08T05:00:00-04:00'));
  assert.equal(mid.duration, hours(5));
  assert.equal(mid.progress, 0.5);
  assert.equal(mid.remaining, hours(2.5));
  assert.equal(at(cycle.setAt).phase, 'after');
  assert.equal(at(cycle.setAt).remaining, null);
});

test('uses the interval spanning midnight and avoids guessing when the next sunrise is unknown', () => {
  const days = [cycle('a', 3, 25.5), cycle('b', 28, 47), cycle('c', null, 71)];
  const state = daylightAt(days, 'b', hours(24.5));
  assert.equal(state.phase, 'day');
  assert.equal(state.cycle.date, 'a');
  assert.equal(state.remaining, hours(1));
  assert.equal(daylightAt(days, 'b', hours(26)).remaining, hours(2));
  assert.equal(daylightAt(days, 'b', hours(47.5)).remaining, null);
  assert.equal(daylightAt(days, 'c', hours(51)).phase, 'unknown');
  assert.equal(daylightAt(days, 'd', hours(77)).phase, 'unknown');
});

test('duration labels handle short intervals, whole hours and rounding to the next hour', () => {
  assert.equal(formatDuration(29000), '不到 1 分');
  assert.equal(formatDuration(60000), '1 分');
  assert.equal(formatDuration(hours(1) - 12000), '1 小时');
  assert.equal(formatDuration(hours(6.25)), '6 小时 15 分');
});
