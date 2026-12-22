# Comparing trajectories and ensembles

Two ways to see trajectories side by side, both drawn on the globe with the loaded trajectory
(which keeps playback, the dashboard and the camera).

## Compare panel

**Compare** in the header opens a panel (it shares its place with **Simulate…**):

- **Keep loaded trajectory** adds the loaded trajectory to the comparison, so you can then load a
  sample, open a file or run a simulation and see both. **Add file…** adds a CSV or JSON file
  without loading it (parsed in the same worker, with the same validation and limits).
- Up to three trajectories, each drawn as a path in its own color and named at its highest point.
  A trajectory keeps its color while it is in the list.
- A table gives, for the loaded trajectory and each added one, apogee, ground range and flight time,
  and for each added one its difference (Δ) from the loaded trajectory. Units follow the
  dashboard's SI/imperial switch.

| Quantity     | Definition (from the samples, the same as the simulator's summary)                |
| ------------ | --------------------------------------------------------------------------------- |
| Apogee       | Highest sample, height above the WGS84 ellipsoid                                  |
| Ground range | Great-circle distance from the first to the last sample (IUGG mean-radius sphere) |
| Flight time  | Last sample time minus first sample time                                          |

Apogee is the highest _sample_: for the simulator's run at 5 s output it is within 0.1% of the
simulator's interpolated apogee, and never above it (tested in `src/compare/compare.test.ts`).

**Colors.** Blue `#338ced`, orange `#e76624` and aqua `#00a888`, the first three slots of the
dataviz reference palette's dark steps. As a set of three they pass the palette validator's
all-pairs checks on the app's background `#0b0f14` (worst colour-vision-deficiency ΔE 12.8,
normal-vision ΔE 19.4, contrast at least 3:1). The reference palette validates at most three of its
slots for uses where every pair can sit side by side, which is why there are three. Every path is also named on the globe and in the table, so color is never
the only cue.

## Ensemble (in the Simulate panel)

**Run ensemble** flies the scenario in the form many times through `POST /ensemble`, with random
changes to drag, thrust and wind ([model and measured sensitivities](simulation.md#ensembles)).
The settings are the number of runs, a seed (same seed, same runs), and the standard deviation of
each change. Every run is drawn on the globe as a thin translucent path around the brighter nominal
path, and a table gives, for apogee, ground range, flight time and max dynamic pressure: the
nominal value, the median, the 5th–95th percentile range and the standard deviation. The ensemble
stays on the globe until **Clear from globe** or the next ensemble.

It is a sensitivity view: how much a generic vehicle's flight spreads when its inputs are
uncertain. With the default scenario, 30 runs take about 22 s through the service (22.1–22.5 s in
three requests, Apple M5).

## How it is checked

- `sim/tests/test_ensemble.py`: same seed gives the same runs; drawn factors have the requested
  spread; no perturbation reproduces the nominal run; more drag always means a lower apogee; the
  spread statistics match the runs; runs that cannot fly are reported, not raised; the step budget.
- `test-vectors/api/ensemble-*.json`: a recorded 8-run ensemble that the web tests replay;
  `sim/tests/test_api_fixtures.py` fails if the service's output drifts from it.
- `src/compare/*.test.ts*`, `src/simulation/ensemble.test.tsx`, `src/globe/Overlay*.test.ts*`: the
  definitions above against the simulator's summary, color slots and limits, the panels, and what is
  drawn on the globe.
- `e2e/a11y.spec.ts`: axe finds no WCAG 2.2 AA violations in the Compare panel with an overlay.
