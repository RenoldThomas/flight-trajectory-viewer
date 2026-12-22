# 0002. Keep the Cesium Entity API; no switch to Primitives

- **Status:** Accepted
- **Date:** 2026-12-22 (planned in M0, measured in M9)

## Context

CesiumJS has two ways to draw: the **Entity API** (declarative entities with time-dynamic
properties, such as a `SampledPositionProperty` for the vehicle and `PathGraphics` for its trail,
batched into primitives by Cesium's visualizers) and the **Primitive API** (geometry and
appearances you build and update yourself). Primitives give more control over GPU buffers and
per-frame work, and cost far more code for time-dynamic content.

The M0 plan was: start with entities, measure in M9 with a 100,000-sample trajectory, and switch to
primitives only if the numbers call for it. What the app draws per trajectory: the vehicle point
and label with every sample in a `SampledPositionProperty`, a trail of at most 5,000 points, the
full path and a ground track (each downsampled to 20,000 points), and a drop line.

## Decision

Keep the Entity API. Measured on the production build ([method and all numbers](../performance.md)),
median of 3 runs, Apple M5, Chrome 159 on Metal:

| Trajectory      | Load to charts drawn | Long tasks during load | Playback fps | Main thread per frame |
| --------------- | -------------------- | ---------------------- | ------------ | --------------------- |
| Default sample  | (startup)            | n/a                    | 120          | 2.3 ms                |
| 100,000 samples | 208 ms               | 0                      | 120          | 2.2 ms                |
| 1,000,000       | 1,577 ms             | 3, longest 383 ms      | 120          | 2.2 ms                |

Playback holds the display's 120 Hz with the main thread idle about three quarters of the time,
and per-frame cost does not grow with sample count. Nothing here calls for Primitives.

## Consequences

- The measurement found one per-frame cost that did grow with sample count, and it was not
  Cesium: each chart's accessible description scanned its whole series on every React render.
  At 1M samples that cost 21.8 ms per frame and capped playback at 46.6 fps; computing the ranges
  once per data set brought it to 2.2 ms. The lesson kept in `docs/performance.md`: profile
  before blaming the renderer.
- The remaining cost of a 1M-sample load is the one-time scene build and dashboard computation
  (longest task about 380 ms). Cutting it would mean building Cesium data without one object per
  sample; it is not needed at the sizes the app accepts (up to 1M samples).
- Without a GPU (software WebGL, as on CI runners), frame rate is limited by rasterization, not by
  the app's main thread (under 4% busy); CI therefore checks that playback advances, not a
  frame rate.
- Revisit if the app shows several trajectories at once (M10 comparison overlays a handful, not
  hundreds) or raises the sample limit.
