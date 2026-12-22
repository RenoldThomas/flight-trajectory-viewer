# 0001. uPlot for the dashboard charts

- **Status:** Accepted
- **Date:** 2026-12-22 (decided in M7)

## Context

The dashboard (M7) draws seven time-series charts that must follow the playback cursor every frame,
for trajectories of up to 1,000,000 samples. A chart library for this needs: fast redraws of a
cursor without re-rendering the data, shared cursors across charts, custom drawing for event
markers, and a small bundle next to CesiumJS. Candidates were uPlot, a general React chart library
(SVG, one DOM node per mark), and hand-written canvas code.

## Decision

Use [uPlot](https://github.com/leeoniya/uPlot) 1.6, one series per chart, wrapped in a small
imperative adapter (`src/dashboard/uplotChart.ts`) that React owns through a ref. Data is
min/max-decimated to at most 2,000 points per chart before it reaches uPlot, so chart cost does not
grow with the file. The playback cursor is a positioned `<div>` over the plot, moved in uPlot's draw
hook, so a cursor move never redraws the series.

## Consequences

- Canvas rendering: charts are images to assistive technology. Each chart therefore has
  `role="img"` and a text description of its range, and the telemetry readout gives the values at
  the cursor as text.
- uPlot's defaults needed adjusting: it swallows clicks as drag starts (fixed with a no-op
  `drag.click`) and leaves `ctx.textAlign = 'right'` (marker labels set `left`).
- jsdom has no canvas, so tests install a fake 2D context (`src/test/canvas.ts`).
- uPlot is 51 kB minified (22 kB gzip), in the vendor chunk.
- Measured in M9: with charts open, a 1M-sample trajectory plays at 120 fps (display limit) on an
  Apple M5 at 2.2 ms main-thread time per frame ([performance](../performance.md)).
