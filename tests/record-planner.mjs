// Run with the same HTTP entry and Chromium as tests/screenshots.mjs.
// Requires ffmpeg with libx264. The badge and touch indicator exist only here.
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { mockWeather } from './fixtures.js';

const url = new URL(process.env.WEATHER_URL || 'http://127.0.0.1:3957/');
const wind = process.argv.includes('--wind');
const output = process.env.WEATHER_VIDEO || (wind ? 'wind-demo.mp4' : 'plan-demo.mp4');
const viewport = { width: 390, height: 844 };
const frames = [];
const fps = 24;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let duration;
try {
  const page = await browser.newPage({
    viewport, locale: 'zh-CN', timezoneId: 'America/Los_Angeles',
    hasTouch: true, isMobile: true, serviceWorkers: 'block',
  });
  // Later fixture routes win. Even a changed API URL cannot escape to the network.
  await page.route('**/*', route => new URL(route.request().url()).origin === url.origin
    ? route.continue() : route.abort());
  await mockWeather(page);
  const weather = [];
  page.on('request', request => {
    const api = new URL(request.url());
    if (api.hostname.endsWith('.open-meteo.com')) weather.push(api.pathname);
  });
  await page.goto(url.href);
  await expect(page.locator('#city')).toHaveText('北京');
  await page.evaluate(() => {
    const badge = document.createElement('div');
    badge.textContent = '测试数据 · 非实时';
    badge.style.cssText = 'position:fixed;inset:0 0 auto;z-index:9999;background:#ffe9a9;color:#533400;text-align:center;font:600 14px/28px sans-serif;letter-spacing:1px;pointer-events:none';
    document.body.style.paddingTop = '28px';
    const finger = document.createElement('div');
    finger.style.cssText = 'position:fixed;width:28px;height:28px;translate:-50% -50%;border-radius:50%;border:2px solid white;box-shadow:0 0 0 2px #08657591;background:#00a7ba40;pointer-events:none;z-index:9998;opacity:0;transition:opacity .2s';
    document.body.append(badge, finger);
    const follow = event => {
      const touch = event.touches[0];
      if (!touch) return void (finger.style.opacity = '0');
      finger.style.left = touch.clientX + 'px';
      finger.style.top = touch.clientY + 'px';
      finger.style.opacity = '1';
    };
    for (const event of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      document.addEventListener(event, follow, { passive: true });
    }
  });
  const cdp = await page.context().newCDPSession(page);
  async function swipe(x, y, dx, dy, steps, delay) {
    for (let i = 0; i <= steps; i++) {
      const t = (1 - Math.cos(Math.PI * i / steps)) / 2;
      await cdp.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x + t * dx, y: y + t * dy }],
      });
      await pause(delay);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  await page.screencast.start({
    size: viewport, quality: 94, fps,
    onFrame: ({ data }) => { frames.push({ data, at: performance.now() }); },
  });
  await pause(850);
  if (wind) {
    const top = (await page.locator('.hours').boundingBox()).y;
    await swipe(9, 725, 0, 46 - top, 26, 26);
    await pause(700);
    const range = page.locator('#windRange');
    await expect(range).toBeInViewport({ratio:0.99});
    const box = await range.boundingBox();
    const x = index => box.x + 12 + (box.width - 24) * index / 24;
    const y = box.y + box.height / 2;
    await swipe(x(0), y, x(5) - x(0), 0, 22, 75);
    await expect(range).toHaveValue('5');
    await expect(page.locator('#windDirection')).toHaveText('北风 18°');
    await pause(1050);
    await swipe(x(5), y, x(12) - x(5), 0, 25, 78);
    await expect(range).toHaveValue('12');
    await expect(page.locator('#windTime')).toHaveText('06/19 01:00');
    await expect(page.locator('#hourly button').nth(11)).toHaveAttribute('aria-pressed','true');
    await pause(1450);
    await page.locator('#clearHour').tap();
    await expect(range).toHaveValue('0');
    await expect(page.locator('#windDirection')).toHaveText('西北风 315°');
    expect(weather).toEqual(['/v1/forecast']);
  } else {
    await page.locator('#cityInput').tap();
    await page.keyboard.insertText('朝阳');
    await pause(600);
    await page.getByRole('button', { name: '查询' }).tap();
    await pause(900);
    await page.locator('#matches button').first().tap();
    await expect(page.locator('#region')).toContainText('辽宁省');
    await pause(950);
    await swipe(180, 730, 0, -610, 18, 22);
    await pause(650);
    const tomorrow = page.locator('#daily > ol > li').nth(1).locator(':scope > button');
    await tomorrow.tap();
    const range = page.locator('#planRange');
    await expect(range).toHaveAttribute('max', '23');
    await pause(650);
    const top = (await tomorrow.boundingBox()).y;
    if (top > 170) await swipe(9, 680, 0, 115 - top, 12, 23);
    await pause(750);
    await expect(range).toBeInViewport({ ratio: 0.99 });
    const box = await range.boundingBox();
    const x = hour => box.x + 12 + (box.width - 24) * hour / 23;
    const start = x(Number(await range.inputValue()));
    await swipe(start, box.y + box.height / 2, x(21) - start, 0, 28, 65);
    await expect(range).toHaveValue('21');
    await expect(page.locator('#planTime')).toContainText('21:00');
    await expect(page.locator('#planInterval')).toContainText('20:00');
    await pause(1950);
    await page.locator('#closePlan').tap();
    await expect(tomorrow).toBeFocused();
    await expect(tomorrow).toHaveAttribute('aria-expanded', 'false');
    expect(weather).toEqual(['/v1/forecast', '/v1/search', '/v1/forecast']);
  }
  await pause(900);
  await page.screencast.stop();
  expect(frames.length).toBeGreaterThan(24);
  duration = performance.now() - frames[0].at;
} finally {
  await browser.close();
}

// Sample only recorded browser frames, preserving their relative timing.
// Normalizing the clip to 13 seconds keeps slow CI computers reproducible.
function* video() {
  let index = 0;
  const count = 13 * fps;
  for (let i = 0; i < count; i++) {
    const at = frames[0].at + duration * i / count;
    while (frames[index + 1]?.at <= at) index++;
    yield frames[index].data;
  }
}
const encoder = spawn('ffmpeg', [
  '-hide_banner', '-loglevel', 'error', '-n', '-f', 'image2pipe', '-framerate', String(fps),
  '-vcodec', 'mjpeg', '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-threads', '2',
  '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
], { stdio: ['pipe', 'ignore', 'inherit'] });
const [[code]] = await Promise.all([once(encoder, 'close'), pipeline(video(), encoder.stdin)]);
if (code !== 0) throw new Error('ffmpeg exited with ' + code);
console.log(`Recorded ${frames.length} frames in ${Math.round(duration)} ms, saved 13 s to ${output}`);
