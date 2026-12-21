import { describe, expect, it } from 'vitest';
import { readCsv } from './csv.ts';

describe('readCsv', () => {
  it('reads metadata comments, the header, and data rows with file line numbers', () => {
    const text = [
      '\uFEFF# name: Test flight',
      '# Height-Reference: WGS84_ELLIPSOID',
      '# a free-form comment',
      '',
      't_s, lat_deg ,lon_deg,alt_m',
      '0,1,2,3',
      '# a comment between rows',
      '1,1.1,2.1,3.1',
    ].join('\r\n');

    expect(readCsv(text)).toEqual({
      metadata: { name: 'Test flight', height_reference: 'WGS84_ELLIPSOID' },
      headers: ['t_s', 'lat_deg', 'lon_deg', 'alt_m'],
      rows: [
        { location: 'line 6', cells: ['0', '1', '2', '3'] },
        { location: 'line 8', cells: ['1', '1.1', '2.1', '3.1'] },
      ],
    });
  });

  it('only treats comments before the header as metadata', () => {
    const csv = readCsv('t_s,lat_deg,lon_deg,alt_m\n# name: late\n0,0,0,0\n');
    expect('metadata' in csv && csv.metadata).toEqual({});
  });

  it('reports a file with no header row', () => {
    expect(readCsv('# name: only comments\n\n')).toEqual({
      error: 'The CSV file has no header row (e.g. "t_s,lat_deg,lon_deg,alt_m")',
    });
  });
});
