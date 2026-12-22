import { beforeEach, describe, expect, it } from 'vitest';
import simulateJson from '../../test-vectors/api/simulate-response.json?raw';
import { seriesInfo } from '../flight/displayUnits.ts';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { toViewerTrajectory, SimulationResponseSchema } from '../simulation/api.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { addFileToComparison, addFromDesktopDialog, keepLoaded } from './actions.ts';
import type { DesktopBridge } from '../desktop/bridge.ts';
import { bare, formatDelta, unitLabel } from './format.ts';
import { initialCompareState, MAX_OVERLAYS, OVERLAY_COLORS, useCompareStore } from './store.ts';
import { delta, summarize } from './summary.ts';

const compare = () => useCompareStore.getState();
const km = seriesInfo('alt').units.si;

describe('summarize', () => {
  it('matches the simulator summary for its own trajectory', () => {
    const response = SimulationResponseSchema.parse(JSON.parse(simulateJson));
    const { rows, ...header } = response.trajectory;
    const parsed = toViewerTrajectory(header, rows);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    const s = summarize(parsed.trajectory);
    const want = response.summary;
    // Same haversine and radius as the simulator; the last sample is the impact point.
    expect(s.groundRangeM).toBeCloseTo(want.ground_range_m, 3);
    expect(s.flightTimeS).toBeCloseTo(want.flight_time_s, 6);
    // The highest output sample (every 5 s here) is at most the interpolated apogee, and close.
    const apogee = want.apogee_m ?? NaN;
    expect(s.apogeeM).toBeLessThanOrEqual(apogee);
    expect(s.apogeeM / apogee).toBeGreaterThan(0.999);
  });

  it('measures time from the first sample', () => {
    const t = makeTrajectory();
    const shifted = { ...t, samples: t.samples.map((s) => ({ ...s, t: s.t + 100 })) };
    expect(summarize(shifted)).toEqual(summarize(t));
  });

  it('gives signed differences', () => {
    const a = { apogeeM: 1000, apogeeTimeS: 10, groundRangeM: 500, flightTimeS: 60 };
    const b = { apogeeM: 1500, apogeeTimeS: 12, groundRangeM: 400, flightTimeS: 60 };
    expect(delta(b, a)).toEqual({ apogeeM: 500, groundRangeM: -100, flightTimeS: 0 });
  });
});

describe('formatDelta', () => {
  it('signs differences and shows rounding-to-zero as zero', () => {
    expect(formatDelta(1234, km)).toBe('+1.234 km');
    expect(formatDelta(-500, km)).toBe('-0.500 km');
    expect(formatDelta(0.0004, km)).toBe('0.000 km');
    expect(formatDelta(-0.0004, km)).toBe('0.000 km');
    expect(formatDelta(1234, bare(km))).toBe('+1.234');
    expect(unitLabel(km)).toBe(' (km)');
    expect(unitLabel(bare(km))).toBe('');
  });
});

describe('compare store', () => {
  beforeEach(() => {
    useCompareStore.setState(initialCompareState);
    useAppStore.setState(initialAppState);
  });

  const trajectory = (name: string) => ({ ...makeTrajectory(), name });

  it('assigns palette slots in order and keeps a color with its trajectory', () => {
    expect(compare().addOverlay(trajectory('A'), 'a.csv')).toBe(true);
    expect(compare().addOverlay(trajectory('B'), 'b.csv')).toBe(true);
    expect(compare().overlays.map((o) => o.color)).toEqual(OVERLAY_COLORS.slice(0, 2));
    compare().removeOverlay(compare().overlays[0]?.id ?? -1);
    // B keeps its color; C takes the slot A freed.
    expect(compare().addOverlay(trajectory('C'), 'c.csv')).toBe(true);
    expect(compare().overlays.map((o) => [o.name, o.color])).toEqual([
      ['B', OVERLAY_COLORS[1]],
      ['C', OVERLAY_COLORS[0]],
    ]);
  });

  it(`refuses duplicates and more than ${String(MAX_OVERLAYS)} trajectories`, () => {
    const t = trajectory('Same');
    expect(compare().addOverlay(t, 'x')).toBe(true);
    expect(compare().addOverlay(t, 'x')).toBe(false);
    expect(compare().notice).toMatch(/already in the comparison/);
    for (const name of ['B', 'C']) compare().addOverlay(trajectory(name), name);
    expect(compare().addOverlay(trajectory('D'), 'd')).toBe(false);
    expect(compare().notice).toMatch(/At most 3/);
    expect(compare().overlays).toHaveLength(MAX_OVERLAYS);
    compare().clear();
    expect(compare().overlays).toEqual([]);
  });

  it('keeps the loaded trajectory with its summary', () => {
    expect(keepLoaded()).toBe(false);
    const t = trajectory('Loaded');
    useAppStore.getState().loadTrajectory(t, 'loaded.csv');
    expect(keepLoaded()).toBe(true);
    expect(compare().overlays[0]).toMatchObject({ name: 'Loaded', sourceName: 'loaded.csv' });
    expect(compare().overlays[0]?.summary).toEqual(summarize(t));
  });

  it('adds a file, or says why it cannot', async () => {
    const csv = [
      '# name: Extra',
      '# epoch: 2026-06-01T15:00:00Z',
      '# height_reference: WGS84_ELLIPSOID',
      't_s,lat_deg,lon_deg,alt_m',
      '0,40,-80,100',
      '10,40.01,-80,900',
    ].join('\n');
    expect(await addFileToComparison(new File([csv], 'extra.csv'))).toBe(true);
    expect(compare().overlays[0]).toMatchObject({ sourceName: 'extra.csv' });
    expect(await addFileToComparison(new File(['nonsense'], 'bad.csv'))).toBe(false);
    expect(compare().notice).toMatch(/^Could not add “bad.csv”: /);
  });

  it('adds a file picked in the desktop app’s native dialog', async () => {
    const csv = new TextEncoder().encode(
      [
        '# name: Desktop pick',
        '# epoch: 2026-06-01T15:00:00Z',
        '# height_reference: WGS84_ELLIPSOID',
        't_s,lat_deg,lon_deg,alt_m',
        '0,40,-80,100',
        '10,40.01,-80,900',
      ].join('\n'),
    );
    const bridge = (result: Awaited<ReturnType<DesktopBridge['openTrajectoryFile']>>) =>
      ({
        platform: 'darwin',
        openTrajectoryFile: () => Promise.resolve(result),
        onOpenTrajectoryRequest: () => () => undefined,
      }) as DesktopBridge;
    expect(await addFromDesktopDialog(bridge(null))).toBe(false);
    expect(
      await addFromDesktopDialog(bridge({ ok: false, name: 'hosts', error: 'Only .csv' })),
    ).toBe(false);
    expect(compare().notice).toBe('Could not add “hosts”: Only .csv');
    expect(await addFromDesktopDialog(bridge({ ok: true, name: 'pick.csv', data: csv }))).toBe(
      true,
    );
    expect(compare().overlays.at(-1)).toMatchObject({ name: 'Desktop pick' });
  });
});
