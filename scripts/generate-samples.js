// Generates the small synthetic sample trajectories in src/trajectory/samples/.
// Run with: npm run samples
//
// These are ILLUSTRATIVE data for the viewer, not simulation results: simple flat-earth
// kinematics mapped to latitude/longitude with a spherical-Earth approximation.
// The Python simulator (M5) produces physically modelled trajectories.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT_DIR = fileURLToPath(new URL('../src/trajectory/samples/', import.meta.url));
const EARTH_RADIUS_M = 6_371_000;
const G = 9.80665;
const FT_PER_M = 1 / 0.3048;
const DEG = Math.PI / 180;

/** Small-offset mapping from local East/North metres to geodetic degrees (spherical approx). */
function offsetToLatLon(origin, east, north) {
  const lat = origin.lat + north / EARTH_RADIUS_M / DEG;
  const lon = origin.lon + east / (EARTH_RADIUS_M * Math.cos(origin.lat * DEG)) / DEG;
  return { lat, lon };
}

const fixed = (value, digits) => Number(value.toFixed(digits));

function soundingRocket() {
  const site = { lat: 37.8402, lon: -75.4788 }; // near a coastal launch range (approximate)
  const elevation = 85 * DEG;
  const azimuth = 110 * DEG; // clockwise from north
  const thrustAccel = 65; // m/s^2 along the launch direction during the burn
  const burnTime = 25; // s
  const dt = 0.05;
  const outputEvery = 2; // s

  const dir = {
    e: Math.cos(elevation) * Math.sin(azimuth),
    n: Math.cos(elevation) * Math.cos(azimuth),
    u: Math.sin(elevation),
  };
  let pos = { e: 0, n: 0, u: 0 };
  let vel = { e: 0, n: 0, u: 0 };
  const rows = [];
  const steps = Math.round(outputEvery / dt);

  for (let i = 0; ; i++) {
    const t = i * dt;
    if (i % steps === 0) {
      const { lat, lon } = offsetToLatLon(site, pos.e, pos.n);
      rows.push([
        fixed(t, 2),
        fixed(lat, 7),
        fixed(lon, 7),
        fixed(pos.u, 2),
        fixed(vel.e, 3),
        fixed(vel.n, 3),
        fixed(vel.u, 3),
      ]);
    }
    const a = t < burnTime ? thrustAccel : 0;
    vel = { e: vel.e + a * dir.e * dt, n: vel.n + a * dir.n * dt, u: vel.u + (a * dir.u - G) * dt };
    pos = { e: pos.e + vel.e * dt, n: pos.n + vel.n * dt, u: pos.u + vel.u * dt };
    if (pos.u < 0 && t > burnTime) break;
  }

  const header = {
    format: 'flight-trajectory/v1',
    name: 'Sounding rocket (synthetic)',
    vehicle: 'sounding-rocket',
    epoch: '2026-06-01T15:00:00Z',
    height_reference: 'WGS84_ELLIPSOID',
    columns: ['t_s', 'lat_deg', 'lon_deg', 'alt_m', 've_mps', 'vn_mps', 'vu_mps'],
  };
  const head = JSON.stringify(header, null, 2).replace(/\n}$/, ',\n  "rows": [\n');
  const body = rows.map((r) => `    ${JSON.stringify(r)}`).join(',\n');
  writeFileSync(`${OUT_DIR}sounding-rocket.json`, `${head}${body}\n  ]\n}\n`);
  return rows.length;
}

function glider() {
  const start = { lat: 40.4406, lon: -79.9959 };
  const airspeed = 25; // m/s, no wind
  const sinkRate = 1.3; // m/s
  const startAlt = 2000; // m HAE
  const duration = 900; // s
  const step = 5; // s
  const lines = [
    '# Synthetic glider descent with gentle S-turns (illustrative, not simulated)',
    '# name: Glider S-turn descent (synthetic)',
    '# vehicle: glider',
    '# epoch: 2026-07-04T18:00:00Z',
    '# height_reference: WGS84_ELLIPSOID',
    't_s,lat_deg,lon_deg,alt_m,ve_mps,vn_mps,vu_mps',
  ];
  let e = 0;
  let n = 0;
  const heading = (t) => (270 + 40 * Math.sin((2 * Math.PI * t) / 240)) * DEG;
  const dt = 0.5;
  for (let t = 0; t <= duration; t += dt) {
    const h = heading(t);
    if (t % step === 0) {
      const { lat, lon } = offsetToLatLon(start, e, n);
      const alt = startAlt - sinkRate * t;
      lines.push(
        [
          t,
          fixed(lat, 7),
          fixed(lon, 7),
          fixed(alt, 2),
          fixed(airspeed * Math.sin(h), 3),
          fixed(airspeed * Math.cos(h), 3),
          -sinkRate,
        ].join(','),
      );
    }
    e += airspeed * Math.sin(h) * dt;
    n += airspeed * Math.cos(h) * dt;
  }
  writeFileSync(`${OUT_DIR}glider.csv`, `${lines.join('\n')}\n`);
  return lines.length - 6;
}

function droneSurvey() {
  const home = { lat: 40.4361, lon: -79.9442 };
  const groundAltM = 247; // approximate ground height above the ellipsoid at home
  const surveyAglM = 90;
  const speed = 8; // m/s
  const climbRate = 3; // m/s
  // Waypoints in local metres (east, north, height above ground).
  const waypoints = [
    { e: 0, n: 0, h: 0 },
    { e: 0, n: 0, h: surveyAglM },
  ];
  for (let leg = 0; leg < 4; leg++) {
    const n = leg * 40;
    const [from, to] = leg % 2 === 0 ? [0, 200] : [200, 0];
    waypoints.push({ e: from, n, h: surveyAglM }, { e: to, n, h: surveyAglM });
  }
  waypoints.push({ e: 0, n: 0, h: surveyAglM }, { e: 0, n: 0, h: 0 });

  const lines = [
    '# Synthetic drone lawnmower survey (illustrative, not simulated); imperial units on purpose',
    '# name: Drone survey pattern (synthetic)',
    '# vehicle: drone',
    '# epoch: 2026-08-15T14:30:00Z',
    '# height_reference: WGS84_ELLIPSOID',
    't_s,lat_deg,lon_deg,alt_ft,ve_fps,vn_fps,vu_fps',
  ];
  let t = 0;
  const emit = (p, v) => {
    const { lat, lon } = offsetToLatLon(home, p.e, p.n);
    lines.push(
      [
        t,
        fixed(lat, 7),
        fixed(lon, 7),
        fixed((groundAltM + p.h) * FT_PER_M, 2),
        fixed(v.e * FT_PER_M, 3),
        fixed(v.n * FT_PER_M, 3),
        fixed(v.u * FT_PER_M, 3),
      ].join(','),
    );
  };
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1];
    const b = waypoints[i];
    const horizontal = Math.hypot(b.e - a.e, b.n - a.n);
    const vertical = Math.abs(b.h - a.h);
    const legTime = Math.max(horizontal / speed, vertical / climbRate);
    const steps = Math.max(1, Math.round(legTime));
    const v = { e: (b.e - a.e) / steps, n: (b.n - a.n) / steps, u: (b.h - a.h) / steps };
    for (let s = 0; s < steps; s++) {
      emit({ e: a.e + v.e * s, n: a.n + v.n * s, h: a.h + v.u * s }, v);
      t += 1;
    }
  }
  emit(waypoints.at(-1), { e: 0, n: 0, u: 0 });
  writeFileSync(`${OUT_DIR}drone-survey.csv`, `${lines.join('\n')}\n`);
  return lines.length - 6;
}

console.log(`sounding-rocket.json: ${soundingRocket()} samples`);
console.log(`glider.csv: ${glider()} samples`);
console.log(`drone-survey.csv: ${droneSurvey()} samples`);
