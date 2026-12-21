/**
 * Column headers carry their unit as a suffix, e.g. `alt_ft` or `ve_mps`, in both CSV and JSON.
 * Values are converted to canonical units (s, deg, m, m/s) by multiplying with the factor.
 */

const DEG_PER_RAD = 180 / Math.PI;
const M_PER_FT = 0.3048;
const MPS_PER_KNOT = 1852 / 3600;

const TIME_UNITS = { s: 1, ms: 1e-3, min: 60 };
const ANGLE_UNITS = { deg: 1, rad: DEG_PER_RAD };
const LENGTH_UNITS = { m: 1, km: 1000, ft: M_PER_FT };
const SPEED_UNITS = { mps: 1, kmps: 1000, fps: M_PER_FT, kn: MPS_PER_KNOT };

export const UNIT_FACTORS = {
  t: TIME_UNITS,
  lat: ANGLE_UNITS,
  lon: ANGLE_UNITS,
  alt: LENGTH_UNITS,
  ve: SPEED_UNITS,
  vn: SPEED_UNITS,
  vu: SPEED_UNITS,
} as const satisfies Record<string, Record<string, number>>;

export type Quantity = keyof typeof UNIT_FACTORS;

const QUANTITIES = Object.keys(UNIT_FACTORS) as Quantity[];
const REQUIRED: readonly Quantity[] = ['t', 'lat', 'lon', 'alt'];
const VELOCITY: readonly Quantity[] = ['ve', 'vn', 'vu'];

export const EXAMPLE_HEADERS: Record<Quantity, string> = {
  t: 't_s',
  lat: 'lat_deg',
  lon: 'lon_deg',
  alt: 'alt_m',
  ve: 've_mps',
  vn: 'vn_mps',
  vu: 'vu_mps',
};

export interface ColumnSpec {
  /** Position of the column in each row. */
  index: number;
  /** Header as written in the file, used in error messages. */
  header: string;
  quantity: Quantity;
  /** Multiply a file value by this to get canonical units. */
  factor: number;
}

export interface ColumnLayout {
  columns: Partial<Record<Quantity, ColumnSpec>>;
  hasVelocity: boolean;
  width: number;
}

export type ColumnResult =
  { ok: true; layout: ColumnLayout; warnings: string[] } | { ok: false; errors: string[] };

function isQuantity(name: string): name is Quantity {
  return (QUANTITIES as string[]).includes(name);
}

function unitList(quantity: Quantity): string {
  return Object.keys(UNIT_FACTORS[quantity]).join(', ');
}

/** Maps header names to quantities and unit factors, reporting every problem at once. */
export function resolveColumns(headers: readonly string[]): ColumnResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const columns: Partial<Record<Quantity, ColumnSpec>> = {};
  // Quantities that had a column, even an invalid one, so we do not also call them "missing".
  const mentioned = new Set<Quantity>();

  headers.forEach((rawHeader, index) => {
    const header = rawHeader.trim();
    const sep = header.lastIndexOf('_');
    const name = (sep === -1 ? header : header.slice(0, sep)).toLowerCase();
    const unit = sep === -1 ? '' : header.slice(sep + 1).toLowerCase();

    if (!isQuantity(name)) {
      if (header === '') {
        errors.push(`Column ${String(index + 1)} has an empty header`);
      } else {
        warnings.push(`Ignoring column "${header}" (not a recognized quantity)`);
      }
      return;
    }
    mentioned.add(name);
    if (unit === '') {
      errors.push(
        `Column "${header}" needs a unit suffix, e.g. "${EXAMPLE_HEADERS[name]}" (units: ${unitList(name)})`,
      );
      return;
    }
    const units: Record<string, number> = UNIT_FACTORS[name];
    const factor = units[unit];
    if (factor === undefined) {
      errors.push(`Column "${header}" has unknown unit "${unit}" (use one of: ${unitList(name)})`);
      return;
    }
    const existing = columns[name];
    if (existing) {
      errors.push(`Columns "${existing.header}" and "${header}" both give ${name}`);
      return;
    }
    columns[name] = { index, header, quantity: name, factor };
  });

  for (const quantity of REQUIRED) {
    if (!mentioned.has(quantity)) {
      errors.push(`Missing required column for ${quantity} (e.g. "${EXAMPLE_HEADERS[quantity]}")`);
    }
  }

  const velocityCount = VELOCITY.filter((q) => columns[q]).length;
  if (velocityCount !== 0 && velocityCount !== VELOCITY.length) {
    errors.push('Velocity needs all three columns ve, vn, vu (East, North, Up) or none of them');
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    layout: { columns, hasVelocity: velocityCount === VELOCITY.length, width: headers.length },
    warnings,
  };
}
