import { describe, expect, it } from 'vitest';
import vectors from '../../test-vectors/flight.json';
import { makeTrajectory } from '../test/fixtures.ts';
import type { Trajectory } from '../trajectory/model.ts';
import { parseTrajectoryJson } from '../trajectory/parse.ts';
import { isa } from './atmosphere.ts';
import {
  argMax,
  computeFlightData,
  derivativeAt,
  segmentAt,
  valueAt,
  type FlightData,
} from './flightData.ts';

const { columns, rows, events } = vectors.run;
const column = (name: string) => rows.map((row) => row[columns.indexOf(name)] as number);
const burnout = events.find((e) => e.name === 'burnout')?.t_s ?? Number.NaN;

/** The simulator's run as the viewer would load it, with or without the velocity columns. */
function simulatedRun(withVelocity: boolean): Trajectory {
  const keep = [
    't_s',
    'lat_deg',
    'lon_deg',
    'alt_m',
    ...(withVelocity ? ['ve_mps', 'vn_mps', 'vu_mps'] : []),
  ];
  const result = parseTrajectoryJson({
    format: 'flight-trajectory/v1',
    name: 'Default scenario',
    vehicle: 'sounding-rocket',
    epoch: '2026-06-01T15:00:00Z',
    height_reference: 'WGS84_ELLIPSOID',
    columns: keep,
    rows: rows.map((row) => keep.map((c) => row[columns.indexOf(c)])),
  });
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.trajectory;
}

function maxError(
  got: Float64Array,
  want: readonly number[],
  skip: (t: number) => boolean = () => false,
) {
  let worst = 0;
  want.forEach((w, i) => {
    if (!skip(column('t_s')[i] as number))
      worst = Math.max(worst, Math.abs((got[i] as number) - w));
  });
  return worst;
}

describe('isa (port of the simulator atmosphere)', () => {
  it.each(vectors.atmosphere)('matches the Python model at $alt_m m', (ref) => {
    const state = isa(ref.alt_m);
    expect(state.temperatureK).toBeCloseTo(ref.temperature_k, 9);
    expect(state.pressurePa / ref.pressure_pa).toBeCloseTo(1, 12);
    expect(state.densityKgM3 / ref.density_kg_m3).toBeCloseTo(1, 12);
    expect(state.speedOfSoundMps).toBeCloseTo(ref.speed_of_sound_mps, 9);
  });

  it('gives the sea-level standard values', () => {
    expect(isa(0)).toMatchObject({ temperatureK: 288.15, pressurePa: 101_325 });
    expect(isa(0).densityKgM3).toBeCloseTo(1.225, 3);
  });
});

describe('derivativeAt', () => {
  it('is exact for a quadratic on an uneven grid inside, first order at the ends', () => {
    const t = [0, 0.5, 2, 2.25, 4];
    const y = t.map((x) => 3 * x * x - 2 * x + 1);
    for (let i = 1; i < t.length - 1; i++) {
      expect(derivativeAt(t, y, i)).toBeCloseTo(6 * (t[i] as number) - 2, 10);
    }
    const at = (i: number) => y[i] as number;
    expect(derivativeAt(t, y, 0)).toBeCloseTo((at(1) - at(0)) / 0.5, 12);
    expect(derivativeAt(t, y, 4)).toBeCloseTo((at(4) - at(3)) / 1.75, 12);
  });
});

describe('computeFlightData against the simulator (test-vectors/flight.json)', () => {
  const data = computeFlightData(simulatedRun(true));

  it('keeps the samples and their velocity', () => {
    expect(data.length).toBe(rows.length);
    expect(data.velocitySource).toBe('samples');
    expect(Array.from(data.ve)).toEqual(column('ve_mps'));
  });

  it('matches the simulator Mach and dynamic pressure (still air) to output rounding', () => {
    expect(maxError(data.mach, column('mach'))).toBeLessThan(1e-5);
    expect(maxError(data.dynamicPressure, column('q_pa'))).toBeLessThan(0.05);
  });

  it('matches the simulator specific force within 1% except at the burnout sample', () => {
    const want = column('accel_mps2');
    want.forEach((w, i) => {
      const t = column('t_s')[i] as number;
      const tolerance = Math.abs(t - burnout) < 0.25 ? 1 : 0.01 * w + 0.05;
      expect(Math.abs((data.acceleration[i] as number) - w), `t=${String(t)}`).toBeLessThan(
        tolerance,
      );
    });
  });

  it('reads near zero in the vacuum coast and the apogee is the maximum height', () => {
    const coast = column('t_s').findIndex((t) => t > 150);
    expect(data.acceleration[coast]).toBeLessThan(0.01);
    const apogee = events.find((e) => e.name === 'apogee');
    expect(data.t[argMax(data.alt)]).toBeCloseTo(apogee?.t_s ?? 0, 0);
  });

  it('derives velocity from position when the file has none', () => {
    const derived = computeFlightData(simulatedRun(false));
    expect(derived.velocitySource).toBe('derived');
    // Away from the launch (one-sided difference) and the thrust cut-off; measured max 0.55 m/s.
    const skip = (t: number) => t < 1 || Math.abs(t - burnout) < 1;
    expect(
      maxError(
        derived.speed,
        column('t_s').map((_, i) => data.speed[i] as number),
        skip,
      ),
    ).toBeLessThan(1);
    expect(maxError(derived.mach, column('mach'), skip)).toBeLessThan(3e-3); // 1 m/s at the speed of sound
  });
});

describe('computeFlightData basics', () => {
  it('measures flight-path angle, ground range, and leaves the angle undefined at rest', () => {
    const data = computeFlightData(
      makeTrajectory({
        samples: [
          { t: 0, lat: 0, lon: 0, alt: 0, velEnu: { e: 0, n: 0, u: 0 } },
          { t: 1, lat: 0, lon: 0, alt: 10, velEnu: { e: 0, n: 0, u: 10 } },
          { t: 2, lat: 0, lon: 0.001, alt: 10, velEnu: { e: 100, n: 0, u: 0 } },
          { t: 3, lat: 0, lon: 0.002, alt: 110, velEnu: { e: 100, n: 0, u: 100 } },
        ],
      }),
    );
    const angles = Array.from(data.flightPathAngle);
    expect(angles[0]).toBeNaN();
    expect(angles[1]).toBeCloseTo(90, 9);
    expect(angles[2]).toBeCloseTo(0, 9);
    expect(angles[3]).toBeCloseTo(45, 9);
    expect(data.groundRange[0]).toBe(0);
    expect(data.groundRange[3]).toBeCloseTo(222.39, 1); // 0.002° of longitude on the equator
    expect(data.speed[3]).toBeCloseTo(Math.SQRT2 * 100, 9);
  });
});

describe('valueAt and segmentAt', () => {
  const data = { length: 3, t: new Float64Array([0, 10, 20]) } as FlightData;
  const values = new Float64Array([0, 100, NaN]);

  it('interpolates linearly and holds at the ends', () => {
    expect(segmentAt(data.t, -5)).toBe(0);
    expect(segmentAt(data.t, 25)).toBe(1);
    expect(valueAt(data, values, 2.5)).toBe(25);
    expect(valueAt(data, values, -1)).toBe(0);
  });

  it('uses the nearer sample next to an undefined value', () => {
    expect(valueAt(data, values, 12)).toBe(100);
    expect(valueAt(data, values, 18)).toBeNaN();
  });

  it('finds the largest finite value', () => {
    expect(argMax(new Float64Array([1, NaN, 3, 2]))).toBe(2);
    expect(argMax(new Float64Array([NaN]))).toBe(-1);
  });
});
