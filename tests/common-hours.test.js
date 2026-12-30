import assert from 'node:assert/strict';
import test from 'node:test';
import { commonHours, compareClock } from '../day1_weather/common-hours.js';

const t = Date.parse('2026-11-01T05:00:00Z');
const hour = 3600000;
const samples = (...ns) => ns.map(i => ({validAt: t + i*hour}));

test('shared forecast instants keep separate repeated hours and skip holes and elapsed times', () => {
  const left = samples(0, 1, 2, 3, 4);
  const right = samples(-1, 0, 1, 3, 5);
  assert.deepEqual(commonHours(left, right, t-1), [[left[0],right[1]], [left[1],right[2]], [left[3],right[3]]]);
  assert.deepEqual(commonHours(left, right, t + hour), [[left[3],right[3]]]);
  assert.deepEqual(commonHours(left, [], t), []);
});

test('no nearest-point substitution for fractional time grids', () => {
  assert.deepEqual(commonHours(samples(0,1,2), samples(.25,1.25,2.25), t-1), []);
  assert.deepEqual(commonHours(samples(0,1,2), [{validAt:t+1}], t-1), []);
});

test('each city shows the local date and offset of a shared instant, including fall-back', () => {
  const ny = compareClock('America/New_York');
  const la = compareClock('America/Los_Angeles');
  const time = '2026-11-01T01:00';
  assert.equal(ny({time, validAt:t}), '11/01 01:00 GMT-4');
  assert.equal(ny({time, validAt:t+hour}), '11/01 01:00 GMT-5');
  assert.equal(la({time:'2026-10-31T22:00',validAt:t}), '10/31 22:00 GMT-7');
});
