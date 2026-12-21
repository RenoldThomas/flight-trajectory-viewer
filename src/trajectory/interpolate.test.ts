import { describe, expect, it } from 'vitest';
import { geodeticToEcef } from '../geo/geodetic.ts';
import { ecefDistance } from '../geo/testUtils.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { positionAt, segmentIndex } from './interpolate.ts';

const { samples } = makeTrajectory(); // t = 0, 5, 10
const ecefOf = (i: number) => {
  const s = samples[i];
  if (!s) throw new Error('no sample');
  return geodeticToEcef({ lat: s.lat, lon: s.lon, height: s.alt });
};

describe('segmentIndex', () => {
  it.each([
    [-5, 0],
    [0, 0],
    [4.9, 0],
    [5, 1],
    [9.99, 1],
    [10, 1],
    [50, 1],
  ])('time %d → segment %d', (time, index) => {
    expect(segmentIndex(samples, time)).toBe(index);
  });

  it('finds segments in a long trajectory', () => {
    const long = Array.from({ length: 100_000 }, (_, i) => ({
      t: i * 0.5,
      lat: 0,
      lon: 0,
      alt: 0,
    }));
    expect(segmentIndex(long, 12_345.7)).toBe(24_691);
  });
});

describe('positionAt', () => {
  it('hits samples exactly', () => {
    expect(ecefDistance(positionAt(samples, 5), ecefOf(1))).toBeLessThan(1e-9);
  });

  it('interpolates halfway in ECEF', () => {
    const a = ecefOf(0);
    const b = ecefOf(1);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
    expect(ecefDistance(positionAt(samples, 2.5), mid)).toBeLessThan(1e-9);
  });

  it('holds the first and last positions outside the time range', () => {
    expect(ecefDistance(positionAt(samples, -100), ecefOf(0))).toBeLessThan(1e-9);
    expect(ecefDistance(positionAt(samples, 100), ecefOf(2))).toBeLessThan(1e-9);
  });
});
