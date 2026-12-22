/**
 * Runs simulations and feeds the results to the stores. Plain functions, not hooks, so the
 * same code serves buttons, tests, and any later caller.
 */
import { simulationEvents } from '../flight/events.ts';
import { loadParsed } from '../loading/loadTrajectory.ts';
import { useAppStore } from '../playback/store.ts';
import {
  createSimClient,
  toViewerTrajectory,
  type SimClient,
  type SimError,
  type SimEvent,
} from './api.ts';
import {
  DEFAULT_BACKOFF,
  LiveSession,
  type BackoffOptions,
  type LiveSessionEvent,
} from './liveSession.ts';
import { mapIssuesToFields, validateDraft, type ScenarioRequest } from './scenario.ts';
import { useSimStore, type LiveState } from './store.ts';

/** Live rows reach the store (and so the globe) at most this often. */
export const LIVE_FLUSH_MS = 200;

let client: SimClient = createSimClient();
let backoff: BackoffOptions | undefined;
let runAbort: AbortController | undefined;
let session: LiveSession | undefined;
let liveId = 0;

/** Test hook: point the controller at another service URL or retry timing. */
export function configureController(options: { client?: SimClient; backoff?: BackoffOptions }) {
  if (options.client) client = options.client;
  backoff = options.backoff;
}

const sim = () => useSimStore.getState();

export async function checkService(): Promise<void> {
  useSimStore.setState({ service: { status: 'checking' } });
  const result = await client.health();
  useSimStore.setState({
    service: result.ok
      ? { status: 'online', version: result.value.version }
      : { status: 'offline', error: result.error },
  });
}

/** Validates the form; on failure shows the errors and returns undefined. */
function validatedRequest(): ScenarioRequest | undefined {
  const result = validateDraft(sim().draft);
  if (result.ok) {
    sim().setErrors({}, []);
    return result.request;
  }
  sim().setErrors(result.fieldErrors, result.formErrors);
  return undefined;
}

/** Puts a server-side rejection on the form fields; marks the service offline if unreachable. */
function reportError(error: SimError): void {
  if (error.kind === 'rejected') {
    const { fieldErrors, formErrors } = mapIssuesToFields(error.issues);
    sim().setErrors(fieldErrors, formErrors);
  }
  if (error.kind === 'network' || error.kind === 'timeout') {
    useSimStore.setState({ service: { status: 'offline', error } });
  }
}

export async function runSimulation(): Promise<void> {
  const request = validatedRequest();
  if (!request) return;
  stopLive();
  runAbort?.abort();
  const abort = new AbortController();
  runAbort = abort;
  useSimStore.setState({ run: { status: 'running' } });

  const result = await client.simulate(request, abort.signal);
  if (abort.signal.aborted) return;
  runAbort = undefined;
  if (!result.ok) {
    reportError(result.error);
    useSimStore.setState({ run: { status: 'failed', error: result.error } });
    return;
  }
  const { trajectory, ...rest } = result.value;
  useSimStore.setState({
    run: { status: 'succeeded', result: rest },
    service: { status: 'online', version: versionOf(sim().service) },
  });
  loadParsed(
    `Simulation: ${trajectory.name}`,
    { ok: true, trajectory, warnings: [] },
    simulationEvents(rest.events),
  );
}

const versionOf = (service: ReturnType<typeof sim>['service']) =>
  service.status === 'online' ? service.version : 'unknown';

export function cancelRun(): void {
  runAbort?.abort();
  runAbort = undefined;
  useSimStore.setState({ run: { status: 'idle' } });
}

// ---- Live ----

export function startLive(): void {
  const request = validatedRequest();
  if (!request) return;
  cancelRun();
  stopLive();

  const id = ++liveId;
  let pendingRows: number[][] = [];
  let flushTimer: ReturnType<typeof setTimeout> | undefined;

  const update = (patch: Partial<LiveState>) => {
    const live = sim().live;
    if (live?.id === id) useSimStore.setState({ live: { ...live, ...patch } });
  };
  const flush = () => {
    if (flushTimer !== undefined) clearTimeout(flushTimer);
    flushTimer = undefined;
    const live = sim().live;
    if (pendingRows.length === 0 || live?.id !== id) return;
    const rows = live.rows.concat(pendingRows);
    pendingRows = [];
    update({ rows });
  };

  const onEvent = (event: LiveSessionEvent) => {
    switch (event.type) {
      case 'status':
        flush();
        update({ status: event.status, retry: event.retry, retryInMs: event.retryInMs });
        break;
      case 'reset':
        pendingRows = [];
        flush();
        update({ header: null, rows: [], events: [] });
        break;
      case 'header':
        update({ header: event.trajectory });
        break;
      case 'samples':
        // A loop, not push(...rows): spreading a huge batch would overflow the call stack.
        for (const row of event.rows) pendingRows.push(row);
        flushTimer ??= setTimeout(flush, LIVE_FLUSH_MS);
        break;
      case 'event': {
        flush();
        const events: SimEvent[] = [...(sim().live?.events ?? []), event.event];
        update({ events });
        break;
      }
      case 'done':
        flush();
        finishLive(id, event.summary);
        break;
      case 'failed':
        flush();
        reportError(event.error);
        update({ error: event.error });
        break;
    }
  };

  useAppStore.getState().unloadTrajectory();
  useSimStore.setState({
    live: {
      id,
      status: 'connecting',
      retry: 0,
      maxRetries: (backoff ?? DEFAULT_BACKOFF).maxRetries,
      retryInMs: null,
      header: null,
      rows: [],
      events: [],
      summary: null,
      error: null,
      azimuthDeg: request.launch.azimuth_deg,
    },
    run: { status: 'idle' },
  });
  session = new LiveSession({
    url: client.streamUrl,
    request: { scenario: request, realtime_factor: sim().realtimeFactor },
    onEvent,
    ...(backoff ? { backoff } : {}),
  });
  session.start();
}

/** The stream finished: load it as a normal trajectory so it can be replayed. */
/** The stream reports max q only in the summary; POST /simulate lists it as an event. */
export function withMaxQ(
  events: readonly SimEvent[],
  summary: NonNullable<LiveState['summary']>,
): SimEvent[] {
  if (summary.max_q_pa <= 0 || events.some((e) => e.name === 'max_q')) return [...events];
  const maxQ: SimEvent = { name: 'max_q', t_s: summary.max_q_time_s, alt_m: Number.NaN };
  return [...events, maxQ].sort((a, b) => a.t_s - b.t_s);
}

function finishLive(id: number, summary: NonNullable<LiveState['summary']>): void {
  const live = sim().live;
  if (live?.id !== id || !live.header) return;
  session = undefined;
  const { header, rows, events } = live;
  const parsed = toViewerTrajectory(header, rows);
  if (!parsed.ok) {
    const error: SimError = {
      kind: 'protocol',
      message: `The streamed trajectory is invalid: ${parsed.errors.join('; ')}`,
    };
    useSimStore.setState({ live: { ...live, status: 'failed', error } });
    return;
  }
  useSimStore.setState({
    live: null,
    run: { status: 'succeeded', result: { header, rows, events, summary } },
  });
  loadParsed(
    `Simulation: ${parsed.trajectory.name}`,
    parsed,
    simulationEvents(withMaxQ(events, summary)),
  );
}

/** Stops a live run but keeps what it drew, so the partial path stays visible. */
export function cancelLive(): void {
  session?.cancel();
  session = undefined;
}

/** Stops any live run and removes it from the globe. */
export function stopLive(): void {
  cancelLive();
  useSimStore.setState({ live: null });
}
