import { Cartesian3, Matrix4, Transforms } from 'cesium';
import { describe, expect, it } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import { LIMITS } from '../trajectory/model.ts';
import { chaseHeading, chaseRange } from './chaseCamera.ts';

/** Builds an ECEF velocity from East/North/Up components at `position`. */
function ecefVelocity(position: Cartesian3, east: number, north: number, up: number): Cartesian3 {
  const enuToEcef = Transforms.eastNorthUpToFixedFrame(position);
  return Matrix4.multiplyByPointAsVector(
    enuToEcef,
    new Cartesian3(east, north, up),
    new Cartesian3(),
  );
}

describe('chaseHeading', () => {
  const position = Cartesian3.fromDegrees(-80, 40, 1000);

  it.each([
    ['north', 0, 10, 0],
    ['east', 10, 0, Math.PI / 2],
    ['south', 0, -10, Math.PI],
    ['west', -10, 0, (3 * Math.PI) / 2],
  ])('points %s for that velocity', (_, east, north, expected) => {
    expect(chaseHeading(position, ecefVelocity(position, east, north, 3), 0)).toBeCloseTo(
      expected,
      9,
    );
  });

  it('keeps the previous heading when moving almost straight up', () => {
    expect(chaseHeading(position, ecefVelocity(position, 0.1, 0.1, 500), 1.23)).toBe(1.23);
  });

  it('keeps the previous heading without a velocity', () => {
    expect(chaseHeading(position, undefined, 0.5)).toBe(0.5);
  });
});

describe('chaseRange', () => {
  it('stays at the 60 m minimum for a tiny trajectory', () => {
    expect(chaseRange(makeTrajectory())).toBe(60);
  });

  it('scales with extent and caps at 15 km', () => {
    const wide = makeTrajectory({
      samples: [
        { t: 0, lat: 0, lon: 0, alt: 0 },
        { t: 1, lat: 0, lon: 0, alt: 100_000 },
      ],
    });
    expect(chaseRange(wide)).toBeCloseTo(3000, 6);

    const huge = makeTrajectory({
      samples: [
        { t: 0, lat: 0, lon: 0, alt: 0 },
        { t: 1, lat: 10, lon: 10, alt: 0 },
      ],
    });
    expect(chaseRange(huge)).toBe(15_000);
  });

  it('handles a trajectory at the 1,000,000-sample limit', () => {
    // Regression: Math.max(...values) overflowed the call stack here.
    const samples = Array.from({ length: LIMITS.maxSamples }, (_, i) => ({
      t: i,
      lat: 0,
      lon: 0,
      alt: i === LIMITS.maxSamples - 1 ? 100_000 : 0,
    }));
    expect(chaseRange(makeTrajectory({ samples }))).toBeCloseTo(3000, 6);
  });
});
