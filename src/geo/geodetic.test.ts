import { describe, expect, it } from 'vitest';
import { between, seededRandom } from '../test/random.ts';
import { ecefToGeodetic, geodeticToEcef } from './geodetic.ts';
import { ecefDistance, randomGeodetic } from './testUtils.ts';
import { MEAN_EARTH_RADIUS, WGS84_A, WGS84_B, WGS84_E2 } from './wgs84.ts';

const SUB_MM = 1e-3; // metres

describe('WGS84 constants', () => {
  it('derive the published semi-minor axis, eccentricity and mean radius', () => {
    expect(WGS84_B).toBeCloseTo(6_356_752.314245, 6);
    expect(WGS84_E2).toBeCloseTo(0.00669437999014, 14);
    expect(MEAN_EARTH_RADIUS).toBeCloseTo(6_371_008.7714, 4);
  });
});

describe('geodeticToEcef at reference points', () => {
  it.each([
    ['equator, prime meridian', { lat: 0, lon: 0, height: 0 }, { x: WGS84_A, y: 0, z: 0 }],
    ['equator, 90° E', { lat: 0, lon: 90, height: 0 }, { x: 0, y: WGS84_A, z: 0 }],
    ['equator, 180°', { lat: 0, lon: 180, height: 0 }, { x: -WGS84_A, y: 0, z: 0 }],
    [
      'equator, 90° W, 1 km up',
      { lat: 0, lon: -90, height: 1000 },
      { x: 0, y: -(WGS84_A + 1000), z: 0 },
    ],
    ['north pole', { lat: 90, lon: 0, height: 0 }, { x: 0, y: 0, z: WGS84_B }],
    [
      'south pole, 500 m up',
      { lat: -90, lon: 0, height: 500 },
      { x: 0, y: 0, z: -(WGS84_B + 500) },
    ],
  ])('%s', (_, geodetic, expected) => {
    expect(ecefDistance(geodeticToEcef(geodetic), expected)).toBeLessThan(1e-6);
  });

  it('puts 45° N at the ellipsoid radius of curvature formula', () => {
    const { x, z } = geodeticToEcef({ lat: 45, lon: 0, height: 0 });
    const n = WGS84_A / Math.sqrt(1 - WGS84_E2 / 2);
    expect(x).toBeCloseTo(n * Math.SQRT1_2, 6);
    expect(z).toBeCloseTo(n * (1 - WGS84_E2) * Math.SQRT1_2, 6);
  });
});

describe('ecefToGeodetic at reference points', () => {
  it.each([
    [
      { x: WGS84_A, y: 0, z: 0 },
      { lat: 0, lon: 0, height: 0 },
    ],
    [
      { x: 0, y: WGS84_A + 2500, z: 0 },
      { lat: 0, lon: 90, height: 2500 },
    ],
    [
      { x: 0, y: 0, z: WGS84_B + 100 },
      { lat: 90, lon: 0, height: 100 },
    ],
    [
      { x: 0, y: 0, z: -WGS84_B },
      { lat: -90, lon: 0, height: 0 },
    ],
  ])('converts %j', (ecef, expected) => {
    const result = ecefToGeodetic(ecef);
    expect(result.lat).toBeCloseTo(expected.lat, 12);
    expect(result.lon).toBeCloseTo(expected.lon, 12);
    expect(result.height).toBeCloseTo(expected.height, 6);
  });
});

describe('round trips', () => {
  it('geodetic → ECEF → geodetic agrees to under a millimetre for 10,000 random points', () => {
    let worst = 0;
    for (const point of randomGeodetic(10_000, 42)) {
      const back = ecefToGeodetic(geodeticToEcef(point));
      const error = ecefDistance(geodeticToEcef(back), geodeticToEcef(point));
      worst = Math.max(worst, error, Math.abs(back.height - point.height));
    }
    expect(worst).toBeLessThan(SUB_MM);
  });

  it('ECEF → geodetic → ECEF agrees to under a millimetre for 10,000 random points', () => {
    const random = seededRandom(7);
    let worst = 0;
    for (let i = 0; i < 10_000; i++) {
      // Random direction, radius from 6,300 km (below the surface) to 42,200 km.
      const z = between(random, -1, 1);
      const angle = between(random, 0, 2 * Math.PI);
      const radius = between(random, 6_300_000, 42_200_000);
      const r = Math.sqrt(1 - z * z) * radius;
      const ecef = { x: r * Math.cos(angle), y: r * Math.sin(angle), z: z * radius };
      worst = Math.max(worst, ecefDistance(geodeticToEcef(ecefToGeodetic(ecef)), ecef));
    }
    expect(worst).toBeLessThan(SUB_MM);
  });

  it('keeps latitude exact at the poles', () => {
    for (const lat of [90, -90]) {
      const back = ecefToGeodetic(geodeticToEcef({ lat, lon: 0, height: 12_345 }));
      expect(back.lat).toBe(lat);
      expect(back.height).toBeCloseTo(12_345, 6);
    }
  });
});
