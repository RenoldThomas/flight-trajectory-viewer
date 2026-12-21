# Flight Trajectory Viewer

[![CI](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml)

A TypeScript + React app for replaying flight trajectories of generic vehicles (sounding rocket,
glider, drone-style) on a 3D CesiumJS globe, plus a Python point-mass simulation service you can
run from the app, in one request or streamed live over a WebSocket. An engineering dashboard is
planned (see below).

**Live demo:** <https://renoldthomas.github.io/flight-trajectory-viewer/>

![Sounding-rocket sample replaying at 25×, switching from the free camera to the chase camera](docs/images/demo.gif)

<sub>Recorded from the production build in headless Chrome with software WebGL rendering, so the
GIF's frame rate is not representative of a real GPU.</sub>

> **Status:** early development (M6: simulation in the app). Trajectories load from bundled samples,
> your own CSV/JSON files, or the local simulation service, and replay on the globe.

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
- **Coordinate-frame library** (pure TypeScript, no Cesium dependency): WGS84 geodetic ↔ ECEF ↔
  ENU/NED, velocity rotation, great-circle range and bearing, unit conversions; tested with
  reference points, random round trips (< 1 mm), and cross-checks against CesiumJS
  ([frames and accuracy](docs/coordinate-frames.md))
- **Launch-site readout:** live East/North/Up position, ground range, bearing, and height
  relative to the first sample
- **Simulation service** (`sim/`, Python, FastAPI): 3-DOF point mass with RK4, inverse-square
  gravity, 1976 standard atmosphere, Mach-dependent drag, thrust with mass depletion, constant
  wind; `POST /simulate`, `WS /stream`, `GET /health`; verified against the Kepler closed form, an
  energy-conservation check, RK4 order, and a golden file
  ([model and API](docs/simulation.md))
- **Shared test vectors:** one CesiumJS-generated file checks both the TypeScript and Python
  coordinate code
- **Data model:** zod-validated trajectories with explicit unit suffixes (`alt_ft`, `ve_kn`, …)
  converted to SI, and heights above the WGS84 ellipsoid
  ([format spec](docs/trajectory-format.md))

## Planned

- Engineering dashboard with time-synced charts
- Electron desktop build for macOS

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
| `npm run lint`         | ESLint with type-aware rules                            |
| `npm run typecheck`    | TypeScript project build, no emit                       |
| `npm run format:check` | Prettier check                                          |
| `npm run test-vectors` | Regenerate shared coordinate test vectors with CesiumJS |

## Measured numbers

| Metric                                                                   | Value                          | Measured at |
| ------------------------------------------------------------------------ | ------------------------------ | ----------- |
| Unit tests, web (Vitest)                                                 | 334 (34 files)                 | M6          |
| Integration tests, web client vs real service                            | 4 (CI job `integration`)       | M6          |
| Unit tests, simulation service (pytest)                                  | 73 (7 files)                   | M6          |
| Production JS bundle (minified)                                          | 4,583.24 kB (1,245.19 kB gzip) | M6          |
| Parse worker bundle (minified)                                           | 97.37 kB                       | M6          |
| Geodetic ↔ ECEF round trip, 10,000 random pts                            | < 1 mm                         | M4          |
| Spherical range vs ellipsoidal geodesic, worst                           | 0.55% (5,000 random pairs)     | M4          |
| Sim vs Kepler closed form (vacuum, 2 km/s)                               | apogee 0.003 mm, range 0.06 mm | M5          |
| Sim energy drift, no drag or thrust (dt 0.1 s)                           | 2.5e-15 relative               | M5          |
| RK4 observed convergence order                                           | 4.06–4.20                      | M5          |
| Default scenario: apogee / range / flight time                           | 124.7 km / 82.1 km / 356.8 s   | M5          |
| Default scenario run time (dt 0.02 s, Apple M5)                          | 0.58 s                         | M5          |
| 1M-sample CSV (52.3 MB), longest main-thread block: worker / main thread | 346–369 ms / 1,179–1,191 ms    | M6          |
| 1M-sample CSV, upload to loaded: worker / main thread                    | 1.32–1.40 s / 1.22–1.23 s      | M6          |
| Live run of the default scenario at 10× (356.8 s flight)                 | 35.9–36.3 s (7 runs)           | M6          |

Most of the bundle is CesiumJS; code-splitting is planned for M9.

The M6 browser numbers come from the production build in headless Chrome with software WebGL on an
Apple M5, with two runs per mode for the file loads. With the worker, a load takes slightly longer
overall but blocks the page for about a third as long; the block that remains is Cesium building
the scene for a million samples. One earlier live run lost its connection and did not recover; it
did not happen again in nine later runs, and the cause is not known.

## License

MIT. See [LICENSE.txt](LICENSE.txt).
