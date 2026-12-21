import type { RawRow } from './normalize.ts';

/**
 * Minimal numeric CSV reader for trajectory files:
 *
 *   # name: Sounding rocket demo
 *   # epoch: 2026-06-01T15:00:00Z
 *   # height_reference: WGS84_ELLIPSOID
 *   t_s,lat_deg,lon_deg,alt_m
 *   0,37.84,-75.48,0
 *
 * `# key: value` lines before the header are metadata; other `#` lines and blank lines are
 * ignored. Values are comma-separated with no quoting, which is enough for numeric data.
 */
export interface CsvTable {
  metadata: Record<string, string>;
  headers: string[];
  rows: RawRow[];
}

const METADATA_LINE = /^#\s*([A-Za-z][\w-]*)\s*:\s*(.*)$/;

export function readCsv(text: string): CsvTable | { error: string } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const metadata: Record<string, string> = {};
  let headers: string[] | undefined;
  const rows: RawRow[] = [];

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed === '') return;
    if (trimmed.startsWith('#')) {
      const match = headers ? null : METADATA_LINE.exec(trimmed);
      if (match?.[1] !== undefined && match[2] !== undefined) {
        metadata[match[1].toLowerCase().replace(/-/g, '_')] = match[2].trim();
      }
      return;
    }
    const cells = trimmed.split(',').map((cell) => cell.trim());
    if (headers) {
      rows.push({ location: `line ${String(i + 1)}`, cells });
    } else {
      headers = cells;
    }
  });

  if (!headers)
    return { error: 'The CSV file has no header row (e.g. "t_s,lat_deg,lon_deg,alt_m")' };
  return { metadata, headers, rows };
}
