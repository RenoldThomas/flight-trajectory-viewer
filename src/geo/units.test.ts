import { describe, expect, it } from 'vitest';
import {
  degToRad,
  ftToM,
  knotsToMps,
  mToFt,
  mToNmi,
  mpsToKnots,
  nmiToM,
  radToDeg,
  wrapDegrees360,
} from './units.ts';

describe('unit conversions', () => {
  it('use the exact international definitions', () => {
    expect(ftToM(1)).toBe(0.3048);
    expect(nmiToM(1)).toBe(1852);
    expect(knotsToMps(3600)).toBeCloseTo(1852, 9);
    expect(degToRad(180)).toBe(Math.PI);
  });

  it.each([
    ['ft', ftToM, mToFt],
    ['knots', knotsToMps, mpsToKnots],
    ['nmi', nmiToM, mToNmi],
    ['degrees', degToRad, radToDeg],
  ])('round-trips %s', (_, forward, back) => {
    for (const value of [0, 1, -42.5, 12_345.678]) {
      expect(back(forward(value))).toBeCloseTo(value, 9);
    }
  });

  it.each([
    [0, 0],
    [360, 0],
    [-90, 270],
    [725, 5],
  ])('wraps %d° to %d°', (input, expected) => {
    expect(wrapDegrees360(input)).toBe(expected);
  });
});
