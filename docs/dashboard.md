# Engineering dashboard

The dashboard sits below the globe (toggle it with **Dashboard** in the header). It shows seven
charts against mission time, a telemetry readout at the playback cursor, the flight's events, an
SI/imperial switch, and CSV export. Everything is computed in the browser from the loaded
trajectory, so it works the same for a bundled sample, your own file, or a simulation.

Code: `src/flight/` (pure TypeScript calculations) and `src/dashboard/` (React and uPlot).

## What each chart shows

| Chart             | Definition                                                                    | SI / imperial |
| ----------------- | ----------------------------------------------------------------------------- | ------------- |
| Altitude (HAE)    | Height above the WGS84 ellipsoid, as in the file                              | km / ft       |
| Ground range      | Great-circle distance from the first sample (mean Earth radius, see [frames]) | km / nmi      |
| Speed             | Magnitude of the ground-relative velocity                                     | m/s / ft/s    |
| Mach              | Speed ÷ speed of sound at that altitude (USSA-1976), assuming still air       | —             |
| Flight-path angle | Angle of the velocity above the local horizontal; undefined below 0.1 m/s     | degrees       |
| Dynamic pressure  | ½ρv² with USSA-1976 density, assuming still air                               | kPa / psf     |
| Acceleration      | Specific force: what an accelerometer reads (see below)                       | m/s² / ft/s²  |

[frames]: coordinate-frames.md

### Assumptions

- **Still air.** Files carry no wind, so Mach and dynamic pressure use the ground-relative speed.
  For a simulation with wind these differ from the simulator's own values, which use airspeed.
- **Atmosphere.** `src/flight/atmosphere.ts` is a port of the simulator's USSA-1976 model
  (isothermal above 86 km). Heights above the ellipsoid stand in for heights above sea level.
- **Acceleration is specific force**, |dv/dt − g|, with v the ECEF velocity and g inverse-square
  gravity. Like the simulator, this treats ECEF as an inertial frame; for real data on a rotating
  Earth the neglected Coriolis term is about 2Ω|v| ≈ 0.15 m/s² per km/s of speed. A vehicle at rest
  on the ground reads about 9.8 m/s²; one in free fall in vacuum reads about 0.
- **Derivatives** use the three-point formula for uneven sample spacing (second order), one-sided
  differences at the first and last sample. Files without velocity columns get their velocity by
  differentiating position the same way.

## How it is checked

`test-vectors/flight.json` is recorded from the simulator by `sim/scripts/record_flight_vectors.py`
(a pytest fails if the file no longer matches the simulator). It holds the atmosphere at 23
altitudes and the default scenario at 0.5 s output with the simulator's own Mach, dynamic pressure
and specific force. `src/flight/flightData.test.ts` compares against it:

| Quantity (default scenario, 715 samples)      | Agreement with the simulator                                  |
| --------------------------------------------- | ------------------------------------------------------------- |
| Atmosphere (T, p, ρ, a)                       | relative 1e-12                                                |
| Mach                                          | max 5.1e-6 (output rounding)                                  |
| Dynamic pressure                              | max 0.022 Pa of 190.8 kPa (output rounding)                   |
| Acceleration                                  | within 1% + 0.05 m/s², except the burnout sample: 0.68 m/s²   |
| Speed from position only (no velocity column) | within 1 m/s (measured max 0.55 m/s) away from launch/burnout |

The burnout sample is off because thrust stops between two samples; any finite difference
smears that step over one sample on each side.

## Event markers

A simulation's own events are used: rail exit, max q, burnout, apogee, impact. The streamed run
reports max q only in its summary, so the app adds it. For any other trajectory only what can be
read off the data is marked: **apogee** (highest sample) and **max q** (highest still-air dynamic
pressure), each only when the peak is inside the data rather than at either end. Burnout and
impact are not guessed.

The events are also listed as text beside the charts; each one is a button that jumps playback to
it, so they are readable without the charts and reachable from the keyboard.

## Interaction

- The white line on each chart is the playback cursor; it follows the Cesium clock.
- Hovering shows the value under the pointer in the chart's header, synced across charts.
- Clicking a chart jumps playback to that time.
- Each chart has a text alternative naming its range, e.g. "Altitude (HAE): from 0.000 km to
  124.731 km". The readout is not a live region: it changes every frame during playback.

## Large files

Charts draw at most 2,000 points each. Decimation keeps each bucket's minimum and maximum, so
peaks survive. Computing the derived data for 1,000,000 samples takes 276–318 ms in Node on an
Apple M5. It runs in its own task after the trajectory is drawn; in the same task as Cesium
building the scene, the page froze for 607 ms in one measured load.

## CSV export

**Export CSV** writes the trajectory in the viewer's own CSV layout
([format](trajectory-format.md)) plus the derived columns, in the selected units:

```text
# Exported by Flight Trajectory Viewer from: sounding-rocket.json
# Velocity: from the source.
# Mach and q assume still air (USSA-1976); accel is specific force on a non-rotating Earth.
# name: Sounding rocket (synthetic)
# vehicle: sounding-rocket
# epoch: 2026-06-01T15:00:00Z
# height_reference: WGS84_ELLIPSOID
t_s,lat_deg,lon_deg,alt_m,ve_mps,vn_mps,vu_mps,ground_range_km,speed_mps,mach,flight_path_angle_deg,q_kpa,accel_mps2
```

Imperial uses `alt_ft`, `ve_fps`, `ground_range_nmi`, `speed_fps`, `q_psf` and `accel_fps2`. The
file loads back into the viewer; the six derived columns are then reported as ignored. An
undefined value (flight-path angle at rest) is an empty cell.
