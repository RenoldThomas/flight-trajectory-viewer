import { describe, expect, it } from 'vitest';
import { resolveColumns } from './columns.ts';
import { normalizeRows, toFiniteNumber } from './normalize.ts';

describe('toFiniteNumber', () => {
  it.each([
    [42, 42],
    ['3.5', 3.5],
    [' -12 ', -12],
    ['1e3', 1000],
    ['.5', 0.5],
    ['+7.', 7],
  ])('reads %j as %d', (cell, expected) => {
    expect(toFiniteNumber(cell)).toBe(expected);
  });

  it.each([
    '',
    'abc',
    '1,5',
    '0x10',
    'NaN',
    'Infinity',
    '1e',
    null,
    undefined,
    true,
    [],
    Infinity,
    NaN,
  ])('rejects %j', (cell) => {
    expect(toFiniteNumber(cell)).toBeUndefined();
  });
});

describe('normalizeRows', () => {
  const resolved = resolveColumns([
    't_min',
    'lat_deg',
    'lon_deg',
    'alt_km',
    've_kn',
    'vn_kn',
    'vu_kn',
  ]);
  if (!resolved.ok) throw new Error('bad test headers');
  const layout = resolved.layout;

  it('converts every column to canonical SI units', () => {
    const result = normalizeRows(
      [{ location: 'line 2', cells: ['2', '10', '20', '1.5', '1', '0', '-1'] }],
      layout,
      10,
    );
    if (!result.ok) throw new Error(result.errors.join('; '));
    const [sample] = result.samples;
    expect(sample?.t).toBe(120);
    expect(sample?.alt).toBe(1500);
    expect(sample?.velEnu?.e).toBeCloseTo(0.514444, 6);
    expect(sample?.velEnu?.u).toBeCloseTo(-0.514444, 6);
  });

  it('reports wrong row widths and non-numeric cells with their location', () => {
    const result = normalizeRows(
      [
        { location: 'line 2', cells: ['0', '10', '20'] },
        { location: 'line 3', cells: ['1', 'north', '20', '', '0', '0', '0'] },
      ],
      layout,
      10,
    );
    expect(result).toEqual({
      ok: false,
      errors: [
        'line 2: expected 7 values, found 3',
        'line 3, lat_deg: "north" is not a number',
        'line 3, alt_km: an empty value is not a number',
      ],
    });
  });

  it('stops after maxErrors problems', () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({
      location: `line ${String(i)}`,
      cells: ['x'],
    }));
    const result = normalizeRows(rows, layout, 5);
    expect(!result.ok && result.errors).toHaveLength(5);
  });
});
