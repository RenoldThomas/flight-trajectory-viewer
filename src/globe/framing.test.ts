import { describe, expect, it } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import { initialView, sideViewHeading } from './framing.ts';

const flight = (toLat: number, toLon: number) =>
  makeTrajectory({
    samples: [
      { t: 0, lat: 40, lon: -80, alt: 0 },
      { t: 1, lat: toLat, lon: toLon, alt: 0 },
    ],
  });

describe('sideViewHeading', () => {
  it.each([
    ['east', 40, -79.9, 0],
    ['north', 40.1, -80, (3 * Math.PI) / 2],
    ['west', 40, -80.1, Math.PI],
    ['south', 39.9, -80, Math.PI / 2],
  ])('looks across a flight heading %s so it moves left to right', (_, lat, lon, expected) => {
    expect(sideViewHeading(flight(lat, lon))).toBeCloseTo(expected, 6);
  });

  it('defaults to north for an almost vertical flight', () => {
    expect(sideViewHeading(flight(40.0001, -80))).toBe(0);
  });
});

describe('initialView', () => {
  it('tilts down and lets Cesium choose the distance', () => {
    const view = initialView(flight(40, -79.9));
    expect(view.pitch).toBeLessThan(0);
    expect(view.range).toBe(0);
  });
});
