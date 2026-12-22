import { Cartesian3, Cartographic, Color, JulianDate, type Entity } from 'cesium';
import { describe, expect, it } from 'vitest';
import { summarize } from '../compare/summary.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { buildOverlayEntities, MAX_OVERLAY_POINTS } from './overlayEntities.ts';

const now = JulianDate.now();
const positionsOf = (entity: Entity | undefined) =>
  entity?.polyline?.positions?.getValue(now) as Cartesian3[];
const heightOf = (p: Cartesian3) => Cartographic.fromCartesian(p).height;

describe('buildOverlayEntities', () => {
  const trajectory = makeTrajectory({ name: 'Other flight' });
  const overlay = {
    id: 7,
    name: 'Other flight',
    sourceName: 'other.csv',
    color: '#338ced',
    trajectory,
    summary: summarize(trajectory),
  };

  it('draws the path in the overlay color and names it at its apogee', () => {
    const [path, label] = buildOverlayEntities(overlay);
    expect(path?.id).toBe('overlay-7-path');
    expect(positionsOf(path)).toHaveLength(trajectory.samples.length);
    const color = path?.polyline?.material.getValue(now) as { color: Color };
    expect(color.color.equals(Color.fromCssColorString('#338ced'))).toBe(true);
    expect(label?.label?.text?.getValue(now)).toBe('Other flight');
    const at = label?.position?.getValue(now) as Cartesian3;
    expect(heightOf(at)).toBeCloseTo(1050, 3);
  });

  it(`downsamples long paths to ${String(MAX_OVERLAY_POINTS)} points`, () => {
    const samples = Array.from({ length: 12_000 }, (_, i) => ({
      t: i,
      lat: 40,
      lon: -80 + i * 1e-5,
      alt: 100 + i,
    }));
    const long = makeTrajectory({ samples });
    const [path] = buildOverlayEntities({ ...overlay, trajectory: long, summary: summarize(long) });
    expect(positionsOf(path)).toHaveLength(MAX_OVERLAY_POINTS);
  });
});
