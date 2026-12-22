/**
 * Typed client for the simulation service (sim/, docs/simulation.md). Every response is
 * validated with zod before use: the service is a separate process that may be a different
 * version, so nothing it sends is trusted as-is.
 */
import { z } from 'zod';
import type { Trajectory } from '../trajectory/model.ts';
import { JSON_FORMAT_ID, parseTrajectoryJson } from '../trajectory/parse.ts';
import type { ApiIssue, ScenarioRequest } from './scenario.ts';

export const DEFAULT_SIM_API_URL = 'http://localhost:8000';
const configuredUrl = import.meta.env.VITE_SIM_API_URL?.trim();
/** Blank counts as unset, so copying .env.example unchanged keeps the default. */
export const SIM_API_URL =
  configuredUrl !== undefined && configuredUrl !== '' ? configuredUrl : DEFAULT_SIM_API_URL;
export const REQUEST_TIMEOUT_MS = 30_000;
/** An ensemble flies the scenario up to 200 times in one request. */
export const ENSEMBLE_TIMEOUT_MS = 180_000;

// ---- Response schemas (mirror sim/src/flightsim/api.py) ----

export const HealthSchema = z.object({ status: z.literal('ok'), version: z.string() });
export type Health = z.infer<typeof HealthSchema>;

export const SimEventSchema = z.object({ name: z.string(), t_s: z.number(), alt_m: z.number() });
export type SimEvent = z.infer<typeof SimEventSchema>;

export const SummarySchema = z.object({
  termination: z.enum(['impact', 'max_time']),
  flight_time_s: z.number(),
  apogee_m: z.number().nullable(),
  apogee_time_s: z.number().nullable(),
  ground_range_m: z.number(),
  max_q_pa: z.number(),
  max_q_time_s: z.number(),
  max_mach: z.number(),
  burnout_time_s: z.number(),
  rail_exit_time_s: z.number().nullable(),
  rail_exit_speed_mps: z.number().nullable(),
});
export type Summary = z.infer<typeof SummarySchema>;

export const TrajectoryHeaderSchema = z.object({
  format: z.literal(JSON_FORMAT_ID),
  name: z.string(),
  vehicle: z.string(),
  epoch: z.string(),
  height_reference: z.string(),
  columns: z.array(z.string()),
});
export type TrajectoryHeader = z.infer<typeof TrajectoryHeaderSchema>;

const RowsSchema = z.array(z.array(z.number()));

export const SimulationResponseSchema = z.object({
  trajectory: TrajectoryHeaderSchema.extend({ rows: RowsSchema }),
  events: z.array(SimEventSchema),
  summary: SummarySchema,
});

const FactorsSchema = z.object({
  drag_scale: z.number(),
  thrust_scale: z.number(),
  wind_e_mps: z.number(),
  wind_n_mps: z.number(),
});

export const EnsembleRunSchema = z.object({
  /** -1 for the nominal run. */
  index: z.number().int(),
  factors: FactorsSchema,
  summary: SummarySchema.nullable(),
  /** [t_s, lat_deg, lon_deg, alt_m] rows, downsampled. */
  path: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])),
  /** Why the run could not fly (e.g. thrust below weight), or null. */
  error: z.string().nullable(),
});
export type EnsembleRun = z.infer<typeof EnsembleRunSchema>;

const SpreadSchema = z.object({
  mean: z.number(),
  sd: z.number(),
  min: z.number(),
  p5: z.number(),
  p50: z.number(),
  p95: z.number(),
  max: z.number(),
});
export type Spread = z.infer<typeof SpreadSchema>;

export const SPREAD_QUANTITIES = [
  'apogee_m',
  'ground_range_m',
  'flight_time_s',
  'max_q_pa',
] as const satisfies readonly (keyof Summary)[];
export type SpreadQuantity = (typeof SPREAD_QUANTITIES)[number];

export const EnsembleResponseSchema = z.object({
  name: z.string(),
  vehicle: z.string(),
  epoch: z.string(),
  nominal: EnsembleRunSchema,
  runs: z.array(EnsembleRunSchema),
  spread: z.object(
    Object.fromEntries(SPREAD_QUANTITIES.map((q) => [q, SpreadSchema.nullable()])) as Record<
      SpreadQuantity,
      z.ZodNullable<typeof SpreadSchema>
    >,
  ),
});
export type EnsembleResult = z.infer<typeof EnsembleResponseSchema>;

export interface Perturbations {
  /** Standard deviation of the drag-coefficient scale factor (0.05 = 5%). */
  drag_scale_sd: number;
  /** Standard deviation of the thrust scale factor. */
  thrust_scale_sd: number;
  /** Standard deviation of each added horizontal wind component, m/s. */
  wind_sd_mps: number;
}

export interface EnsembleRequest {
  scenario: ScenarioRequest;
  runs: number;
  seed: number;
  perturbations: Perturbations;
  path_points?: number;
}

const PydanticIssueSchema = z.object({
  loc: z.array(z.union([z.string(), z.number()])).default([]),
  msg: z.string(),
});

/** FastAPI's 422 body: a list of pydantic issues, or one message for a vehicle that cannot fly. */
const ErrorBodySchema = z.object({ detail: z.union([z.array(PydanticIssueSchema), z.string()]) });

export const StreamMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('header'), trajectory: TrajectoryHeaderSchema }),
  z.object({ type: z.literal('samples'), rows: RowsSchema }),
  z.object({ type: z.literal('event'), event: SimEventSchema }),
  z.object({ type: z.literal('done'), summary: SummarySchema }),
  z.object({ type: z.literal('error'), errors: z.array(PydanticIssueSchema) }),
]);
export type StreamMessage = z.infer<typeof StreamMessageSchema>;

export interface StreamRequest {
  scenario: ScenarioRequest;
  /** Simulated seconds per wall-clock second; null sends rows as fast as they are computed. */
  realtime_factor: number | null;
  batch_size?: number;
}

// ---- Errors ----

export type SimError =
  /** Could not reach the service, or the connection dropped. */
  | { kind: 'network'; message: string }
  /** The service refused the scenario (HTTP 422, or WebSocket close 1008). */
  | { kind: 'rejected'; message: string; issues: ApiIssue[] }
  /** Any other HTTP error status. */
  | { kind: 'server'; status: number; message: string }
  /** The service answered, but not in the expected shape. */
  | { kind: 'protocol'; message: string }
  | { kind: 'timeout'; message: string }
  | { kind: 'aborted'; message: string };

export type Result<T> = { ok: true; value: T } | { ok: false; error: SimError };

export const toIssues = (issues: readonly z.infer<typeof PydanticIssueSchema>[]): ApiIssue[] =>
  issues.map(({ loc, msg }) => ({ path: loc, message: msg }));

function describeZodError(what: string, error: z.ZodError): string {
  const first = error.issues[0];
  const where = first && first.path.length > 0 ? ` at ${first.path.join('.')}` : '';
  return `Unexpected ${what} from the simulation service${where}: ${first?.message ?? 'invalid'}`;
}

// ---- Trajectories ----

/**
 * Columns the viewer loads. The service also sends mass, Mach, dynamic pressure and
 * acceleration; the dashboard derives its own from position and velocity, so every source is
 * treated alike, and its tests compare those against the simulator (docs/dashboard.md).
 */
const VIEWER_COLUMNS = ['t_s', 'lat_deg', 'lon_deg', 'alt_m', 've_mps', 'vn_mps', 'vu_mps'];

/** Runs service output through the same validation as an uploaded file. */
export function toViewerTrajectory(header: TrajectoryHeader, rows: readonly (readonly number[])[]) {
  const picked = VIEWER_COLUMNS.map((c) => header.columns.indexOf(c)).filter((i) => i !== -1);
  return parseTrajectoryJson({
    ...header,
    columns: picked.map((i) => header.columns[i]),
    rows: rows.map((row) => picked.map((i) => row[i])),
  });
}

export interface SimulationResult {
  trajectory: Trajectory;
  header: TrajectoryHeader;
  rows: number[][];
  events: SimEvent[];
  summary: Summary;
}

// ---- Client ----

export interface SimClient {
  readonly baseUrl: string;
  readonly streamUrl: string;
  health: (signal?: AbortSignal) => Promise<Result<Health>>;
  simulate: (scenario: ScenarioRequest, signal?: AbortSignal) => Promise<Result<SimulationResult>>;
  ensemble: (request: EnsembleRequest, signal?: AbortSignal) => Promise<Result<EnsembleResult>>;
}

/** ws:// or wss:// for the service's /stream endpoint. */
export function streamUrlFor(baseUrl: string): string {
  const url = new URL('stream', baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

const TIMED_OUT = Symbol('timed out');

export function createSimClient(
  baseUrl = SIM_API_URL,
  timeoutMs = REQUEST_TIMEOUT_MS,
  ensembleTimeoutMs = ENSEMBLE_TIMEOUT_MS,
): SimClient {
  const root = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  async function request(
    path: string,
    init: RequestInit,
    signal?: AbortSignal,
    limitMs = timeoutMs,
  ): Promise<Result<unknown>> {
    // A local controller rather than AbortSignal.any/timeout, which some runtimes lack.
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(TIMED_OUT);
    }, limitMs);
    const onAbort = () => {
      controller.abort();
    };
    signal?.addEventListener('abort', onAbort);
    try {
      let response: Response;
      try {
        response = await fetch(new URL(path, root), { ...init, signal: controller.signal });
      } catch (error) {
        if (controller.signal.reason === TIMED_OUT)
          return fail({
            kind: 'timeout',
            message: `No answer from ${baseUrl} within ${String(limitMs / 1000)} s`,
          });
        if (signal?.aborted) return fail({ kind: 'aborted', message: 'Cancelled' });
        const detail = error instanceof Error ? error.message : String(error);
        return fail({
          kind: 'network',
          message: `Could not reach the simulation service at ${baseUrl} (${detail})`,
        });
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = undefined;
      }
      if (response.ok) return { ok: true, value: body };
      const parsed = ErrorBodySchema.safeParse(body);
      if (response.status === 422 && parsed.success) {
        const { detail } = parsed.data;
        return fail(
          typeof detail === 'string'
            ? { kind: 'rejected', message: detail, issues: [{ path: [], message: detail }] }
            : {
                kind: 'rejected',
                message: 'The service rejected the scenario',
                issues: toIssues(detail),
              },
        );
      }
      const detail =
        parsed.success && typeof parsed.data.detail === 'string' ? `: ${parsed.data.detail}` : '';
      return fail({
        kind: 'server',
        status: response.status,
        message: `The simulation service answered HTTP ${String(response.status)}${detail}`,
      });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  return {
    baseUrl,
    streamUrl: streamUrlFor(baseUrl),

    async health(signal) {
      const result = await request('health', { method: 'GET' }, signal);
      if (!result.ok) return result;
      const health = HealthSchema.safeParse(result.value);
      return health.success
        ? { ok: true, value: health.data }
        : fail({ kind: 'protocol', message: describeZodError('health response', health.error) });
    },

    async simulate(scenario, signal) {
      const result = await request(
        'simulate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(scenario),
        },
        signal,
      );
      if (!result.ok) return result;
      const parsed = SimulationResponseSchema.safeParse(result.value);
      if (!parsed.success) {
        return fail({
          kind: 'protocol',
          message: describeZodError('simulation response', parsed.error),
        });
      }
      const {
        trajectory: { rows, ...header },
        events,
        summary,
      } = parsed.data;
      const trajectory = toViewerTrajectory(header, rows);
      if (!trajectory.ok) {
        return fail({
          kind: 'protocol',
          message: `The simulated trajectory is invalid: ${trajectory.errors.join('; ')}`,
        });
      }
      return {
        ok: true,
        value: { trajectory: trajectory.trajectory, header, rows, events, summary },
      };
    },

    async ensemble(ensembleRequest, signal) {
      const result = await request(
        'ensemble',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(ensembleRequest),
        },
        signal,
        ensembleTimeoutMs,
      );
      if (!result.ok) return result;
      const parsed = EnsembleResponseSchema.safeParse(result.value);
      return parsed.success
        ? { ok: true, value: parsed.data }
        : fail({ kind: 'protocol', message: describeZodError('ensemble response', parsed.error) });
    },
  };
}

function fail(error: SimError): { ok: false; error: SimError } {
  return { ok: false, error };
}
