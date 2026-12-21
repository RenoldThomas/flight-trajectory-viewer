import { Cartesian3, Cartographic, JulianDate, type Property } from 'cesium';
import { describe, expect, it } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import {
  MAX_POLYLINE_POINTS,
  buildTrajectoryEntities,
  decimate,
  surfacePointBelow,
  trailResolutionSeconds,
} from './trajectoryEntities.ts';

// These tests use real CesiumJS math classes, which work without WebGL.

const at = (epoch: JulianDate, seconds: number) =>
  JulianDate.addSeconds(epoch, seconds, new JulianDate());

function valueOf(property: Property | undefined, time: JulianDate): unknown {
  if (!property) throw new Error('missing property');
  return property.getValue(time);
}

const heightOf = (position: Cartesian3) => Cartographic.fromCartesian(position).height;

describe('decimate', () => {
  it('returns a copy when already short enough', () => {
    const items = [1, 2, 3];
    const result = decimate(items, 5);
    expect(result).toEqual(items);
    expect(result).not.toBe(items);
  });

  it('keeps the first and last items and returns exactly maxCount', () => {
    const items = Array.from({ length: 1001 }, (_, i) => i);
    const result = decimate(items, 11);
    expect(result).toHaveLength(11);
    expect(result[0]).toBe(0);
    expect(result.at(-1)).toBe(1000);
    expect(result[5]).toBe(500);
  });

  it('rejects maxCount below 2', () => {
    expect(() => decimate([1, 2, 3], 1)).toThrow(RangeError);
  });
});

describe('trailResolutionSeconds', () => {
  it('uses the median sample spacing', () => {
    expect(trailResolutionSeconds(makeTrajectory().samples)).toBe(5);
  });

  it('coarsens very long flights to bound the trail size', () => {
    const samples = Array.from({ length: 100_001 }, (_, i) => ({
      t: i * 0.1,
      lat: 0,
      lon: 0,
      alt: 0,
    }));
    expect(trailResolutionSeconds(samples)).toBeCloseTo(10_000 / 5_000, 9);
  });
});

describe('surfacePointBelow', () => {
  it('drops a point to height 0 at the same latitude and longitude', () => {
    const above = Cartesian3.fromDegrees(-80, 40, 1234);
    const below = surfacePointBelow(above);
    expect(heightOf(below)).toBeCloseTo(0, 6);
    expect(Cartesian3.distance(above, below)).toBeCloseTo(1234, 6);
  });
});

describe('buildTrajectoryEntities', () => {
  const trajectory = makeTrajectory();
  const built = buildTrajectoryEntities(trajectory, 'traj-1');

  it('maps sample times onto the epoch', () => {
    expect(JulianDate.toIso8601(built.start)).toBe('2026-06-01T15:00:00Z');
    expect(JulianDate.secondsDifference(built.stop, built.start)).toBeCloseTo(10, 9);
  });

  it('places the vehicle exactly on each sample', () => {
    trajectory.samples.forEach((sample) => {
      const actual = valueOf(built.vehicle.position, at(built.epoch, sample.t)) as Cartesian3;
      const expected = Cartesian3.fromDegrees(sample.lon, sample.lat, sample.alt);
      expect(Cartesian3.distance(actual, expected)).toBeLessThan(1e-6);
    });
  });

  it('interpolates between samples', () => {
    const mid = valueOf(built.vehicle.position, at(built.epoch, 2.5)) as Cartesian3;
    expect(heightOf(mid)).toBeCloseTo(1012.5, 0);
  });

  it('is only available during the flight', () => {
    expect(built.vehicle.isAvailable(at(built.epoch, -1))).toBe(false);
    expect(built.vehicle.isAvailable(at(built.epoch, 5))).toBe(true);
    expect(built.vehicle.isAvailable(at(built.epoch, 11))).toBe(false);
  });

  it('draws the drop line from the vehicle to the surface below it', () => {
    const time = at(built.epoch, 5);
    const [top, bottom] = valueOf(built.dropLine.polyline?.positions, time) as Cartesian3[];
    if (!top || !bottom) throw new Error('expected two drop-line points');
    expect(heightOf(top)).toBeCloseTo(1025, 3);
    expect(heightOf(bottom)).toBeCloseTo(0, 3);
  });

  it('puts the ground track at height 0 and clamps it to the ground', () => {
    const positions = valueOf(built.groundTrack.polyline?.positions, built.start) as Cartesian3[];
    expect(positions).toHaveLength(3);
    expect(positions.every((p) => Math.abs(heightOf(p)) < 1e-3)).toBe(true);
    expect(valueOf(built.groundTrack.polyline?.clampToGround, built.start)).toBe(true);
  });

  it('prefixes entity ids so several trajectories can coexist', () => {
    expect(built.all.map((e) => e.id)).toEqual([
      'traj-1-path',
      'traj-1-ground-track',
      'traj-1-drop-line',
      'traj-1-vehicle',
    ]);
  });

  it('caps the static polylines at MAX_POLYLINE_POINTS', () => {
    const samples = Array.from({ length: MAX_POLYLINE_POINTS * 2 }, (_, i) => ({
      t: i,
      lat: 40,
      lon: -80 + i * 1e-6,
      alt: 100,
    }));
    const big = buildTrajectoryEntities(makeTrajectory({ samples }), 'big');
    const positions = valueOf(big.path.polyline?.positions, big.start) as Cartesian3[];
    expect(positions).toHaveLength(MAX_POLYLINE_POINTS);
  });
});
