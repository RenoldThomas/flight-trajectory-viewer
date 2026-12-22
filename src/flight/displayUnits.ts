/** Dashboard display units. Everything is computed in SI; conversion happens only for display. */
import { M_PER_FT, M_PER_NMI } from '../geo/units.ts';
import type { UnitSystem } from '../simulation/units.ts';
import { N_PER_LBF } from '../simulation/units.ts';
import type { SeriesKey } from './flightData.ts';

export type { UnitSystem };

/** Pascals per pound-force per square foot (psf). */
export const PA_PER_PSF = N_PER_LBF / (M_PER_FT * M_PER_FT);

export interface DisplayUnit {
  /** Shown next to values, e.g. "km". Empty for dimensionless quantities. */
  symbol: string;
  /** Column-header suffix for CSV export, e.g. "km" in "ground_range_km". */
  suffix: string;
  /** Multiply an SI value by this to get the display value. */
  scale: number;
  /** Decimal places in the readout. */
  digits: number;
}

export interface SeriesInfo {
  key: SeriesKey;
  title: string;
  /** CSV column name before the unit suffix. */
  column: string;
  units: Record<UnitSystem, DisplayUnit>;
}

const same = (unit: DisplayUnit): Record<UnitSystem, DisplayUnit> => ({ si: unit, imperial: unit });

/** The dashboard's charts, in display order. */
export const SERIES: readonly SeriesInfo[] = [
  {
    key: 'alt',
    title: 'Altitude (HAE)',
    column: 'alt',
    units: {
      si: { symbol: 'km', suffix: 'km', scale: 1e-3, digits: 3 },
      imperial: { symbol: 'ft', suffix: 'ft', scale: 1 / M_PER_FT, digits: 0 },
    },
  },
  {
    key: 'groundRange',
    title: 'Ground range',
    column: 'ground_range',
    units: {
      si: { symbol: 'km', suffix: 'km', scale: 1e-3, digits: 3 },
      imperial: { symbol: 'nmi', suffix: 'nmi', scale: 1 / M_PER_NMI, digits: 3 },
    },
  },
  {
    key: 'speed',
    title: 'Speed',
    column: 'speed',
    units: {
      si: { symbol: 'm/s', suffix: 'mps', scale: 1, digits: 1 },
      imperial: { symbol: 'ft/s', suffix: 'fps', scale: 1 / M_PER_FT, digits: 1 },
    },
  },
  {
    key: 'mach',
    title: 'Mach',
    column: 'mach',
    units: same({ symbol: '', suffix: '', scale: 1, digits: 3 }),
  },
  {
    key: 'flightPathAngle',
    title: 'Flight-path angle',
    column: 'flight_path_angle',
    units: same({ symbol: '°', suffix: 'deg', scale: 1, digits: 2 }),
  },
  {
    key: 'dynamicPressure',
    title: 'Dynamic pressure',
    column: 'q',
    units: {
      si: { symbol: 'kPa', suffix: 'kpa', scale: 1e-3, digits: 2 },
      imperial: { symbol: 'psf', suffix: 'psf', scale: 1 / PA_PER_PSF, digits: 1 },
    },
  },
  {
    key: 'acceleration',
    title: 'Acceleration',
    column: 'accel',
    units: {
      si: { symbol: 'm/s²', suffix: 'mps2', scale: 1, digits: 2 },
      imperial: { symbol: 'ft/s²', suffix: 'fps2', scale: 1 / M_PER_FT, digits: 2 },
    },
  },
];

export function seriesInfo(key: SeriesKey): SeriesInfo {
  const info = SERIES.find((s) => s.key === key);
  if (!info) throw new Error(`Unknown series ${key}`);
  return info;
}

/** A value with its unit, e.g. "124.731 km", "5.44" or "—" for an undefined value. */
export function formatValue(siValue: number, unit: DisplayUnit): string {
  if (!Number.isFinite(siValue)) return '—';
  const shown = (siValue * unit.scale).toLocaleString('en-US', {
    minimumFractionDigits: unit.digits,
    maximumFractionDigits: unit.digits,
  });
  // toLocaleString keeps a "-0.00"; show it as zero.
  const text = /^-0[.,]?0*$/.test(shown) ? shown.slice(1) : shown;
  if (unit.symbol === '') return text;
  return unit.symbol === '°' ? `${text}°` : `${text} ${unit.symbol}`;
}
