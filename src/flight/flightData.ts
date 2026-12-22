/**
 * Engineering quantities for the dashboard, derived from any trajectory (file or simulation)
 * using only time, position and velocity. Assumptions, all documented in docs/dashboard.md:
 *
 * - Mach and dynamic pressure use the USSA-1976 atmosphere (./atmosphere.ts) and assume still
 *   air: airspeed = ground-relative speed.
 * - Acceleration is the specific force (what an accelerometer reads): the time derivative of
 *   the ECEF velocity minus inverse-square gravity, treating ECEF as inertial (no Coriolis or
 *   centrifugal terms). That is the simulator's model; for real data on a rotating Earth the
 *   neglected terms reach about 2Ω|v| ≈ 0.15 m/s² per km/s of speed.
 * - Without velocity columns, velocity is differentiated from position.
 */
import { geodeticToEcef } from '../geo/geodetic.ts';
import { greatCircleDistance } from '../geo/greatCircle.ts';
import { degToRad, radToDeg } from '../geo/units.ts';
import type { Trajectory } from '../trajectory/model.ts';
import { isa } from './atmosphere.ts';

/** Earth's gravitational parameter (m³/s²), WGS84; same value as sim/src/flightsim/constants.py. */
export const GM_EARTH = 3.986004418e14;
/** Below this speed (m/s) the flight-path angle is undefined and reported as NaN. */
export const MIN_SPEED_FOR_ANGLE_MPS = 0.1;

export interface FlightData {
  length: number;
  /** Seconds since the trajectory epoch, as in the samples. */
  t: Float64Array;
  lat: Float64Array;
  lon: Float64Array;
  /** Height above the WGS84 ellipsoid (m). */
  alt: Float64Array;
  /** ENU velocity (m/s): from the file, or differentiated from position. */
  ve: Float64Array;
  vn: Float64Array;
  vu: Float64Array;
  velocitySource: 'samples' | 'derived';
  /** Great-circle surface distance from the first sample (m). */
  groundRange: Float64Array;
  /** Ground-relative speed (m/s). */
  speed: Float64Array;
  mach: Float64Array;
  /** Angle of the velocity above the local horizontal (deg); NaN when nearly stationary. */
  flightPathAngle: Float64Array;
  /** ½ρv² (Pa). */
  dynamicPressure: Float64Array;
  /** Magnitude of the specific force (m/s²). */
  acceleration: Float64Array;
}

/** The numeric series a chart or readout can show. */
export type SeriesKey =
  'alt' | 'groundRange' | 'speed' | 'mach' | 'flightPathAngle' | 'dynamicPressure' | 'acceleration';

/**
 * Derivative at sample i of values sampled at strictly increasing, possibly uneven times:
 * the three-point (second-order) formula inside, one-sided differences at the ends.
 */
export function derivativeAt(t: ArrayLike<number>, y: ArrayLike<number>, i: number): number {
  const n = t.length;
  if (n < 2) return 0;
  // Plain indexed reads (no tuples): this runs three times per sample on up to 1M samples.
  if (i <= 0) return ((y[1] as number) - (y[0] as number)) / ((t[1] as number) - (t[0] as number));
  if (i >= n - 1) {
    return (
      ((y[n - 1] as number) - (y[n - 2] as number)) / ((t[n - 1] as number) - (t[n - 2] as number))
    );
  }
  const y0 = y[i - 1] as number;
  const y1 = y[i] as number;
  const y2 = y[i + 1] as number;
  const h0 = (t[i] as number) - (t[i - 1] as number);
  const h1 = (t[i + 1] as number) - (t[i] as number);
  return (h0 * h0 * y2 - h1 * h1 * y0 + (h1 * h1 - h0 * h0) * y1) / (h0 * h1 * (h0 + h1));
}

/** Same rows as geo/localFrames.ts enuBasis, written in place (no allocation per sample). */
function writeEnuBasis(out: Float64Array, offset: number, lat: number, lon: number): void {
  const phi = degToRad(lat);
  const lambda = degToRad(lon);
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinLambda = Math.sin(lambda);
  const cosLambda = Math.cos(lambda);
  out[offset] = -sinLambda;
  out[offset + 1] = cosLambda;
  out[offset + 2] = 0;
  out[offset + 3] = -sinPhi * cosLambda;
  out[offset + 4] = -sinPhi * sinLambda;
  out[offset + 5] = cosPhi;
  out[offset + 6] = cosPhi * cosLambda;
  out[offset + 7] = cosPhi * sinLambda;
  out[offset + 8] = sinPhi;
}

export function computeFlightData(trajectory: Trajectory): FlightData {
  const { samples } = trajectory;
  const n = samples.length;
  const series = () => new Float64Array(n);
  const t = series();
  const lat = series();
  const lon = series();
  const alt = series();
  const x = series();
  const y = series();
  const z = series();
  // One sample's ENU basis: east (3), north (3), up (3). Recomputed per sample rather than
  // stored, which would take 72 MB at a million samples.
  const basis = new Float64Array(9);
  const b = (k: number) => basis[k] as number;

  samples.forEach((s, i) => {
    t[i] = s.t;
    lat[i] = s.lat;
    lon[i] = s.lon;
    alt[i] = s.alt;
    const p = geodeticToEcef({ lat: s.lat, lon: s.lon, height: s.alt });
    x[i] = p.x;
    y[i] = p.y;
    z[i] = p.z;
  });

  // ECEF velocity, either rotated from the file's ENU velocity or differentiated from position.
  const vx = series();
  const vy = series();
  const vz = series();
  const ve = series();
  const vn = series();
  const vu = series();
  const hasVelocity = samples.every((s) => s.velEnu !== undefined);
  for (let i = 0; i < n; i++) {
    writeEnuBasis(basis, 0, lat[i] as number, lon[i] as number);
    const v = samples[i]?.velEnu;
    if (hasVelocity && v) {
      ve[i] = v.e;
      vn[i] = v.n;
      vu[i] = v.u;
      vx[i] = b(0) * v.e + b(3) * v.n + b(6) * v.u;
      vy[i] = b(1) * v.e + b(4) * v.n + b(7) * v.u;
      vz[i] = b(2) * v.e + b(5) * v.n + b(8) * v.u;
    } else {
      const dx = derivativeAt(t, x, i);
      const dy = derivativeAt(t, y, i);
      const dz = derivativeAt(t, z, i);
      vx[i] = dx;
      vy[i] = dy;
      vz[i] = dz;
      ve[i] = b(0) * dx + b(1) * dy + b(2) * dz;
      vn[i] = b(3) * dx + b(4) * dy + b(5) * dz;
      vu[i] = b(6) * dx + b(7) * dy + b(8) * dz;
    }
  }

  const groundRange = series();
  const speed = series();
  const mach = series();
  const flightPathAngle = series();
  const dynamicPressure = series();
  const acceleration = series();
  const site = { lat: lat[0] ?? 0, lon: lon[0] ?? 0 };

  for (let i = 0; i < n; i++) {
    const e = ve[i] as number;
    const no = vn[i] as number;
    const u = vu[i] as number;
    const v = Math.hypot(e, no, u);
    const air = isa(alt[i] as number);
    groundRange[i] = greatCircleDistance(site, { lat: lat[i] as number, lon: lon[i] as number });
    speed[i] = v;
    mach[i] = v / air.speedOfSoundMps;
    dynamicPressure[i] = 0.5 * air.densityKgM3 * v * v;
    flightPathAngle[i] =
      v < MIN_SPEED_FOR_ANGLE_MPS ? Number.NaN : radToDeg(Math.atan2(u, Math.hypot(e, no)));

    const px = x[i] as number;
    const py = y[i] as number;
    const pz = z[i] as number;
    const r = Math.hypot(px, py, pz);
    const g = -GM_EARTH / (r * r * r);
    acceleration[i] = Math.hypot(
      derivativeAt(t, vx, i) - g * px,
      derivativeAt(t, vy, i) - g * py,
      derivativeAt(t, vz, i) - g * pz,
    );
  }

  return {
    length: n,
    t,
    lat,
    lon,
    alt,
    ve,
    vn,
    vu,
    velocitySource: hasVelocity ? 'samples' : 'derived',
    groundRange,
    speed,
    mach,
    flightPathAngle,
    dynamicPressure,
    acceleration,
  };
}

/** Index of the last sample with t ≤ time, clamped to start a valid segment. */
export function segmentAt(t: Float64Array, time: number): number {
  let low = 0;
  let high = t.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((t[mid] as number) <= time) low = mid;
    else high = mid - 1;
  }
  return Math.max(0, Math.min(low, t.length - 2));
}

/**
 * Value of a series at `time`, linearly interpolated and held at the ends. Where one
 * neighbour is NaN (an undefined flight-path angle), the nearer sample's value is used.
 */
export function valueAt(data: FlightData, values: Float64Array, time: number): number {
  if (data.length === 1) return values[0] as number;
  const i = segmentAt(data.t, time);
  const ta = data.t[i] as number;
  const tb = data.t[i + 1] as number;
  const a = values[i] as number;
  const b = values[i + 1] as number;
  const f = Math.min(1, Math.max(0, (time - ta) / (tb - ta)));
  if (Number.isNaN(a) || Number.isNaN(b)) return f < 0.5 ? a : b;
  return a + (b - a) * f;
}

/** Index of the largest finite value, or -1 if there is none. */
export function argMax(values: Float64Array): number {
  let best = -1;
  let max = -Infinity;
  values.forEach((v, i) => {
    if (v > max) {
      max = v;
      best = i;
    }
  });
  return best;
}
