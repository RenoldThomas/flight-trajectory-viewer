import { Cartesian3, Cartographic, Color, JulianDate, type Entity } from 'cesium';
import { describe, expect, it } from 'vitest';
import { summarize } from '../compare/summary.ts';
import { EnsembleResponseSchema } from '../simulation/api.ts';
import { recorded } from '../test/simServer.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import {
  buildEnsembleEntities,
  buildOverlayEntities,
  MAX_OVERLAY_POINTS,
} from './overlayEntities.ts';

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

describe('buildEnsembleEntities', () => {
  const result = EnsembleResponseSchema.parse(recorded.ensemble);

  it('draws every run that flew, plus the nominal path and its label', () => {
    const entities = buildEnsembleEntities(result, 'ensemble-1');
    const runs = entities.filter((e) => e.id.startsWith('ensemble-1-run-'));
    expect(runs).toHaveLength(result.runs.filter((r) => r.path.length >= 2).length);
    const nominal = entities.find((e) => e.id === 'ensemble-1-nominal');
    expect(positionsOf(nominal)).toHaveLength(result.nominal.path.length);
    const label = entities.find((e) => e.id === 'ensemble-1-nominal-label');
    expect(label?.label?.text?.getValue(now)).toBe(`${result.name}: nominal`);
    const top = Math.max(...result.nominal.path.map((p) => p[3]));
    expect(heightOf(label?.position?.getValue(now) as Cartesian3)).toBeCloseTo(top, 3);
  });

  it('skips runs that could not fly', () => {
    const [run] = result.runs;
    if (!run) throw new Error('fixture has no runs');
    const failed = { ...result, runs: [{ ...run, path: [], summary: null }] };
    const ids = buildEnsembleEntities(failed, 'e').map((e) => e.id);
    expect(ids.filter((id) => id.includes('-run-'))).toEqual([]);
  });
});
