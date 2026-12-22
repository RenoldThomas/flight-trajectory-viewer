/**
 * CSV export of the loaded trajectory plus the dashboard's derived columns, in the chosen
 * units. The file keeps the viewer's own CSV layout (docs/trajectory-format.md), so it loads
 * back into the app; the derived columns are then reported as ignored.
 */
import type { Trajectory } from '../trajectory/model.ts';
import { SERIES, type UnitSystem } from './displayUnits.ts';
import type { FlightData } from './flightData.ts';
import { M_PER_FT } from '../geo/units.ts';

interface Column {
  header: string;
  values: Float64Array;
  scale: number;
  decimals: number;
}

/** Fixed decimals without "-0" (which would look like a sign error) or "NaN". */
export function formatCell(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return '';
  const text = value.toFixed(decimals);
  const trimmed = text.includes('.') ? text.replace(/\.?0+$/, '') : text;
  return trimmed === '-0' ? '0' : trimmed;
}

const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');

const EXPORT_DECIMALS: Record<string, number> = {
  alt: 4,
  ground_range: 6,
  speed: 4,
  mach: 5,
  flight_path_angle: 4,
  q: 5,
  accel: 4,
};

export function flightDataToCsv(
  trajectory: Trajectory,
  data: FlightData,
  system: UnitSystem,
  sourceName: string,
): string {
  const length =
    system === 'si' ? { suffix: 'm', scale: 1 } : { suffix: 'ft', scale: 1 / M_PER_FT };
  const speed =
    system === 'si' ? { suffix: 'mps', scale: 1 } : { suffix: 'fps', scale: 1 / M_PER_FT };
  const columns: Column[] = [
    { header: 't_s', values: data.t, scale: 1, decimals: 6 },
    { header: 'lat_deg', values: data.lat, scale: 1, decimals: 9 },
    { header: 'lon_deg', values: data.lon, scale: 1, decimals: 9 },
    { header: `alt_${length.suffix}`, values: data.alt, scale: length.scale, decimals: 4 },
    { header: `ve_${speed.suffix}`, values: data.ve, scale: speed.scale, decimals: 4 },
    { header: `vn_${speed.suffix}`, values: data.vn, scale: speed.scale, decimals: 4 },
    { header: `vu_${speed.suffix}`, values: data.vu, scale: speed.scale, decimals: 4 },
    ...SERIES.filter((s) => s.key !== 'alt').map((s) => {
      const unit = s.units[system];
      return {
        header: unit.suffix === '' ? s.column : `${s.column}_${unit.suffix}`,
        values: data[s.key],
        scale: unit.scale,
        decimals: EXPORT_DECIMALS[s.column] ?? 6,
      };
    }),
  ];

  const lines = [
    `# Exported by Flight Trajectory Viewer from: ${oneLine(sourceName)}`,
    `# Velocity: ${data.velocitySource === 'samples' ? 'from the source' : 'differentiated from position'}.`,
    '# Mach and q assume still air (USSA-1976); accel is specific force on a non-rotating Earth.',
    `# name: ${oneLine(trajectory.name)}`,
    `# vehicle: ${trajectory.vehicle}`,
    `# epoch: ${trajectory.epoch}`,
    `# height_reference: ${trajectory.heightReference}`,
    columns.map((c) => c.header).join(','),
  ];
  for (let i = 0; i < data.length; i++) {
    lines.push(
      columns.map((c) => formatCell((c.values[i] as number) * c.scale, c.decimals)).join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** A file name from the trajectory name, e.g. "sounding-rocket-synthetic.csv". */
export function exportFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${slug === '' ? 'trajectory' : slug}.csv`;
}
