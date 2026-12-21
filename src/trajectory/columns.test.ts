import { describe, expect, it } from 'vitest';
import { resolveColumns } from './columns.ts';

describe('resolveColumns', () => {
  it('maps unit-suffixed headers to quantities and conversion factors', () => {
    const result = resolveColumns([
      't_ms',
      'lat_rad',
      'lon_deg',
      'alt_ft',
      've_kn',
      'vn_fps',
      'vu_mps',
    ]);
    if (!result.ok) throw new Error(result.errors.join('; '));

    const { columns, hasVelocity, width } = result.layout;
    expect(width).toBe(7);
    expect(hasVelocity).toBe(true);
    expect(columns.t?.factor).toBe(0.001);
    expect(columns.lat?.factor).toBeCloseTo(57.29577951308232, 12);
    expect(columns.alt?.factor).toBe(0.3048);
    expect(columns.ve?.factor).toBeCloseTo(0.514444, 6);
    expect(columns.vu?.index).toBe(6);
  });

  it('is case-insensitive and ignores surrounding spaces', () => {
    const result = resolveColumns([' T_S ', 'Lat_Deg', 'LON_DEG', 'alt_KM']);
    expect(result.ok).toBe(true);
  });

  it('allows trajectories without velocity columns', () => {
    const result = resolveColumns(['t_s', 'lat_deg', 'lon_deg', 'alt_m']);
    expect(result.ok && result.layout.hasVelocity).toBe(false);
  });

  it('warns about and ignores unrecognized columns', () => {
    const result = resolveColumns(['t_s', 'lat_deg', 'lon_deg', 'alt_m', 'mach']);
    expect(result).toMatchObject({
      ok: true,
      warnings: ['Ignoring column "mach" (not a recognized quantity)'],
    });
  });

  it.each([
    [['t_s', 'lat_deg', 'lon_deg'], 'Missing required column for alt (e.g. "alt_m")'],
    [
      ['t_s', 'lat_deg', 'lon_deg', 'alt'],
      'Column "alt" needs a unit suffix, e.g. "alt_m" (units: m, km, ft)',
    ],
    [
      ['t_s', 'lat_deg', 'lon_deg', 'alt_mi'],
      'Column "alt_mi" has unknown unit "mi" (use one of: m, km, ft)',
    ],
    [
      ['t_s', 'lat_deg', 'lon_deg', 'alt_m', 'alt_ft'],
      'Columns "alt_m" and "alt_ft" both give alt',
    ],
    [
      ['t_s', 'lat_deg', 'lon_deg', 'alt_m', 've_mps'],
      'Velocity needs all three columns ve, vn, vu (East, North, Up) or none of them',
    ],
    [['t_s', '', 'lat_deg', 'lon_deg', 'alt_m'], 'Column 2 has an empty header'],
  ])('rejects %j', (headers, message) => {
    const result = resolveColumns(headers);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors).toContain(message);
  });

  it('reports every header problem at once', () => {
    const result = resolveColumns(['time', 'lat', 'lon_deg']);
    expect(!result.ok && result.errors).toEqual([
      'Column "lat" needs a unit suffix, e.g. "lat_deg" (units: deg, rad)',
      'Missing required column for t (e.g. "t_s")',
      'Missing required column for alt (e.g. "alt_m")',
    ]);
  });
});
