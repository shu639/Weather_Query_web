import test from 'node:test';
import assert from 'node:assert/strict';
import { dayComparison, difference, rangeScale } from '../day1_weather/temperature.js';

test('temperature intervals are rounded after conversion, including frost and crossings of zero', () => {
  const today = {min: -2.4, max: 4.8};
  const tomorrow = {min: -4.5, max: 8.8};
  assert.deepEqual(dayComparison(tomorrow, today, 'C'), {high: 4, low: -2.1, span: 13.3});
  assert.deepEqual(dayComparison(tomorrow, today, 'F'), {high: 7.2, low: -3.8, span: 23.9});
  assert.equal(difference(0, -1, 'F'), 1.8);
  assert.equal(difference(0.1, 0.1, 'F'), 0);
});

test('missing endpoints do not suppress independently valid differences or become zero', () => {
  const selected = {min: null, max: 0};
  assert.deepEqual(dayComparison(selected, {min: -1, max: 2}, 'C'), {high: -2, low: null, span: null});
  assert.deepEqual(dayComparison({min: 0, max: 0}, null, 'C'), {high: null, low: null, span: 0});
  assert.deepEqual(dayComparison({min: 6, max: 2}, selected, 'F'), {high: null, low: null, span: null});
});

test('all bars share one scale, excluding absent or inverted ranges', () => {
  const scale = rangeScale([{min: -5, max: 9}, {min: 0, max: 15}, {min: null, max: 99}, {min: 100, max: 5}]);
  assert.deepEqual([-5, 0, 15].map(scale), [0, 25, 100]);
  assert.equal(rangeScale([{min: 5, max: 5}])(5), 50);
});
