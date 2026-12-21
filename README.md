# Flight Trajectory Viewer

[![CI](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/RenoldThomas/flight-trajectory-viewer/actions/workflows/ci.yml)

A TypeScript + React app for replaying flight trajectories of generic vehicles (sounding rocket,
glider, drone-style) on a 3D globe, with an engineering dashboard. Data comes from files or a Python
point-mass simulation service.

> **Status:** early development (M0: tooling and CI only). Features below are planned, not built.

## Planned features

- 3D globe (CesiumJS) with trajectory path, ground track, and playback controls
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

| Metric     | Value | Measured at |
| ---------- | ----- | ----------- |
| Unit tests | 1     | M0          |

## License

MIT. See [LICENSE.txt](LICENSE.txt).
