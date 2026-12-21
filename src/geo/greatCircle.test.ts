import { describe, expect, it } from 'vitest';
import { compassPoint, greatCircleDistance, initialBearing } from './greatCircle.ts';
import { MEAN_EARTH_RADIUS } from './wgs84.ts';

const R = MEAN_EARTH_RADIUS;

describe('greatCircleDistance', () => {
  it.each([
    ['1° along the equator', { lat: 0, lon: 0 }, { lat: 0, lon: 1 }, (R * Math.PI) / 180],
    ['equator to pole', { lat: 0, lon: 0 }, { lat: 90, lon: 0 }, (R * Math.PI) / 2],
    ['antipodes', { lat: 0, lon: 0 }, { lat: 0, lon: 180 }, R * Math.PI],
    [
      'across the antimeridian',
      { lat: 0, lon: 179.5 },
      { lat: 0, lon: -179.5 },
      (R * Math.PI) / 180,
    ],
    ['same point', { lat: 40, lon: -80 }, { lat: 40, lon: -80 }, 0],
  ])('%s', (_, from, to, expected) => {
    expect(greatCircleDistance(from, to)).toBeCloseTo(expected, 6);
  });

  it('is symmetric', () => {
    const a = { lat: 37.84, lon: -75.48 };
    const b = { lat: 40.44, lon: -79.99 };
    expect(greatCircleDistance(a, b)).toBeCloseTo(greatCircleDistance(b, a), 9);
  });

  it('accepts a custom radius', () => {
    expect(greatCircleDistance({ lat: 0, lon: 0 }, { lat: 0, lon: 90 }, 1)).toBeCloseTo(
      Math.PI / 2,
      12,
    );
  });
});

describe('initialBearing', () => {
  it.each([
    ['north', { lat: 1, lon: 0 }, 0],
    ['east', { lat: 0, lon: 1 }, 90],
    ['south', { lat: -1, lon: 0 }, 180],
    ['west', { lat: 0, lon: -1 }, 270],
    ['north-east', { lat: 0.001, lon: 0.001 }, 45],
  ])('due %s from the origin', (_, to, expected) => {
    expect(initialBearing({ lat: 0, lon: 0 }, to)).toBeCloseTo(expected, 6);
  });

  it('starts north-east on the great circle from New York-ish to London-ish', () => {
    // Great circles from mid-latitudes curve poleward, so the initial bearing is well north of the
    // rhumb-line bearing (~78°).
    const bearing = initialBearing({ lat: 40.7, lon: -74 }, { lat: 51.5, lon: -0.1 });
    expect(bearing).toBeGreaterThan(45);
    expect(bearing).toBeLessThan(60);
  });

  it('returns 0 for coincident points', () => {
    expect(initialBearing({ lat: 12, lon: 34 }, { lat: 12, lon: 34 })).toBe(0);
  });
});

describe('compassPoint', () => {
  it.each([
    [0, 'N'],
    [11.2, 'N'],
    [11.3, 'NNE'],
    [112.5, 'ESE'],
    [180, 'S'],
    [349, 'N'],
    [-90, 'W'],
  ])('%d° is %s', (bearing, label) => {
    expect(compassPoint(bearing)).toBe(label);
  });
});
