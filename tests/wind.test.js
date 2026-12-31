import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAngle, windReading } from '../day1_weather/wind.js';

test('bearings are wind sources, with eight half-open sectors and no calm bearing', () => {
  for (const [direction, expected] of [[0,'北'], [22.49,'北'], [22.5,'东北'], [67.5,'东'],
    [90,'东'], [112.5,'东南'], [180,'南'], [225,'西南'], [270,'西'], [315,'西北'],
    [337.49,'西北'], [337.5,'北'], [360,'北']]) {
    assert.equal(windReading({wind:12, direction}).label, expected + '风 ' + direction % 360 + '°');
  }
  assert.deepEqual(windReading({wind:0,direction:270}), {speed:'0 km/h', label:'静风', bearing:null});
  assert.deepEqual(windReading({wind:null,direction:90}), {speed:'—', label:'—', bearing:null});
  for (const direction of [null, -1, 361, NaN, '180']) {
    assert.deepEqual(windReading({wind:0.3,direction}), {speed:'0.3 km/h', label:'—', bearing:null});
  }
  assert.equal(windReading({wind:0.01, direction:20}).speed, '<0.1 km/h');
});

test('north crossings and multiple turns move at most a half-turn at a time', () => {
  assert.equal(nextAngle(null,355),355);
  assert.equal(nextAngle(355,5),365);
  assert.equal(nextAngle(5,355),-5);
  let angle = 0;
  for (const bearing of [270,180,90,0,270,180,90,0,355,12,315,90,124,185,275,15]) {
    const next = nextAngle(angle,bearing);
    assert.ok(Math.abs(next-angle)<=180);
    assert.equal((next%360+360)%360,bearing);
    angle=next;
  }
});
