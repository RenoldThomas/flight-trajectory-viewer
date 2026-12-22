# Performance

Measured in M9 on the production build, to decide whether the globe stays on the Cesium Entity API
([ADR 0002](adr/0002-cesium-entity-api.md)) and to find what limits large files.

## Method

- **Data:** `node scripts/generate-perf-trajectory.js [samples]` writes a synthetic drone-style
  survey (climb, drifting circles with an altitude wave, descent) at 0.1 s spacing with velocity
  columns: 100,000 samples (5.8 MB, 2.8 h of flight) and 1,000,000 samples (58.9 MB). Illustrative
  data, not a simulation.
- **Build:** `BASE_PATH=/flight-trajectory-viewer/ npm run build`, served by `vite preview`.
- **Driver:** `node scripts/measure-performance.js --renderer gpu|swiftshader <files>`, a
  Playwright script; 3 runs per case, each in a fresh page, viewport 1440×900, dashboard open,
  default camera, 1× speed.
- **Renderers:**
  - **GPU:** installed Chrome 159, headed, ANGLE on Metal, Apple M5, 120 Hz display.
  - **Software:** Playwright's headless Chromium 161 with SwiftShader (no GPU), which is what CI
    runners have.
- **Metrics:**
  - **Load:** from handing the file to the file input until the summary shows the new trajectory and
    the dashboard has drawn its charts (checked every animation frame).
  - **Long tasks:** main-thread tasks over 50 ms (`PerformanceObserver`, type `longtask`).
  - **Playback fps and p95 frame time:** `requestAnimationFrame` intervals over 5 s of playback,
    starting 0.5 s after Play.
  - **Main thread per frame:** Chrome's `TaskDuration` metric (DevTools protocol) over the same
    5 s, divided by frames. This shows headroom when fps sits at the display's limit.
  - **JS heap:** `performance.memory.usedJSHeapSize` after a forced GC, with the trajectory loaded.

## Results

Median of 3 runs, with the range in brackets.

### GPU (Apple M5, Chrome 159, Metal)

| Trajectory      | Load to charts drawn   | Long tasks during load          | Playback fps | p95 frame | Main thread per frame | JS heap |
| --------------- | ---------------------- | ------------------------------- | ------------ | --------- | --------------------- | ------- |
| Default sample  | (startup)              | n/a                             | 120.1        | 8.7 ms    | 2.3 ms                | 26.1 MB |
| 100,000 samples | 208 ms [203–210]       | 0                               | 120.1        | 8.8 ms    | 2.2 ms                | 67.0 MB |
| 1,000,000       | 1,577 ms [1,570–1,614] | 3; longest 383 ms; total 623 ms | 120.2        | 9.3 ms    | 2.2 ms                | 390 MB  |

### Software WebGL (SwiftShader, headless Chromium 161, no GPU)

| Trajectory      | Load to charts drawn   | Long tasks during load          | Playback fps | p95 frame | Main thread per frame | JS heap  |
| --------------- | ---------------------- | ------------------------------- | ------------ | --------- | --------------------- | -------- |
| Default sample  | (startup)              | n/a                             | 14.5         | 83.4 ms   | 2.4 ms                | 28.5 MB  |
| 100,000 samples | 234 ms [230–237]       | 0                               | 4.7          | 233.4 ms  | 3.6 ms                | 69.2 MB  |
| 1,000,000       | 1,791 ms [1,777–1,809] | 4; longest 400 ms; total 794 ms | 7.3          | 150.1 ms  | 2.5 ms                | 393.5 MB |

In a software run between the fix and the code split, one of three 100k loads took 744 ms with two long
tasks (longest 366 ms); the other two were 221 and 230 ms. It did not recur in the final runs.

## What the numbers say

- **100,000 samples is comfortable.** Load is about 0.2 s with no long task, and playback holds
  120 fps with the main thread idle about three quarters of each frame. The per-frame cost is the
  same as for the default sample of the time (159 samples; since v1.0.0 the default sample is a
  358-sample simulator run).
- **1,000,000 samples works, with a visible pause on load.** After the worker finishes parsing,
  the main thread runs three long tasks (four in software WebGL), the longest about 0.4 s: Cesium
  building the scene and the dashboard computing its derived quantities, which run in separate
  tasks since M6 and M7. Playback is as smooth as for small files. The JS heap grows by about
  360 MB.
- **Without a GPU, rasterization is the limit.** In software WebGL the main thread is under 4%
  busy and frame rate follows what is on screen, not the sample count: the 1M-sample file plays
  faster (7.3 fps) than the 100k file (4.7 fps). CI checks that playback advances, not a frame rate.
- **Decision:** keep the Entity API ([ADR 0002](adr/0002-cesium-entity-api.md)).

## A per-frame cost that grew with the file (fixed)

The first GPU run on the 1M-sample file played at **46.6 fps** with the main thread **100% busy**
(21.8 ms per frame), while 100k played at 120 fps. A CPU profile of 4 s of 1M-sample playback (in
the software-WebGL browser) showed 628 ms in one function: each chart's accessible description ("from <min> to <max>") scanned the
whole series to find its range, on every React render, and the dashboard re-renders every frame to
move the cursor. Seven charts × 1M samples is 7M values per frame. The ranges are now computed once
per data set (`src/dashboard/Dashboard.tsx`), and 1M-sample playback went to 120 fps at 2.2 ms
per frame. The renderer was never the bottleneck.

## Bundle

Libraries are split into their own chunks (Rolldown `codeSplitting` groups in `vite.config.ts`),
so a redeploy that changes only app code costs returning visitors the app chunk, not CesiumJS.

| Chunk                | Minified    | gzip         |
| -------------------- | ----------- | ------------ |
| `cesium-*.js`        | 4,194.64 kB | 1,126.11 kB  |
| `vendor-*.js`        | 356.09 kB   | 113.95 kB    |
| `index-*.js` (app)   | 95.68 kB    | 33.99 kB     |
| `parse.worker-*.js`  | 97.37 kB    | not reported |
| Total JS (main page) | 4,647.39 kB | 1,274.60 kB  |

The first visit downloads about the same total as before the split (4,650.78 kB, 1,273.28 kB gzip
in M8). Lazy-loading CesiumJS would shorten time to first paint of the header and controls, but
the globe is the app's main view and nothing is usable without a trajectory on it, so it is not
done.

## Reproduce

```bash
node scripts/generate-perf-trajectory.js            # perf-data/trajectory-100000.csv
node scripts/generate-perf-trajectory.js 1000000
BASE_PATH=/flight-trajectory-viewer/ npm run build
BASE_PATH=/flight-trajectory-viewer/ npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
# in another terminal
node scripts/measure-performance.js --renderer gpu perf-data/trajectory-100000.csv perf-data/trajectory-1000000.csv
node scripts/measure-performance.js --renderer swiftshader perf-data/trajectory-100000.csv
```

`--renderer gpu` needs Google Chrome installed and opens a browser window; `swiftshader` uses
Playwright's Chromium (`npx playwright install chromium`).
