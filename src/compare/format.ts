import { formatValue, type DisplayUnit } from '../flight/displayUnits.ts';

/** A signed difference: "+1.234 km", "-0.5 s", and "0.000 km" when it rounds to zero. */
export function formatDelta(value: number, unit: DisplayUnit): string {
  const roundsToZero = Math.abs(value * unit.scale) < 0.5 * 10 ** -unit.digits;
  if (roundsToZero) return formatValue(0, unit);
  const text = formatValue(value, unit);
  return value > 0 ? `+${text}` : text;
}

/** The unit's symbol for a column header, e.g. "km"; empty for dimensionless values. */
export const unitLabel = (unit: DisplayUnit): string =>
  unit.symbol === '' ? '' : ` (${unit.symbol})`;

/** The number alone, for table cells whose header names the unit. */
export const bare = (unit: DisplayUnit): DisplayUnit => ({ ...unit, symbol: '' });
