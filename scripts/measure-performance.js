// Measures load time, main-thread long tasks, playback frame rate and JS heap for large
// trajectories in the production build. Results and method: docs/performance.md.
//
//   node scripts/generate-perf-trajectory.js            # perf-data/trajectory-100000.csv
//   BASE_PATH=/flight-trajectory-viewer/ npm run build
//   BASE_PATH=/flight-trajectory-viewer/ npm run preview -- --port 4173 --strictPort
//   node scripts/measure-performance.js --renderer swiftshader perf-data/trajectory-100000.csv
//
// --renderer swiftshader: headless Chromium with software WebGL (what CI runners have).
// --renderer gpu:         installed Chrome, headed, on the machine's GPU.

import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:4173/flight-trajectory-viewer/' },
    renderer: { type: 'string', default: 'swiftshader' },
    runs: { type: 'string', default: '3' },
    seconds: { type: 'string', default: '5' },
  },
});
const runs = Number(values.runs);
const playSeconds = Number(values.seconds);
const gpu = values.renderer === 'gpu';

const browser = await chromium.launch({
  ...(gpu ? { channel: 'chrome', headless: false } : { headless: true }),
  args: [
    '--js-flags=--expose-gc',
    '--enable-precise-memory-info',
    ...(gpu ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
  ],
});

/** Records every long task (main-thread work over 50 ms) from page start. */
function observeLongTasks() {
  window.__longTasks = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.__longTasks.push({ start: entry.startTime, duration: entry.duration });
    }
  }).observe({ type: 'longtask', buffered: true });
}

async function longTasksBetween(page, from, to) {
  const tasks = await page.evaluate(
    ([a, b]) => window.__longTasks.filter((t) => t.start >= a && t.start <= b),
    [from, to],
  );
  const durations = tasks.map((t) => t.duration);
  return {
    count: durations.length,
    totalMs: Math.round(durations.reduce((sum, d) => sum + d, 0)),
    maxMs: Math.round(Math.max(0, ...durations)),
  };
}

async function heapMb(page) {
  return page.evaluate(() => {
    window.gc?.();
    return Math.round((performance.memory.usedJSHeapSize / 2 ** 20) * 10) / 10;
  });
}

/** Counts animation frames while playing; returns fps and the 95th-percentile frame time. */
async function measurePlayback(page) {
  // Chrome's own counter of main-thread task time, to show headroom when fps hits the display cap.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const taskSeconds = async () =>
    (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
  await page.getByRole('button', { name: 'Play' }).click();
  await page.waitForTimeout(500); // let playback settle
  const busyFrom = await taskSeconds();
  const from = await page.evaluate(() => performance.now());
  const frames = await page.evaluate(
    (ms) =>
      new Promise((done) => {
        const deltas = [];
        let last = performance.now();
        const end = last + ms;
        const tick = (now) => {
          deltas.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(tick);
          else done(deltas);
        };
        requestAnimationFrame(tick);
      }),
    playSeconds * 1000,
  );
  const to = await page.evaluate(() => performance.now());
  const busy = (await taskSeconds()) - busyFrom;
  await page.getByRole('button', { name: 'Pause' }).click();
  const sorted = [...frames].sort((a, b) => a - b);
  const total = frames.reduce((sum, d) => sum + d, 0);
  return {
    fps: Math.round((frames.length / total) * 1000 * 10) / 10,
    p95FrameMs: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
    mainThreadBusyPct: Math.round((busy / ((to - from) / 1000)) * 1000) / 10,
    mainThreadMsPerFrame: Math.round(((busy * 1000) / frames.length) * 10) / 10,
    longTasks: await longTasksBetween(page, from, to),
  };
}

async function openViewer() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(observeLongTasks);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(values.url);
  await page.locator('.cesium-widget canvas').waitFor();
  await page.locator('.chart-cursor').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(1000);
  return { page, errors };
}

async function measureFile(file) {
  const { page, errors } = await openViewer();
  const heapBefore = await heapMb(page);
  const from = await page.evaluate(() => performance.now());
  await page.getByLabel('Trajectory file').setInputFiles(file);
  // Loaded = the summary names the new file and the dashboard has drawn its charts.
  const to = await page.waitForFunction(
    () => {
      const summary = document.querySelector('.trajectory-summary')?.textContent ?? '';
      const computing = document.querySelector('.dashboard-empty[role="status"]');
      const drawn = document.querySelectorAll('.chart-cursor').length > 0;
      return summary.includes('Performance survey') && !computing && drawn && performance.now();
    },
    undefined,
    { polling: 'raf', timeout: 120_000 },
  );
  const loadMs = Math.round((await to.jsonValue()) - from);
  await page.waitForTimeout(1000);
  const result = {
    loadMs,
    loadLongTasks: await longTasksBetween(page, from, from + loadMs),
    heapMb: await heapMb(page),
    heapBeforeMb: heapBefore,
    playback: await measurePlayback(page),
    errors,
  };
  await page.close();
  return result;
}

async function measureBaseline() {
  const { page, errors } = await openViewer();
  const result = { heapMb: await heapMb(page), playback: await measurePlayback(page), errors };
  await page.close();
  return result;
}

const renderer = await (async () => {
  const page = await browser.newPage();
  const name = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  await page.close();
  return name;
})();

const report = { renderer, browser: browser.version(), runs, playSeconds, cases: {} };
const all = [['default sample', null], ...positionals.map((f) => [f, resolve(f)])];
for (const [label, file] of all) {
  report.cases[label] = [];
  for (let i = 0; i < runs; i++) {
    report.cases[label].push(file ? await measureFile(file) : await measureBaseline());
  }
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
