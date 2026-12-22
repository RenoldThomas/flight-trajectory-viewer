// Generates a large synthetic trajectory for performance measurements (docs/performance.md).
// Run with: node scripts/generate-perf-trajectory.js [samples] [out.csv]
// Defaults: 100000 samples, perf-data/trajectory-<samples>.csv (gitignored).
//
// ILLUSTRATIVE data, not a simulation: a drone-style survey that climbs, flies drifting
// circles while its altitude oscillates, and descends. Velocity is the analytic derivative,
// so the file has the same columns as a simulator export.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const samples = Number(process.argv[2] ?? 100_000);
if (!Number.isInteger(samples) || samples < 2) throw new Error('samples must be an integer ≥ 2');
const out =
  process.argv[3] ??
  fileURLToPath(new URL(`../perf-data/trajectory-${String(samples)}.csv`, import.meta.url));

const EARTH_RADIUS_M = 6_371_000;
const DEG = Math.PI / 180;
const DT = 0.1; // s
const SITE = { lat: 40.4406, lon: -79.9959 };
const duration = (samples - 1) * DT;
const CLIMB = Math.min(120, duration / 10); // s
const RADIUS = 400; // m
const LOOP = 90; // s per circle
const DRIFT = { e: 1.5, n: 0.8 }; // m/s
const CRUISE_ALT = 300; // m above the site

/** Position (local east/north/up, m) and its time derivative at time t. */
function state(t) {
  const w = (2 * Math.PI) / LOOP;
  const ramp = Math.min(t / CLIMB, 1, (duration - t) / CLIMB);
  const dramp = t < CLIMB ? 1 / CLIMB : duration - t < CLIMB ? -1 / CLIMB : 0;
  const e = RADIUS * Math.sin(w * t) + DRIFT.e * t;
  const n = RADIUS * (1 - Math.cos(w * t)) + DRIFT.n * t;
  const wave = 25 * Math.sin((2 * Math.PI * t) / 600);
  const u = 250 + (CRUISE_ALT + wave) * ramp;
  return {
    e,
    n,
    u,
    ve: RADIUS * w * Math.cos(w * t) + DRIFT.e,
    vn: RADIUS * w * Math.sin(w * t) + DRIFT.n,
    vu:
      (CRUISE_ALT + wave) * dramp +
      25 * ((2 * Math.PI) / 600) * Math.cos((2 * Math.PI * t) / 600) * ramp,
  };
}

const lines = [
  `# name: Performance survey (${String(samples)} samples)`,
  '# vehicle: drone',
  '# epoch: 2026-06-01T15:00:00Z',
  '# height_reference: WGS84_ELLIPSOID',
  't_s,lat_deg,lon_deg,alt_m,ve_mps,vn_mps,vu_mps',
];
for (let i = 0; i < samples; i++) {
  const t = i * DT;
  const s = state(t);
  const lat = SITE.lat + s.n / EARTH_RADIUS_M / DEG;
  const lon = SITE.lon + s.e / (EARTH_RADIUS_M * Math.cos(SITE.lat * DEG)) / DEG;
  lines.push(
    [
      t.toFixed(1),
      lat.toFixed(7),
      lon.toFixed(7),
      s.u.toFixed(2),
      s.ve.toFixed(3),
      s.vn.toFixed(3),
      s.vu.toFixed(3),
    ].join(','),
  );
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`${out}: ${String(samples)} samples, ${duration.toFixed(1)} s`);
