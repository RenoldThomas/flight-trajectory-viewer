# Flight Trajectory Viewer

[![CI](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml)

A TypeScript + React app for replaying flight trajectories of generic vehicles (sounding rocket,
glider, drone-style) on a 3D CesiumJS globe, plus a Python point-mass simulation service you can
run from the app, in one request or streamed live over a WebSocket, an engineering dashboard
with charts synced to playback, and a minimal macOS desktop build (Electron).

**Live demo:** <https://renoldthomas.github.io/flight-trajectory-viewer/>

![Sounding-rocket sample replaying at 25×, switching from the free camera to the chase camera](docs/images/demo.gif)

<sub>Recorded from the production build in headless Chrome with software WebGL rendering, so the
GIF's frame rate is not representative of a real GPU.</sub>

> **Status:** early development (M10: comparison and ensembles). Trajectories load from bundled
> samples, your own CSV/JSON files, or the local simulation service, and replay on the globe with
> charts, in the browser or a macOS app.

## What works today

- **3D globe** (CesiumJS) in React, created and destroyed cleanly under React StrictMode; Cesium
  ion imagery and terrain with a token, OpenStreetMap imagery without one; render-on-demand
- **Trajectory playback:** play/pause, restart, timeline scrubber, 0.25×–100× speed, mission
  elapsed time and UTC readout, driven by the Cesium clock and kept in sync with React state
- **On the globe:** full path, trailing path behind the vehicle, ground track, and a vertical
  drop line from the vehicle to the ellipsoid surface
- **Camera modes:** free, follow (Cesium entity tracking), and chase (behind the vehicle along its
  horizontal velocity)
- **Loading:** three bundled synthetic samples, an Open-file button, and drag-and-drop; files are
  validated and rejected files show every problem with its line and column; files are read and
  parsed in a Web Worker (up to 100 MB and 1,000,000 samples) and the samples come back as a
  transferred `Float64Array`
- **Simulation from the app:** a scenario form with units (SI or imperial) and per-field limits,
  validated before sending; the service's own validation errors land on the same fields. **Run**
  loads the result for playback; **Run live** draws the path as it streams, with connection state,
  reconnect with jittered exponential backoff, and a connect timeout
  ([how it works](docs/simulation.md#from-the-web-app))
- **Engineering dashboard:** altitude, ground range, speed, Mach, flight-path angle, dynamic
  pressure and acceleration against mission time, with the playback cursor, event markers
  (the simulator's, or apogee and max q read off the data), click to seek, a telemetry readout,
  SI/imperial units, and CSV export that loads back into the app. Derived quantities are checked
  against the simulator ([definitions and accuracy](docs/dashboard.md))
- **macOS desktop app** (Electron, Apple silicon): the same app with a native open dialog
  (button and ⌘O), sandboxed renderer with context isolation, a narrow preload bridge over
  `invoke`/`handle` IPC, served from a custom `app://` scheme with a Content-Security-Policy, and
  security fuses flipped. Unsigned (ad-hoc), not notarized
  ([security, checks, and Gatekeeper](docs/desktop.md))
- **Comparison:** keep up to three trajectories on the globe next to the loaded one, each named
  and in its own color, with a table of apogee, ground range and flight time and their differences
  from the loaded trajectory ([how it works](docs/compare.md))
- **Ensembles:** fly a scenario up to 200 times with random changes to drag, thrust and wind (seeded,
  so repeatable), draw every run, and get the spread of apogee, ground range, flight time and max
  dynamic pressure (nominal, median, 5th–95th percentile, SD); a sensitivity view of a generic
  vehicle ([model and measured sensitivities](docs/simulation.md#ensembles))
- **Quality checks:** coverage thresholds of 80% per library module (web and Python), Playwright
  end-to-end tests on the production build (load a sample and play it, keyboard-only playback,
  scrubbing and event seeking, and an axe WCAG 2.2 AA scan of the viewer and the scenario panel),
  and error boundaries so a failing globe, dashboard or simulation panel leaves the rest of the app
  working
- **Performance, measured:** a 100,000-sample trajectory loads in about 0.2 s and plays at the
  display's 120 fps on an Apple M5; 1,000,000 samples also plays at 120 fps after a 1.6 s load
  ([method and numbers](docs/performance.md)). Design decisions are recorded as
  [ADRs](docs/adr/README.md)
- **Coordinate-frame library** (pure TypeScript, no Cesium dependency): WGS84 geodetic ↔ ECEF ↔
  ENU/NED, velocity rotation, great-circle range and bearing, unit conversions; tested with
  reference points, random round trips (< 1 mm), and cross-checks against CesiumJS
  ([frames and accuracy](docs/coordinate-frames.md))
- **Launch-site readout:** live East/North/Up position, ground range, bearing, and height
  relative to the first sample
- **Simulation service** (`sim/`, Python, FastAPI): 3-DOF point mass with RK4, inverse-square
  gravity, 1976 standard atmosphere, Mach-dependent drag, thrust with mass depletion, constant
  wind; `POST /simulate`, `POST /ensemble`, `WS /stream`, `GET /health`; verified against the Kepler closed form, an
  energy-conservation check, RK4 order, and a golden file
  ([model and API](docs/simulation.md))
- **Shared test vectors:** one CesiumJS-generated file checks both the TypeScript and Python
  coordinate code
- **Data model:** zod-validated trajectories with explicit unit suffixes (`alt_ft`, `ve_kn`, …)
  converted to SI, and heights above the WGS84 ellipsoid
  ([format spec](docs/trajectory-format.md))

## Quickstart

Requires Node 24 (see `.nvmrc`).

```bash
git clone https://github.com/RenoldThomas/flight-trajectory-viewer.git
cd flight-trajectory-viewer
npm ci
npm run dev
```

### Optional: Cesium ion token

Without a token the globe uses OpenStreetMap tiles and no terrain. For satellite imagery and
terrain, create a free token at <https://ion.cesium.com/tokens>, then:

```bash
cp .env.example .env.local   # .env.local is git-ignored
# edit .env.local and set VITE_CESIUM_ION_TOKEN=<your token>
```

`VITE_` variables are embedded in the browser bundle, so treat the token as public: in the ion
dashboard, limit it to the default read scopes and restrict its allowed URLs.

### Optional: simulation service

Requires Python 3.12 or newer. See [docs/simulation.md](docs/simulation.md).

```bash
cd sim
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn flightsim.api:app --reload --port 8000   # API docs at /docs
```

Then open the app with `npm run dev` and click **Simulate…**. To use another address, set
`VITE_SIM_API_URL` in `.env.local`. The hosted demo has not been tested against a local service:
whether an HTTPS page may call `http://localhost` depends on the browser.

### Optional: macOS desktop app

```bash
npm run desktop    # build and run it from the repo
npm run dist:mac   # package release/*.dmg and *.zip (Apple silicon)
```

Builds attached to [GitHub Releases](https://github.com/RenoldThomas/flight-trajectory-viewer/releases)
are unsigned: macOS will refuse to open them until you allow it in System Settings ▸ Privacy &
Security. See [docs/desktop.md](docs/desktop.md#unsigned-app-and-gatekeeper) before you do.

## Deployment

Every push to `main` runs [`deploy.yml`](.github/workflows/deploy.yml): tests, a production build
with `BASE_PATH=/flight-trajectory-viewer/`, and a GitHub Pages deployment. The optional repository
secret `VITE_CESIUM_ION_TOKEN` switches the demo from OpenStreetMap to Cesium ion imagery.

## Scripts

| Command                | What it does                                            |
| ---------------------- | ------------------------------------------------------- |
| `npm run dev`          | Start the Vite dev server                               |
| `npm run build`        | Typecheck and build to `dist/`                          |
| `npm test`             | Run unit tests (Vitest)                                 |
| `npm run coverage`     | Unit tests with coverage and per-module thresholds      |
| `npm run e2e`          | Build, serve, and run the Playwright tests              |
| `npm run perf:data`    | Generate a large trajectory for `docs/performance.md`   |
| `npm run lint`         | ESLint with type-aware rules                            |
| `npm run typecheck`    | TypeScript project build, no emit                       |
| `npm run format:check` | Prettier check                                          |
| `npm run test-vectors` | Regenerate shared coordinate test vectors with CesiumJS |
| `npm run desktop`      | Build the desktop app and run it with Electron          |
| `npm run dist:mac`     | Package the macOS app into `release/`                   |

`npm run e2e` needs Playwright's Chromium once: `npx playwright install chromium`.

## Measured numbers

| Metric                                                                   | Value                          | Measured at |
| ------------------------------------------------------------------------ | ------------------------------ | ----------- |
| Unit tests, web (Vitest)                                                 | 452 (45 files)                 | M10         |
| End-to-end tests (Playwright: smoke, keyboard, axe)                      | 5 (3 files)                    | M10         |
| Coverage, web (statements / branches, all measured files)                | 95.5% / 84.8%                  | M10         |
| Coverage, simulation service (statements and branches)                   | 97.3%                          | M10         |
| axe WCAG 2.2 AA violations (viewer, scenario panel, compare panel)       | 0                              | M10         |
| Integration tests, web client vs real service                            | 5 (CI job `integration`)       | M10         |
| Unit tests, simulation service (pytest)                                  | 94 (9 files)                   | M10         |
| Production JS, main page (minified)                                      | 4,664.35 kB (1,279.30 kB gzip) | M10         |
| … of which app code, the only chunk an app-only redeploy changes         | 109.75 kB (37.79 kB gzip)      | M10         |
| Parse worker bundle (minified)                                           | 97.37 kB                       | M6          |
| Geodetic ↔ ECEF round trip, 10,000 random pts                            | < 1 mm                         | M4          |
| Spherical range vs ellipsoidal geodesic, worst                           | 0.55% (5,000 random pairs)     | M4          |
| Sim vs Kepler closed form (vacuum, 2 km/s)                               | apogee 0.003 mm, range 0.06 mm | M5          |
| Sim energy drift, no drag or thrust (dt 0.1 s)                           | 2.5e-15 relative               | M5          |
| RK4 observed convergence order                                           | 4.06–4.20                      | M5          |
| Default scenario: apogee / range / flight time                           | 124.7 km / 82.3 km / 356.7 s   | M10         |
| Default scenario run time (dt 0.02 s, Apple M5)                          | 0.59 s (5 runs, 0.586–0.590 s) | M10         |
| Default scenario: ground range change from dt 0.02 s to 0.1 s            | 0.4 m (690 m before the fix)   | M10         |
| Ensemble of the default scenario, 30 runs, through the service           | 22.1–22.5 s (3 requests)       | M10         |
| Default ensemble (drag 5%, thrust 2%, wind 2 m/s), ground range 5th–95th | 34.5–170.6 km (100 runs)       | M10         |
| 1M-sample CSV (52.3 MB), longest main-thread block: worker / main thread | 346–369 ms / 1,179–1,191 ms    | M6          |
| 1M-sample CSV, upload to loaded: worker / main thread                    | 1.32–1.40 s / 1.22–1.23 s      | M6          |
| Live run of the default scenario at 10× (356.8 s flight)                 | 35.9–36.3 s (7 runs)           | M6          |
| Dashboard vs simulator: Mach / dynamic pressure, max error               | 5.1e-6 / 0.022 Pa              | M10         |
| Dashboard vs simulator: acceleration (except at burnout)                 | within 1% + 0.05 m/s²          | M7          |
| Dashboard data for 1M samples (Node, Apple M5)                           | 276–318 ms                     | M7          |
| 1M-sample CSV with dashboard, longest main-thread block                  | 285–338 ms (5 runs)            | M7          |
| Desktop app: DMG / app bundle / app.asar (arm64)                         | 125.2 MB / 269 MB / 11.9 MB    | M8          |
| Desktop app (unpackaged): 1M-sample CSV via native dialog, to loaded     | 1.36 s (1 run)                 | M8          |
| 100k-sample trajectory, file to charts drawn (Apple M5 GPU)              | 203–210 ms, no long tasks      | M9          |
| Playback, 100k / 1M samples (Apple M5 GPU, 120 Hz display)               | 120 fps / 120 fps              | M9          |
| Main-thread time per frame during 1M-sample playback, before / after fix | 21.8 ms / 2.2 ms               | M9          |

Most of the JavaScript is CesiumJS, now in its own chunk; [docs/performance.md](docs/performance.md)
has the M9 method, both renderers (GPU and software WebGL), and the fix behind the last row.

The M6 browser numbers come from the production build in headless Chrome with software WebGL on an
Apple M5, with two runs per mode for the file loads. With the worker, a load takes slightly longer
overall but blocks the page for about a third as long; the block that remains is Cesium building
the scene for a million samples. One earlier live run lost its connection and did not recover; it
did not happen again in nine later runs, and the cause is not known.

In M7 the dashboard first computed its data in the same task as Cesium's scene build, and the
longest block on a 1M-sample load rose to 607 ms; it now runs in its own task.

## License

MIT. See [LICENSE.txt](LICENSE.txt).
