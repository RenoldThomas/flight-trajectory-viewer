import { describe, expect, it } from 'vitest';
import vectors from '../../test-vectors/flight.json';
import { makeTrajectory } from '../test/fixtures.ts';
import { parseCsvTrajectory } from '../trajectory/parse.ts';
import { decimateMinMax } from './decimate.ts';
import { PA_PER_PSF, SERIES, formatValue, seriesInfo } from './displayUnits.ts';
import { deriveEvents, simulationEvents } from './events.ts';
import { exportFileName, flightDataToCsv, formatCell } from './exportCsv.ts';
import { computeFlightData } from './flightData.ts';

const climbAndDescend = makeTrajectory({
  samples: [0, 1, 2, 3, 4].map((t) => ({
    t,
    lat: 40,
    lon: -80 + t * 0.001,
    alt: 1000 + 100 * t * (4 - t),
    velEnu: { e: 85, n: 0, u: 100 * (4 - 2 * t) },
  })),
});

describe('events', () => {
  it('derives apogee and max q only from peaks inside the data', () => {
    const events = deriveEvents(computeFlightData(climbAndDescend));
    expect(events.map((e) => [e.name, e.t, e.source])).toEqual([['apogee', 2, 'derived']]);
  });

  it('labels simulator events', () => {
    expect(simulationEvents(vectors.run.events).map((e) => e.label)).toEqual([
      'Rail exit',
      'Max q',
      'Burnout',
      'Apogee',
      'Impact',
    ]);
  });
});

describe('decimateMinMax', () => {
  it('returns short series unchanged', () => {
    const x = new Float64Array([0, 1, 2]);
    expect(decimateMinMax(x, x, 10).x).toBe(x);
  });

  it('keeps every bucket extreme, in time order, and NaN-only buckets as gaps', () => {
    const n = 1000;
    const x = Float64Array.from({ length: n }, (_, i) => i);
    const y = Float64Array.from({ length: n }, (_, i) =>
      i === 777 ? 50 : i >= 900 ? NaN : Math.sin(i / 50),
    );
    const out = decimateMinMax(x, y, 100);
    expect(out.x.length).toBeLessThanOrEqual(100);
    expect(Math.max(...Array.from(out.y).filter(Number.isFinite))).toBe(50);
    expect(Array.from(out.x)).toEqual([...out.x].sort((a, b) => a - b));
    expect(Array.from(out.y).some(Number.isNaN)).toBe(true);
  });
});

describe('display units', () => {
  it('converts with exact factors', () => {
    expect(PA_PER_PSF).toBeCloseTo(47.880259, 6);
    const alt = seriesInfo('alt').units;
    expect(formatValue(124_730.84, alt.si)).toBe('124.731 km');
    expect(formatValue(3048, alt.imperial)).toBe('10,000 ft');
    expect(formatValue(1852, seriesInfo('groundRange').units.imperial)).toBe('1.000 nmi');
    expect(formatValue(5.4437, seriesInfo('mach').units.si)).toBe('5.444');
    expect(formatValue(-0.001, seriesInfo('flightPathAngle').units.si)).toBe('0.00°');
    expect(formatValue(NaN, seriesInfo('speed').units.si)).toBe('—');
  });

  it('covers the seven dashboard charts once each', () => {
    expect(SERIES.map((s) => s.key)).toEqual([
      'alt',
      'groundRange',
      'speed',
      'mach',
      'flightPathAngle',
      'dynamicPressure',
      'acceleration',
    ]);
  });
});

describe('CSV export', () => {
  const data = computeFlightData(climbAndDescend);

  it('formats cells without -0, NaN or trailing zeros', () => {
    expect(formatCell(-0.00001, 4)).toBe('0');
    expect(formatCell(NaN, 4)).toBe('');
    expect(formatCell(12.5, 4)).toBe('12.5');
    expect(formatCell(100, 2)).toBe('100');
  });

  it.each(['si', 'imperial'] as const)(
    'writes a %s file that loads back into the viewer',
    (system) => {
      const csv = flightDataToCsv(climbAndDescend, data, system, 'test\ninjected');
      expect(csv).toContain('# Exported by Flight Trajectory Viewer from: test injected');
      const header = csv.split('\n').find((line) => line.startsWith('t_s'));
      expect(header).toBe(
        system === 'si'
          ? 't_s,lat_deg,lon_deg,alt_m,ve_mps,vn_mps,vu_mps,ground_range_km,speed_mps,mach,flight_path_angle_deg,q_kpa,accel_mps2'
          : 't_s,lat_deg,lon_deg,alt_ft,ve_fps,vn_fps,vu_fps,ground_range_nmi,speed_fps,mach,flight_path_angle_deg,q_psf,accel_fps2',
      );
      const back = parseCsvTrajectory(csv);
      if (!back.ok) throw new Error(back.errors.join('\n'));
      expect(back.warnings).toHaveLength(6); // the derived columns are ignored on import
      back.trajectory.samples.forEach((s, i) => {
        const original = climbAndDescend.samples[i];
        expect(s.alt).toBeCloseTo(original?.alt ?? NaN, 3);
        expect(s.velEnu?.u).toBeCloseTo(original?.velEnu?.u ?? NaN, 3);
      });
      expect(back.trajectory.name).toBe(climbAndDescend.name);
    },
  );

  it('names the file after the trajectory', () => {
    expect(exportFileName('Sounding rocket (synthetic)')).toBe('sounding-rocket-synthetic.csv');
    expect(exportFileName('***')).toBe('trajectory.csv');
  });
});
