import assert from 'node:assert/strict';
import test from 'node:test';
import { commonHours, compareClock } from '../day1_weather/common-hours.js';

const t = Date.parse('2026-11-01T05:00:00Z');
const hour = 3600000;
const samples = (...ns) => ns.map(i => ({validAt: t + i*hour}));
const report = (hourly, utcOffsetSeconds = 0) => ({hourly, utcOffsetSeconds});

test('shared forecast instants keep separate repeated hours and skip holes and elapsed times', () => {
  const left = samples(0, 1, 2, 3, 4);
  const right = samples(-1, 0, 1, 3, 5);
  const beijing = report(left, 28800);
  const ny = report(right, -14400);
  assert.deepEqual(commonHours(beijing, ny, t-1), [[left[0],right[1]], [left[1],right[2]], [left[3],right[3]]]);
  assert.deepEqual(commonHours(beijing, ny, t + hour), [[left[3],right[3]]]);
  assert.deepEqual(commonHours(beijing, report([]), t), []);
});

test('no nearest-point substitution for fractional time grids', () => {
  assert.deepEqual(commonHours(report(samples(0,1,2)), report(samples(.25,1.25,2.25)), t-1), []);
  assert.deepEqual(commonHours(report(samples(0,1,2)), report([{validAt:t+1}]), t-1), []);
});

test('equal display instants can represent different model hours in Adelaide and St. John’s', () => {
  const validAt = 1800016200000;
  assert.equal(new Date(validAt).toISOString(), '2027-01-15T12:30:00.000Z');
  const adelaide = report([{validAt, temp: 25, time:'2027-01-15T23:00'}], 37800);
  const stJohns = report([{validAt, temp: -2, time:'2027-01-15T09:00'}], -12600);
  assert.deepEqual(commonHours(adelaide, stJohns, validAt-1), []);
  assert.deepEqual(commonHours(stJohns, adelaide, validAt-1), []);
});

test('both validated request offsets must be known multiples of one hour', () => {
  const utc = report(samples(0));
  assert.equal(commonHours(utc, report(samples(0), 50400), t-1).length, 1);
  for (const utcOffsetSeconds of [null, undefined, '0', NaN, 0.5, -12600, 20700, 54000]) {
    const other = {hourly: samples(0), utcOffsetSeconds};
    assert.deepEqual(commonHours(utc, other, t-1), []);
    assert.deepEqual(commonHours(other, utc, t-1), []);
  }
});

test('each city shows the local date and offset of a shared instant, including fall-back', () => {
  const ny = compareClock('America/New_York');
  const la = compareClock('America/Los_Angeles');
  const time = '2026-11-01T01:00';
  assert.equal(ny({time, validAt:t}), '11/01 01:00 GMT-4');
  assert.equal(ny({time, validAt:t+hour}), '11/01 01:00 GMT-5');
  assert.equal(la({time:'2026-10-31T22:00',validAt:t}), '10/31 22:00 GMT-7');
});
