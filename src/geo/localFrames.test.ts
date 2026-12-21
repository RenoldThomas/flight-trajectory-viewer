import { describe, expect, it } from 'vitest';
import { geodeticToEcef } from './geodetic.ts';
import {
  ecefToEnu,
  ecefVectorToEnu,
  enuBasis,
  enuToEcef,
  enuToNed,
  enuVectorToEcef,
  geodeticToEnu,
  nedToEnu,
} from './localFrames.ts';
import { ecefDistance, randomGeodetic } from './testUtils.ts';
import type { Ecef } from './types.ts';

const dot = (a: Ecef, b: Ecef) => a.x * b.x + a.y * b.y + a.z * b.z;
const origin = { lat: 0, lon: 0, height: 0 };

describe('enuBasis', () => {
  it('at (0°, 0°) is east = +Y, north = +Z, up = +X', () => {
    const { east, north, up } = enuBasis(0, 0);
    expect(east).toEqual({ x: -0, y: 1, z: 0 });
    expect(north.z).toBe(1);
    expect(up.x).toBe(1);
  });

  it('is orthonormal and right-handed everywhere', () => {
    for (const { lat, lon } of randomGeodetic(1_000, 3)) {
      const { east, north, up } = enuBasis(lat, lon);
      for (const v of [east, north, up]) expect(dot(v, v)).toBeCloseTo(1, 14);
      expect(dot(east, north)).toBeCloseTo(0, 14);
      expect(dot(east, up)).toBeCloseTo(0, 14);
      expect(dot(north, up)).toBeCloseTo(0, 14);
      // east × north = up
      const cross = {
        x: east.y * north.z - east.z * north.y,
        y: east.z * north.x - east.x * north.z,
        z: east.x * north.y - east.y * north.x,
      };
      expect(ecefDistance(cross, up)).toBeLessThan(1e-14);
    }
  });
});

describe('ecefToEnu / enuToEcef', () => {
  it('puts a point straight above the reference on the up axis', () => {
    const reference = { lat: 37.84, lon: -75.48, height: 10 };
    const enu = geodeticToEnu({ ...reference, height: 1010 }, reference);
    expect(enu.e).toBeCloseTo(0, 9);
    expect(enu.n).toBeCloseTo(0, 9);
    expect(enu.u).toBeCloseTo(1000, 6);
  });

  it('measures small offsets east and north at the equator', () => {
    const east = geodeticToEnu({ lat: 0, lon: 0.001, height: 0 }, origin);
    expect(east.e).toBeCloseTo(111.319_49, 4); // a × 0.001° in radians
    expect(east.n).toBeCloseTo(0, 9);
    expect(east.u).toBeLessThan(0); // the surface curves away below the tangent plane

    const north = geodeticToEnu({ lat: 0.001, lon: 0, height: 0 }, origin);
    expect(north.n).toBeGreaterThan(110);
    expect(north.e).toBeCloseTo(0, 9);
  });

  it('round-trips ENU positions to under a millimetre', () => {
    const points = randomGeodetic(2_000, 11);
    const references = randomGeodetic(2_000, 12);
    let worst = 0;
    points.forEach((point, i) => {
      const reference = references[i] ?? origin;
      const ecef = geodeticToEcef(point);
      worst = Math.max(worst, ecefDistance(enuToEcef(ecefToEnu(ecef, reference), reference), ecef));
    });
    expect(worst).toBeLessThan(1e-3);
  });
});

describe('velocity rotation', () => {
  it('preserves vector length and round-trips', () => {
    for (const reference of randomGeodetic(500, 21)) {
      const v = { x: 123.4, y: -567.8, z: 910.1 };
      const enu = ecefVectorToEnu(v, reference);
      expect(Math.hypot(enu.e, enu.n, enu.u)).toBeCloseTo(Math.hypot(v.x, v.y, v.z), 9);
      expect(ecefDistance(enuVectorToEcef(enu, reference), v)).toBeLessThan(1e-9);
    }
  });

  it('ignores the reference height (rotation only)', () => {
    const v = { x: 1, y: 2, z: 3 };
    expect(ecefVectorToEnu(v, { lat: 10, lon: 20, height: 0 })).toEqual(
      ecefVectorToEnu(v, { lat: 10, lon: 20, height: 9_000 }),
    );
  });
});

describe('NED', () => {
  it('swaps north/east and flips up to down', () => {
    expect(enuToNed({ e: 1, n: 2, u: 3 })).toEqual({ n: 2, e: 1, d: -3 });
    expect(nedToEnu({ n: 2, e: 1, d: -3 })).toEqual({ e: 1, n: 2, u: 3 });
  });
});
