import { describe, expect, it } from 'vitest';
import {
  MAX_REPORTED_ERRORS,
  detectFormat,
  parseCsvTrajectory,
  parseJsonTrajectory,
  parseTrajectoryFile,
} from './parse.ts';

const CSV_HEADER = [
  '# name: Test flight',
  '# vehicle: glider',
  '# epoch: 2026-06-01T15:00:00Z',
  '# height_reference: WGS84_ELLIPSOID',
];

function csv(...lines: string[]): string {
  return [...CSV_HEADER, ...lines].join('\n');
}

function expectErrors(result: ReturnType<typeof parseCsvTrajectory>): string[] {
  if (result.ok) throw new Error('expected the parse to fail');
  return result.errors;
}

const jsonFile = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'flight-trajectory/v1',
    name: 'JSON flight',
    vehicle: 'sounding-rocket',
    epoch: '2026-06-01T15:00:00Z',
    height_reference: 'WGS84_ELLIPSOID',
    columns: ['t_s', 'lat_deg', 'lon_deg', 'alt_m', 've_mps', 'vn_mps', 'vu_mps'],
    rows: [
      [0, 37.84, -75.48, 0, 0, 0, 0],
      [1, 37.8401, -75.4799, 30, 10, 5, 60],
    ],
    ...overrides,
  });

describe('parseCsvTrajectory', () => {
  it('parses a valid file into the canonical model', () => {
    const result = parseCsvTrajectory(
      csv('t_s,lat_deg,lon_deg,alt_m', '0,40,-80,1000', '5,40.001,-80.001,990'),
    );
    expect(result).toEqual({
      ok: true,
      warnings: [],
      trajectory: {
        name: 'Test flight',
        vehicle: 'glider',
        epoch: '2026-06-01T15:00:00Z',
        heightReference: 'WGS84_ELLIPSOID',
        samples: [
          { t: 0, lat: 40, lon: -80, alt: 1000 },
          { t: 5, lat: 40.001, lon: -80.001, alt: 990 },
        ],
      },
    });
  });

  it('converts declared units (feet, radians, ft/s) to SI and degrees', () => {
    const result = parseCsvTrajectory(
      csv(
        't_s,lat_rad,lon_rad,alt_ft,ve_fps,vn_fps,vu_fps',
        '0,0.5,-1,1000,10,0,-10',
        '1,0.5,-1,990,10,0,-10',
      ),
    );
    if (!result.ok) throw new Error(result.errors.join('; '));
    const [first] = result.trajectory.samples;
    expect(first?.lat).toBeCloseTo(28.64788976, 8);
    expect(first?.lon).toBeCloseTo(-57.29577951, 8);
    expect(first?.alt).toBeCloseTo(304.8, 9);
    expect(first?.velEnu).toEqual({ e: 3.048, n: 0, u: -3.048 });
  });

  it('defaults the vehicle to "other" and passes through column warnings', () => {
    const text = [
      '# name: No vehicle',
      '# epoch: 2026-06-01T15:00:00Z',
      '# height_reference: WGS84_ELLIPSOID',
      't_s,lat_deg,lon_deg,alt_m,mach',
      '0,0,0,0,0.1',
      '1,0,0,1,0.2',
    ].join('\n');
    const result = parseCsvTrajectory(text);
    expect(result.ok && result.trajectory.vehicle).toBe('other');
    expect(result.ok && result.warnings).toEqual([
      'Ignoring column "mach" (not a recognized quantity)',
    ]);
  });

  it('rejects out-of-range values with the file line and column', () => {
    const errors = expectErrors(
      parseCsvTrajectory(csv('t_s,lat_deg,lon_deg,alt_m', '0,95.5,-80,1000', '1,40,200,-5000')),
    );
    expect(errors).toEqual([
      'line 6, lat_deg: must be between -90 and 90 deg (got 95.5)',
      'line 7, lon_deg: must be between -180 and 180 deg (got 200)',
      'line 7, alt_m: must be between -1000 and 2000000 m (got -5000)',
    ]);
  });

  it('reports range errors in the units of the converted value', () => {
    const errors = expectErrors(
      parseCsvTrajectory(csv('t_s,lat_deg,lon_deg,alt_km', '0,0,0,1', '1,0,0,3000')),
    );
    expect(errors).toEqual(['line 7, alt_km: must be between -1000 and 2000000 m (got 3000000)']);
  });

  it('rejects time that does not strictly increase', () => {
    const errors = expectErrors(
      parseCsvTrajectory(
        csv('t_s,lat_deg,lon_deg,alt_m', '0,0,0,0', '2,0,0,0', '2,0,0,0', '1,0,0,0'),
      ),
    );
    expect(errors).toEqual([
      'line 8, t_s: time must increase (got 2 s after 2 s)',
      'line 9, t_s: time must increase (got 1 s after 2 s)',
    ]);
  });

  it('rejects files with fewer than two samples', () => {
    expect(expectErrors(parseCsvTrajectory(csv('t_s,lat_deg,lon_deg,alt_m', '0,0,0,0')))).toEqual([
      'The trajectory needs at least 2 samples',
    ]);
  });

  it('rejects unsupported height references and bad metadata, all at once', () => {
    const text = [
      '# name:',
      '# vehicle: airliner',
      '# epoch: June 1st',
      '# height_reference: MSL',
      't_s,lat_deg,lon_deg,alt_m',
      '0,0,0,0',
      '1,0,0,0',
    ].join('\n');
    expect(expectErrors(parseCsvTrajectory(text))).toEqual([
      'name must not be empty',
      'vehicle must be one of: sounding-rocket, glider, drone, other',
      'epoch must be an ISO 8601 UTC time such as 2026-06-01T15:00:00Z',
      'height_reference must be WGS84_ELLIPSOID (height above the WGS84 ellipsoid); mean-sea-level heights are not supported',
    ]);
  });

  it('reports metadata and sample problems together', () => {
    const text = ['# name: Mixed', 't_s,lat_deg,lon_deg,alt_m', '0,95,0,0', '1,0,0,0'].join('\n');
    expect(expectErrors(parseCsvTrajectory(text))).toEqual([
      'epoch must be an ISO 8601 UTC time such as 2026-06-01T15:00:00Z',
      'height_reference must be WGS84_ELLIPSOID (height above the WGS84 ellipsoid); mean-sea-level heights are not supported',
      'line 3, lat_deg: must be between -90 and 90 deg (got 95)',
    ]);
  });

  it('reports missing metadata', () => {
    const errors = expectErrors(parseCsvTrajectory('t_s,lat_deg,lon_deg,alt_m\n0,0,0,0\n1,0,0,0'));
    expect(errors).toContain('name is required');
    expect(errors).toHaveLength(3);
  });

  it('reports header problems before looking at rows', () => {
    expect(expectErrors(parseCsvTrajectory(csv('time,lat_deg,lon_deg,alt_m', 'garbage')))).toEqual([
      'Missing required column for t (e.g. "t_s")',
    ]);
  });

  it('reports non-numeric cells and wrong row widths', () => {
    expect(
      expectErrors(
        parseCsvTrajectory(csv('t_s,lat_deg,lon_deg,alt_m', '0,abc,0,0', '1,0,0', '2,0,0,0')),
      ),
    ).toEqual(['line 6, lat_deg: "abc" is not a number', 'line 7: expected 4 values, found 3']);
  });

  it(`caps the error list at ${String(MAX_REPORTED_ERRORS)} plus a summary line`, () => {
    const rows = Array.from({ length: 100 }, (_, i) => `${String(i)},x,0,0`);
    const errors = expectErrors(parseCsvTrajectory(csv('t_s,lat_deg,lon_deg,alt_m', ...rows)));
    expect(errors).toHaveLength(MAX_REPORTED_ERRORS + 1);
    expect(errors.at(-1)).toBe('…and 1 more problems');
  });

  it('handles an empty file', () => {
    expect(expectErrors(parseCsvTrajectory(''))).toEqual([
      'The CSV file has no header row (e.g. "t_s,lat_deg,lon_deg,alt_m")',
    ]);
  });
});

describe('parseJsonTrajectory', () => {
  it('parses a valid file with velocity', () => {
    const result = parseJsonTrajectory(jsonFile());
    if (!result.ok) throw new Error(result.errors.join('; '));
    expect(result.trajectory.name).toBe('JSON flight');
    expect(result.trajectory.samples[1]).toEqual({
      t: 1,
      lat: 37.8401,
      lon: -75.4799,
      alt: 30,
      velEnu: { e: 10, n: 5, u: 60 },
    });
  });

  it('reports invalid JSON syntax', () => {
    const errors = expectErrors(parseJsonTrajectory('{"format": '));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^The file is not valid JSON: /);
  });

  it('rejects a non-object document', () => {
    expect(expectErrors(parseJsonTrajectory('[1, 2, 3]'))).toEqual([
      'the file must contain a JSON object',
    ]);
  });

  it('rejects an unknown format id and malformed rows', () => {
    expect(expectErrors(parseJsonTrajectory(jsonFile({ format: 'v0', rows: 'nope' })))).toEqual([
      'format must be "flight-trajectory/v1"',
      'rows must be an array of arrays',
    ]);
  });

  it('points at the JSON row index for value errors', () => {
    const errors = expectErrors(
      parseJsonTrajectory(
        jsonFile({
          rows: [
            [0, 0, 0, 0, 0, 0, 0],
            [1, 0, 0, 0, 0, 0, '12k'],
            [2, 0, 0, 0, 99999, 0, 0],
          ],
        }),
      ),
    );
    expect(errors).toEqual(['rows[1], vu_mps: "12k" is not a number']);
  });

  it('range-checks velocity components', () => {
    const errors = expectErrors(
      parseJsonTrajectory(
        jsonFile({
          rows: [
            [0, 0, 0, 0, 0, 0, 0],
            [1, 0, 0, 0, 99999, 0, 0],
          ],
        }),
      ),
    );
    expect(errors).toEqual(['rows[1], ve_mps: must be between -12000 and 12000 m/s (got 99999)']);
  });
});

describe('parseTrajectoryFile', () => {
  it.each([
    ['flight.csv', 'csv'],
    ['FLIGHT.JSON', 'json'],
    ['archive.tar.csv', 'csv'],
    ['notes.txt', undefined],
    ['csv', undefined],
  ])('detects the format of %s', (name, format) => {
    expect(detectFormat(name)).toBe(format);
  });

  it('dispatches on the extension', () => {
    expect(parseTrajectoryFile('a.json', jsonFile()).ok).toBe(true);
    expect(parseTrajectoryFile('a.csv', jsonFile()).ok).toBe(false);
  });

  it('rejects unsupported file types', () => {
    expect(parseTrajectoryFile('flight.kml', '')).toEqual({
      ok: false,
      errors: ['"flight.kml" is not a .csv or .json file'],
    });
  });
});
