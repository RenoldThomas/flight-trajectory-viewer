import { between, seededRandom } from '../test/random.ts';
import type { Ecef, Geodetic } from './types.ts';

export const ecefDistance = (a: Ecef, b: Ecef) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Seeded random geodetic points: latitude uniform on the sphere's area, any longitude,
 * heights from 1 km below the ellipsoid to geostationary altitude.
 */
export function randomGeodetic(count: number, seed: number): Geodetic[] {
  const random = seededRandom(seed);
  return Array.from({ length: count }, () => ({
    lat: (Math.asin(between(random, -1, 1)) * 180) / Math.PI,
    lon: between(random, -180, 180),
    height: between(random, -1_000, 36_000_000),
  }));
}
