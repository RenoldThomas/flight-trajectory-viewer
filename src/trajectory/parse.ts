import { z } from 'zod';
import { EXAMPLE_HEADERS, resolveColumns, type Quantity } from './columns.ts';
import { readCsv } from './csv.ts';
import { TrajectoryMetadataSchema, TrajectorySamplesSchema, type Trajectory } from './model.ts';
import { normalizeRows, type RawRow } from './normalize.ts';

export const JSON_FORMAT_ID = 'flight-trajectory/v1';
export const MAX_REPORTED_ERRORS = 20;

export type ParseResult =
  { ok: true; trajectory: Trajectory; warnings: string[] } | { ok: false; errors: string[] };

export type TrajectoryFileFormat = 'csv' | 'json';

/** Metadata as written in files (snake_case), before validation. */
interface RawMetadata {
  name?: unknown;
  vehicle?: unknown;
  epoch?: unknown;
  height_reference?: unknown;
}

interface RawTable {
  metadata: RawMetadata;
  headers: readonly string[];
  rows: readonly RawRow[];
}

const JsonFileSchema = z.object(
  {
    format: z.literal(JSON_FORMAT_ID, { error: `format must be "${JSON_FORMAT_ID}"` }),
    name: z.unknown(),
    vehicle: z.unknown().optional(),
    epoch: z.unknown(),
    height_reference: z.unknown(),
    columns: z.array(z.string(), { error: 'columns must be an array of header strings' }),
    rows: z.array(z.array(z.unknown()), { error: 'rows must be an array of arrays' }),
  },
  { error: 'the file must contain a JSON object' },
);

const FIELD_HEADERS: Record<string, Quantity> = { t: 't', lat: 'lat', lon: 'lon', alt: 'alt' };
const VELOCITY_HEADERS: Record<string, Quantity> = { e: 've', n: 'vn', u: 'vu' };
const METADATA_KEYS: Record<string, string> = { heightReference: 'height_reference' };

function capErrors(errors: readonly string[]): string[] {
  if (errors.length <= MAX_REPORTED_ERRORS) return [...errors];
  const extra = errors.length - MAX_REPORTED_ERRORS;
  return [...errors.slice(0, MAX_REPORTED_ERRORS), `…and ${String(extra)} more problems`];
}

/** Turns a zod issue into a message that points at the file row and column. */
function describeIssue(
  issue: z.core.$ZodIssue,
  table: RawTable,
  headerFor: (quantity: Quantity) => string,
): string {
  const [first, index, field, subfield] = issue.path;
  if (first === 'samples' && typeof index === 'number') {
    const location = table.rows[index]?.location ?? `sample ${String(index + 1)}`;
    const quantity =
      field === 'velEnu' && typeof subfield === 'string'
        ? VELOCITY_HEADERS[subfield]
        : typeof field === 'string'
          ? FIELD_HEADERS[field]
          : undefined;
    return quantity
      ? `${location}, ${headerFor(quantity)}: ${issue.message}`
      : `${location}: ${issue.message}`;
  }
  if (first === 'samples') return `The trajectory ${issue.message}`;
  return issue.message;
}

function parseTable(table: RawTable): ParseResult {
  const columns = resolveColumns(table.headers);
  if (!columns.ok) return { ok: false, errors: capErrors(columns.errors) };

  const metadata = TrajectoryMetadataSchema.safeParse({
    name: table.metadata.name,
    vehicle: table.metadata.vehicle,
    epoch: table.metadata.epoch,
    heightReference: table.metadata.height_reference,
  });
  const metadataErrors = metadata.success
    ? []
    : metadata.error.issues.map((issue) => {
        const key = String(issue.path[0] ?? '');
        const fileKey = METADATA_KEYS[key] ?? key;
        return issue.message.startsWith(fileKey) ? issue.message : `${fileKey}: ${issue.message}`;
      });

  const normalized = normalizeRows(table.rows, columns.layout, MAX_REPORTED_ERRORS + 1);
  if (!normalized.ok)
    return { ok: false, errors: capErrors([...metadataErrors, ...normalized.errors]) };

  // Validate samples even when the metadata is bad, so the user sees every problem at once.
  const samples = TrajectorySamplesSchema.safeParse(normalized.samples);
  const headerFor = (q: Quantity) => columns.layout.columns[q]?.header ?? EXAMPLE_HEADERS[q];
  const sampleErrors = samples.success
    ? []
    : samples.error.issues.map((issue) =>
        describeIssue({ ...issue, path: ['samples', ...issue.path] }, table, headerFor),
      );

  if (!metadata.success || !samples.success) {
    return { ok: false, errors: capErrors([...metadataErrors, ...sampleErrors]) };
  }
  return {
    ok: true,
    trajectory: { ...metadata.data, samples: samples.data },
    warnings: columns.warnings,
  };
}

export function parseCsvTrajectory(text: string): ParseResult {
  const csv = readCsv(text);
  if ('error' in csv) return { ok: false, errors: [csv.error] };
  return parseTable(csv);
}

export function parseJsonTrajectory(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, errors: [`The file is not valid JSON: ${detail}`] };
  }
  return parseTrajectoryJson(json);
}

/** Validates an already-decoded `flight-trajectory/v1` object, e.g. from an API response. */
export function parseTrajectoryJson(json: unknown): ParseResult {
  const file = JsonFileSchema.safeParse(json);
  if (!file.success) {
    return {
      ok: false,
      errors: capErrors(
        file.error.issues.map((issue) =>
          issue.path.length > 0 && !issue.message.startsWith(String(issue.path[0]))
            ? `${issue.path.join('.')}: ${issue.message}`
            : issue.message,
        ),
      ),
    };
  }
  const { columns, rows, ...metadata } = file.data;
  return parseTable({
    metadata,
    headers: columns,
    rows: rows.map((cells, i) => ({ location: `rows[${String(i)}]`, cells })),
  });
}

/** Picks the format from the file extension (.csv or .json). */
export function detectFormat(fileName: string): TrajectoryFileFormat | undefined {
  const dot = fileName.lastIndexOf('.');
  if (dot === -1) return undefined;
  const extension = fileName.slice(dot + 1).toLowerCase();
  return extension === 'csv' || extension === 'json' ? extension : undefined;
}

export function parseTrajectoryFile(fileName: string, text: string): ParseResult {
  const format = detectFormat(fileName);
  if (format === 'csv') return parseCsvTrajectory(text);
  if (format === 'json') return parseJsonTrajectory(text);
  return { ok: false, errors: [`"${fileName}" is not a .csv or .json file`] };
}
