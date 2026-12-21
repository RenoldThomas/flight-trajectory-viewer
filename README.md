# Flight Trajectory Viewer

[![CI](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml)

A TypeScript + React app for replaying flight trajectories of generic vehicles (sounding rocket,
glider, drone-style) on a 3D globe, with an engineering dashboard. Data comes from files or a Python
point-mass simulation service.

> **Status:** early development (M1: 3D globe). Trajectory loading and playback are not built yet.

## What works today

- 3D globe (CesiumJS) rendered in React, created and destroyed cleanly under React StrictMode
- Cesium ion world imagery and terrain when a token is configured; OpenStreetMap imagery on the
  WGS84 ellipsoid without one
- Render-on-demand (`requestRenderMode`), so the GPU is idle while nothing changes

## Planned

- Trajectory file loading (JSON/CSV) with path, ground track, and playback controls
- Coordinate-frame library (geodetic, ECEF, ENU/NED), unit-tested
- Python 3-DOF simulation service (FastAPI, WebSocket streaming)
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

## Scripts

| Command                | What it does                      |
| ---------------------- | --------------------------------- |
| `npm run dev`          | Start the Vite dev server         |
| `npm run build`        | Typecheck and build to `dist/`    |
| `npm test`             | Run unit tests (Vitest)           |
| `npm run lint`         | ESLint with type-aware rules      |
| `npm run typecheck`    | TypeScript project build, no emit |
| `npm run format:check` | Prettier check                    |

## Measured numbers

| Metric                          | Value                          | Measured at |
| ------------------------------- | ------------------------------ | ----------- |
| Unit tests                      | 10 (3 files)                   | M1          |
| Production JS bundle (minified) | 4,414.67 kB (1,192.96 kB gzip) | M1          |

Most of the bundle is CesiumJS; code-splitting is planned for M9.

## License

MIT. See [LICENSE.txt](LICENSE.txt).
