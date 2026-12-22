# Flight Trajectory Viewer

[![CI](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml)

Replay flight trajectories of generic vehicles (sounding rocket, glider, drone-style) on a 3D
CesiumJS globe, with an engineering dashboard synced to playback. A Python point-mass simulator
can be run from the app, in one request, streamed live, or as an ensemble. Built with TypeScript,
React and CesiumJS; also packaged as a macOS desktop app (Electron).

**Live demo:** <https://renoldthomas.github.io/flight-trajectory-viewer/>

![The simulated sounding-rocket sample replaying at 25×: the free camera over the whole arc, then the dashboard with the follow camera](docs/images/demo.gif)

<sub>The default sample at 25×: free camera, then the dashboard and the follow camera. Recorded
from the production build in Chrome on an Apple M5 GPU; the GIF itself runs at 8 frames per
second, the app at the display's 120.</sub>

Scope: generic vehicles and point-mass dynamics, for visualization. No guidance, targeting or
accuracy modelling.

## Quickstart

Five commands, with [nvm](https://github.com/nvm-sh/nvm) (any other way to get Node 24 works too):

```bash
git clone https://github.com/RenoldThomas/flight-trajectory-viewer.git
cd flight-trajectory-viewer
nvm install    # Node 24, from .nvmrc
npm ci
npm run dev    # then open http://localhost:5173
```

The app opens with the sounding-rocket sample loaded. Press **Play**, drop your own CSV or JSON
file on the globe ([format](docs/trajectory-format.md)), or open **Dashboard** and **Compare**.

<details>
<summary><b>Optional: simulation service</b> (Python 3.12 or newer)</summary>

```bash
cd sim
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn flightsim.api:app --reload --port 8000   # API docs at /docs
```

Then click **Simulate…** in the app. To use another address, set `VITE_SIM_API_URL` in
`.env.local`. The hosted demo has not been tested against a local service: whether an HTTPS page
may call `http://localhost` depends on the browser. See [docs/simulation.md](docs/simulation.md).

</details>

<details>
<summary><b>Optional: Cesium ion imagery and terrain</b></summary>

Without a token the globe uses OpenStreetMap tiles and no terrain. For satellite imagery and
terrain, create a free token at <https://ion.cesium.com/tokens>, then:

```bash
cp .env.example .env.local   # .env.local is git-ignored
# edit .env.local and set VITE_CESIUM_ION_TOKEN=<your token>
```

`VITE_` variables are embedded in the browser bundle, so treat the token as public: in the ion
dashboard, limit it to the default read scopes and restrict its allowed URLs.

</details>

<details>
<summary><b>Optional: macOS desktop app</b> (Apple silicon)</summary>

```bash
npm run desktop    # build and run it from the repo
npm run dist:mac   # package release/*.dmg and *.zip
```

Builds attached to [GitHub Releases](https://github.com/RenoldThomas/flight-trajectory-viewer/releases)
are unsigned: macOS will refuse to open them until you allow it in System Settings ▸ Privacy &
Security. See [docs/desktop.md](docs/desktop.md#unsigned-app-and-gatekeeper) before you do.

</details>

## What it does

- **Playback on a 3D globe:** play/pause, restart, timeline scrubber, 0.25×–100× speed, mission
  elapsed time and UTC, driven by the Cesium clock. Full path, trailing path, ground track, and a
  drop line to the surface. Free, follow and chase cameras.
- **Loading:** three bundled samples (a simulated sounding rocket and two synthetic flights), an
  Open-file button, and drag-and-drop. Files are parsed in a Web Worker (up to 100 MB and 1,000,000
  samples), validated with zod, and every problem is reported with its line and column
  ([format](docs/trajectory-format.md)).
- **Engineering dashboard:** altitude, ground range, speed, Mach, flight-path angle, dynamic
  pressure and acceleration against mission time, with the playback cursor, event markers, click
  to seek, a telemetry readout, SI/imperial units, and CSV export. Derived quantities are checked
  against the simulator ([definitions and accuracy](docs/dashboard.md)).
- **Simulation from the app:** a scenario form with units and per-field limits, validated before
  sending; the service's own validation errors land on the same fields. **Run** loads the result;
  **Run live** draws the path as it streams over a WebSocket, with reconnect and backoff
  ([how it works](docs/simulation.md#from-the-web-app)).
- **Comparison:** up to three more trajectories on the globe, each named and in its own color,
  with apogee, ground range and flight time and their differences from the loaded one
  ([docs/compare.md](docs/compare.md)).
- **Ensembles:** fly a scenario up to 200 times with seeded random changes to drag, thrust and
  wind, draw every run, and get the spread (nominal, median, 5th–95th percentile, SD) of apogee,
  ground range, flight time and max dynamic pressure
  ([model and measured sensitivities](docs/simulation.md#ensembles)).
- **Simulation service** (`sim/`, Python, FastAPI): 3-DOF point mass with RK4, inverse-square
  gravity, 1976 standard atmosphere, Mach-dependent drag, thrust with mass depletion, constant
  wind; `POST /simulate`, `POST /ensemble`, `WS /stream`, `GET /health`. Verified against the
  Kepler closed form, energy conservation, RK4's convergence order, and a golden file
  ([model and API](docs/simulation.md)).
- **Coordinate-frame library** (pure TypeScript): WGS84 geodetic ↔ ECEF ↔ ENU/NED, velocity
  rotation, great-circle range and bearing, units; checked against CesiumJS and against the
  Python side through shared test vectors ([frames and accuracy](docs/coordinate-frames.md)).
- **macOS desktop app** (Electron): native open dialog (button and ⌘O), sandboxed renderer with
  context isolation, a narrow preload bridge, a custom `app://` scheme with a
  Content-Security-Policy, and Electron fuses ([security and checks](docs/desktop.md)).
- **Quality checks:** per-module coverage thresholds of 80% (web and Python), Playwright tests on
  the production build (smoke, keyboard-only use, a short window, and axe WCAG 2.2 AA scans), an
  integration job against the real service, and error boundaries so a failing globe, dashboard or
  panel leaves the rest working. Design decisions are recorded as [ADRs](docs/adr/README.md).

## Architecture

```mermaid
flowchart TB
  files[("CSV / JSON files")] --> worker
  subgraph renderer["Browser, or the Electron renderer"]
    worker["Parse worker<br/>validate (zod), pack into Float64Array"]
    stores["zustand stores<br/>playback, dashboard, simulation, compare"]
    ui["React UI<br/>controls, panels, readouts"]
    globe["CesiumJS globe<br/>Entity API, clock"]
    dash["Dashboard<br/>uPlot charts"]
    libs["geo + flight libraries<br/>WGS84 frames, USSA-1976, derived quantities"]
    client["Simulation client<br/>fetch + WebSocket, zod-checked replies"]
    worker --> stores
    ui <--> stores
    stores <--> globe
    stores --> dash
    libs --> dash
    libs --> ui
    client --> stores
  end
  subgraph sim["sim/ (Python, FastAPI)"]
    api["POST /simulate, POST /ensemble<br/>WS /stream, GET /health"]
    core["3-DOF point mass, RK4<br/>gravity, atmosphere, drag, thrust, wind"]
    api --> core
  end
  client -- "HTTP, WebSocket" --> api
  subgraph desktop["Electron main process (macOS)"]
    main["app:// scheme with CSP<br/>native open dialog"]
  end
  main -- "preload bridge (IPC)" --> ui
  vectors[("test-vectors/")] -. "same expected values" .-> libs
  vectors -. "same expected values" .-> core
```

- **Data path.** A file is read and parsed off the main thread; the worker returns the samples
  as one transferred `Float64Array`. The Cesium entities and the dashboard's derived series are
  built from that, in separate tasks so neither blocks the page for as long as both would.
- **State.** Small zustand stores, one per feature. During playback a two-way bridge keeps the
  Cesium clock and the playback store in step: the store sends play, speed and seek; the clock
  reports the time on every tick.
- **One codebase, two shells.** The desktop app loads the same production build from a custom
  `app://` scheme; only file opening goes through the preload bridge.
- **Shared test vectors** keep the TypeScript and Python implementations of the same math in
  agreement (coordinate frames, atmosphere, derived flight quantities).

Why uPlot, why the Entity API, and why the desktop app works the way it does:
[ADR 0001](docs/adr/0001-uplot-for-dashboard-charts.md),
[ADR 0002](docs/adr/0002-cesium-entity-api.md),
[ADR 0003](docs/adr/0003-electron-app-scheme-and-csp.md).

## Performance

Measured on an Apple M5 (Chrome 159, 120 Hz display), production build, median of three runs
([method and all numbers](docs/performance.md)):

| Trajectory      | File to charts drawn | Longest main-thread block | Playback |
| --------------- | -------------------- | ------------------------- | -------- |
| 100,000 samples | 208 ms               | no long task              | 120 fps  |
| 1,000,000       | 1,577 ms             | 383 ms                    | 120 fps  |

With software WebGL (SwiftShader, as on CI runners) the same files load in 234 ms and 1,791 ms
but play at 4.7 and 7.3 fps: the GPU work moves to the CPU. Most of the 4.7 MB of JavaScript is
CesiumJS, in its own chunk.

## Measured numbers

| Metric                                                                   | Value                          | Measured at |
| ------------------------------------------------------------------------ | ------------------------------ | ----------- |
| Unit tests, web (Vitest)                                                 | 453 (45 files)                 | v1.0.0      |
| End-to-end tests (Playwright: smoke, short window, keyboard, axe)        | 6 (3 files)                    | v1.0.0      |
| Coverage, web (statements / branches, all measured files)                | 95.6% / 84.8%                  | v1.0.0      |
| Coverage, simulation service (statements and branches)                   | 97.3%                          | v1.0.0      |
| axe WCAG 2.2 AA violations (viewer, scenario panel, compare panel)       | 0                              | v1.0.0      |
| Integration tests, web client vs real service                            | 5 (CI job `integration`)       | v1.0.0      |
| Unit tests, simulation service (pytest)                                  | 95 (10 files)                  | v1.0.0      |
| Production JS, main page (minified)                                      | 4,680.68 kB (1,286.45 kB gzip) | v1.0.0      |
| … of which app code, the only chunk an app-only redeploy changes         | 126.08 kB (44.94 kB gzip)      | v1.0.0      |
| Parse worker bundle (minified)                                           | 97.37 kB                       | v1.0.0      |
| Geodetic ↔ ECEF round trip, 10,000 random pts                            | < 1 mm                         | M4          |
| Spherical range vs ellipsoidal geodesic, worst                           | 0.55% (5,000 random pairs)     | M4          |
| Sim vs Kepler closed form (vacuum, 2 km/s)                               | apogee 0.003 mm, range 0.06 mm | M5          |
| Sim energy drift, no drag or thrust (dt 0.1 s)                           | 2.5e-15 relative               | M5          |
| RK4 observed convergence order                                           | 4.06–4.20                      | M5          |
| Default scenario: apogee / range / flight time                           | 124.7 km / 82.3 km / 356.7 s   | M10         |
| Default scenario: max dynamic pressure / max Mach                        | 190.8 kPa / 5.44               | v1.0.0      |
| Default scenario run time (dt 0.02 s, Apple M5)                          | 0.59 s (5 runs, 0.586–0.590 s) | M10         |
| Default scenario: ground range change from dt 0.02 s to 0.1 s            | 0.4 m (690 m before the fix)   | M10         |
| Ensemble of the default scenario, 30 runs, through the service           | 22.1–22.5 s (3 requests)       | M10         |
| Default ensemble (drag 5%, thrust 2%, wind 2 m/s), ground range 5th–95th | 34.5–170.6 km (100 runs)       | M10         |
| Live run of the default scenario at 10× (356.8 s flight)                 | 35.9–36.3 s (7 runs)           | M6          |
| 1M-sample CSV (52.3 MB), longest main-thread block: worker / main thread | 346–369 ms / 1,179–1,191 ms    | M6          |
| Dashboard vs simulator: Mach / dynamic pressure, max error               | 5.1e-6 / 0.022 Pa              | M10         |
| Dashboard vs simulator: acceleration (except at burnout)                 | within 1% + 0.05 m/s²          | M7          |
| Dashboard data for 1M samples (Node, Apple M5)                           | 276–318 ms                     | M7          |
| Main-thread time per frame during 1M-sample playback, before / after fix | 21.8 ms / 2.2 ms               | M9          |
| Desktop app: DMG / app bundle / app.asar (arm64)                         | 125.2 MB / 269 MB / 11.9 MB    | M8          |
| Desktop app (unpackaged): 1M-sample CSV via native dialog, to loaded     | 1.36 s (1 run)                 | M8          |

The app chunk grew by 16.3 kB in v1.0.0: the bundled rocket sample is now a real simulator run at
1 s steps (27.1 kB, up from 10.8 kB).

## Limitations

- **Physics is deliberately simple.** Point mass (no attitude or lift), non-rotating Earth, no
  gravity harmonics, constant thrust, constant wind, a flat ground at the launch height. Results
  are plausible, not predictive ([what is left out](docs/simulation.md#model)).
- **Dashboard assumes still air.** Files carry no wind, so Mach and dynamic pressure use the
  ground-relative speed ([assumptions](docs/dashboard.md#assumptions)).
- **Heights are above the WGS84 ellipsoid only.** No geoid, so files in mean-sea-level heights
  are not supported. Ground range is spherical: up to 0.55% off the ellipsoidal geodesic.
- **Large files pause the page.** A 1,000,000-sample file blocks the main thread for up to about
  0.4 s while Cesium builds the scene. Without a GPU, playback is a few frames per second.
- **Performance is measured on one machine** (Apple M5). Other hardware has not been measured.
- **Without a Cesium ion token** the globe has OpenStreetMap imagery and no terrain; the desktop
  build never uses a token.
- **Desktop:** macOS on Apple silicon only, unsigned (ad-hoc) and not notarized, no auto-update.
  The Content-Security-Policy allows `'unsafe-eval'`, which the Knockout bindings in CesiumJS's
  Viewer widgets need ([why](docs/desktop.md)).
- **Hosted demo + local service** is untested (mixed HTTPS and `http://localhost`).
- **Dev-only audit findings:** `npm audit` reports issues in the electron-builder toolchain, which
  is used only to package; `npm audit --omit=dev` reports none.

## Roadmap

Not built; possible next steps, in rough order:

1. Ellipsoidal geodesics (Karney) for ground range and bearing.
2. Wind that varies with altitude, and a rotating Earth (Coriolis) in the simulator.
3. Attitude playback from quaternion columns, drawn as a vehicle model instead of a point.
4. The Cesium Primitive API for files beyond 1,000,000 samples (the trigger in
   [ADR 0002](docs/adr/0002-cesium-entity-api.md)).
5. Replace CesiumJS's Viewer widgets with `CesiumWidget` and the app's own buttons, so the
   desktop Content-Security-Policy can drop `'unsafe-eval'`.
6. Signed and notarized desktop builds, and Windows and Linux packages.

## Development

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
| `npm run samples`      | Regenerate the synthetic glider and drone samples       |
| `npm run test-vectors` | Regenerate shared coordinate test vectors with CesiumJS |
| `npm run desktop`      | Build the desktop app and run it with Electron          |
| `npm run dist:mac`     | Package the macOS app into `release/`                   |

`npm run e2e` needs Playwright's Chromium once: `npx playwright install chromium`. The Python
side has its own checks (`ruff`, `mypy --strict`, `pytest`); see
[docs/simulation.md](docs/simulation.md#running-it).

Every push runs [`ci.yml`](.github/workflows/ci.yml). Pushes to `main` also run
[`deploy.yml`](.github/workflows/deploy.yml), which builds with
`BASE_PATH=/flight-trajectory-viewer/` and deploys to GitHub Pages. The optional repository
secret `VITE_CESIUM_ION_TOKEN` switches the demo from OpenStreetMap to Cesium ion imagery.

## License

MIT. See [LICENSE.txt](LICENSE.txt).
