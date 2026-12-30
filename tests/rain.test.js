import assert from 'node:assert/strict';
import test from 'node:test';
import { rainWindow } from '../day1_weather/weather.js';

const hour = 3600000;
function windowAt(iso, probabilities, timezone = 'Asia/Shanghai', elapsed = 0) {
  const validAt = Date.parse(iso);
  const hourly = probabilities.map((probability, i) => ({
    validAt: validAt + (i + 1) * hour, probability,
  })).filter(row => row.probability !== undefined);
  return rainWindow({validAt, hourly, timezone}, validAt + elapsed);
}

test('first peak, endpoint semantics and time window boundaries', () => {
  const start = '2026-06-18T13:00+08:00';
  const probabilities = [0, 10, 80, 80, 15, 5, 95];
  assert.deepEqual(windowAt(start, probabilities), {
    interval: '15:00–16:00', index: 2, count: 6, probability: 80,
  });
  assert.equal(windowAt(start, probabilities, undefined, hour + 11).probability, 95);
});

test('missing hours do not pull distant precipitation into the six-hour window', () => {
  const start = '2026-06-18T13:00+08:00';
  const list = [undefined, 0, null, 0, 0, undefined, 99];
  assert.deepEqual(windowAt(start, list), {
    interval: '14:00–15:00', index: 0, count: 3, probability: 0,
  });
  assert.equal(windowAt(start, [null, undefined]), null);
  assert.equal(windowAt(start, []), null);
  assert.equal(windowAt(start, [0, 0, 0, 0, 0, 0]).count, 6);
});

test('midnight, forward and backward clock changes use actual elapsed instants', () => {
  assert.equal(windowAt('2026-06-18T22:00+08:00', [1, 90]).interval, '23:00–次日 00:00');
  const newYork = 'America/New_York';
  assert.equal(windowAt('2026-03-08T00:00-05:00', [1, 91], newYork).interval,
    '01:00 GMT-5–03:00 GMT-4');
  assert.equal(windowAt('2026-11-01T00:00-04:00', [5, 81], newYork).interval,
    '01:00 GMT-4–01:00 GMT-5');
});
