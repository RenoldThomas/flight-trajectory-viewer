import type { ColumnLayout, ColumnSpec, Quantity } from './columns.ts';

/** One data row from a file, before unit conversion. */
export interface RawRow {
  /** Where the row came from, for error messages, e.g. "line 14" or "rows[12]". */
  location: string;
  cells: readonly unknown[];
}

/** A sample in canonical units, not yet range-checked (the zod schema does that). */
export interface CanonicalSample {
  t: number;
  lat: number;
  lon: number;
  alt: number;
  velEnu?: { e: number; n: number; u: number };
}

export type NormalizeResult =
  { ok: true; samples: CanonicalSample[] } | { ok: false; errors: string[] };

const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** Converts a CSV string or JSON value to a finite number, or returns undefined. */
export function toFiniteNumber(cell: unknown): number | undefined {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : undefined;
  if (typeof cell === 'string' && NUMBER_PATTERN.test(cell.trim())) return Number(cell.trim());
  return undefined;
}

function describe(cell: unknown): string {
  if (typeof cell === 'string') return cell.trim() === '' ? 'an empty value' : `"${cell}"`;
  if (cell === null || cell === undefined) return 'an empty value';
  if (typeof cell === 'number') return String(cell);
  return JSON.stringify(cell);
}

/**
 * Converts raw rows to canonical units. Stops collecting after `maxErrors` so a badly broken
 * file does not produce thousands of messages.
 */
export function normalizeRows(
  rows: readonly RawRow[],
  layout: ColumnLayout,
  maxErrors: number,
): NormalizeResult {
  const errors: string[] = [];
  const samples: CanonicalSample[] = [];

  for (const row of rows) {
    if (errors.length >= maxErrors) break;

    if (row.cells.length !== layout.width) {
      errors.push(
        `${row.location}: expected ${String(layout.width)} values, found ${String(row.cells.length)}`,
      );
      continue;
    }

    const cellErrors: string[] = [];
    const read = (quantity: Quantity): number => {
      const spec: ColumnSpec | undefined = layout.columns[quantity];
      if (!spec) return Number.NaN;
      const cell = row.cells[spec.index];
      const value = toFiniteNumber(cell);
      if (value === undefined) {
        cellErrors.push(`${row.location}, ${spec.header}: ${describe(cell)} is not a number`);
        return Number.NaN;
      }
      return value * spec.factor;
    };

    const sample: CanonicalSample = {
      t: read('t'),
      lat: read('lat'),
      lon: read('lon'),
      alt: read('alt'),
    };
    if (layout.hasVelocity) {
      sample.velEnu = { e: read('ve'), n: read('vn'), u: read('vu') };
    }

    if (cellErrors.length === 0) {
      samples.push(sample);
    } else {
      errors.push(...cellErrors.slice(0, maxErrors - errors.length));
    }
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, samples };
}
