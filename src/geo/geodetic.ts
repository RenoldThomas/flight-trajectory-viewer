import type { Ecef, Geodetic } from './types.ts';
import { degToRad, radToDeg } from './units.ts';
import { WGS84_A, WGS84_B, WGS84_E2, WGS84_EP2 } from './wgs84.ts';

/**
 * Geodetic (lat, lon in degrees; height above the ellipsoid in m) to ECEF (m).
 *
 *   N(φ) = a / √(1 − e² sin²φ)            prime-vertical radius of curvature
 *   x = (N + h) cos φ cos λ
 *   y = (N + h) cos φ sin λ
 *   z = (N (1 − e²) + h) sin φ
 */
export function geodeticToEcef({ lat, lon, height }: Geodetic): Ecef {
  const phi = degToRad(lat);
  const lambda = degToRad(lon);
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  return {
    x: (n + height) * cosPhi * Math.cos(lambda),
    y: (n + height) * cosPhi * Math.sin(lambda),
    z: (n * (1 - WGS84_E2) + height) * sinPhi,
  };
}

/**
 * ECEF (m) to geodetic, using Heikkinen's closed-form solution (1982), as given in
 * Zhu, "Conversion of Earth-centered Earth-fixed coordinates to geodetic coordinates",
 * IEEE Trans. AES 30(3), 1994. No iteration; sub-millimetre for points from deep below the
 * surface out to beyond geostationary altitude. Undefined within ~40 km of Earth's centre.
 * On the polar axis (x = y = 0) longitude is undefined and returned as 0.
 */
export function ecefToGeodetic({ x, y, z }: Ecef): Geodetic {
  if (x === 0 && y === 0) {
    // On the polar axis the closed form takes √ of a value that rounds slightly negative.
    return { lat: z >= 0 ? 90 : -90, lon: 0, height: Math.abs(z) - WGS84_B };
  }
  const a = WGS84_A;
  const b = WGS84_B;
  const e2 = WGS84_E2;
  const e4 = e2 * e2;
  const p2 = x * x + y * y;
  const p = Math.sqrt(p2);
  const z2 = z * z;

  const f = 54 * b * b * z2;
  const g = p2 + (1 - e2) * z2 - e2 * (a * a - b * b);
  const c = (e4 * f * p2) / (g * g * g);
  const s = Math.cbrt(1 + c + Math.sqrt(c * c + 2 * c));
  const k = s + 1 + 1 / s;
  const bigP = f / (3 * k * k * g * g);
  const q = Math.sqrt(1 + 2 * e4 * bigP);
  const r0 =
    (-bigP * e2 * p) / (1 + q) +
    Math.sqrt(0.5 * a * a * (1 + 1 / q) - (bigP * (1 - e2) * z2) / (q * (1 + q)) - 0.5 * bigP * p2);
  const pMinus = p - e2 * r0;
  const u = Math.sqrt(pMinus * pMinus + z2);
  const v = Math.sqrt(pMinus * pMinus + (1 - e2) * z2);
  const z0 = (b * b * z) / (a * v);

  return {
    lat: radToDeg(Math.atan2(z + WGS84_EP2 * z0, p)),
    lon: radToDeg(Math.atan2(y, x)),
    height: u * (1 - (b * b) / (a * v)),
  };
}
