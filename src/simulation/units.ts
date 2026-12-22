import { M_PER_FT } from '../geo/units.ts';

/** Avoirdupois pound (exact). */
export const KG_PER_LB = 0.45359237;
/** Pound-force = 1 lb × standard gravity 9.80665 m/s² (exact). */
export const N_PER_LBF = KG_PER_LB * 9.80665;

export type UnitSystem = 'si' | 'imperial';
export type Dimension = 'angle' | 'length' | 'mass' | 'force' | 'time' | 'area' | 'speed' | 'ratio';

export interface Unit {
  symbol: string;
  /** SI units per display unit: si = display × factor. */
  factor: number;
}

const UNITS: Record<Dimension, Record<UnitSystem, Unit>> = {
  angle: { si: { symbol: '°', factor: 1 }, imperial: { symbol: '°', factor: 1 } },
  length: { si: { symbol: 'm', factor: 1 }, imperial: { symbol: 'ft', factor: M_PER_FT } },
  mass: { si: { symbol: 'kg', factor: 1 }, imperial: { symbol: 'lb', factor: KG_PER_LB } },
  force: { si: { symbol: 'N', factor: 1 }, imperial: { symbol: 'lbf', factor: N_PER_LBF } },
  time: { si: { symbol: 's', factor: 1 }, imperial: { symbol: 's', factor: 1 } },
  area: { si: { symbol: 'm²', factor: 1 }, imperial: { symbol: 'ft²', factor: M_PER_FT ** 2 } },
  speed: { si: { symbol: 'm/s', factor: 1 }, imperial: { symbol: 'ft/s', factor: M_PER_FT } },
  ratio: { si: { symbol: '', factor: 1 }, imperial: { symbol: '', factor: 1 } },
};

export const unitFor = (dimension: Dimension, system: UnitSystem): Unit => UNITS[dimension][system];

export const toSi = (value: number, dimension: Dimension, system: UnitSystem): number =>
  value * unitFor(dimension, system).factor;

export const fromSi = (value: number, dimension: Dimension, system: UnitSystem): number =>
  value / unitFor(dimension, system).factor;

/** Six significant digits, without trailing zeros or binary noise: 0.0177 m² → "0.190521" ft². */
export function formatNumber(value: number): string {
  if (value === 0) return '0';
  return String(Number(value.toPrecision(6)));
}
