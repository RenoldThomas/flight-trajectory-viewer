/**
 * One live simulation over the service's WebSocket (/stream). The server keeps no state between
 * connections and the simulation is deterministic, so after a dropped connection the session
 * reconnects with exponential backoff and starts the stream again; it emits `reset` first so
 * the consumer drops the partial rows instead of duplicating them.
 *
 * Not retried: the server rejecting the scenario (close 1008, or an `error` message), messages
 * that fail validation, a normal close after `done`, and cancel().
 */
import {
  StreamMessageSchema,
  toIssues,
  type SimError,
  type SimEvent,
  type StreamRequest,
  type Summary,
  type TrajectoryHeader,
} from './api.ts';

export type LiveStatus =
  'connecting' | 'streaming' | 'reconnecting' | 'done' | 'failed' | 'cancelled';

export type LiveSessionEvent =
  | { type: 'status'; status: LiveStatus; retry: number; retryInMs: number | null }
  | { type: 'reset' }
  | { type: 'header'; trajectory: TrajectoryHeader }
  | { type: 'samples'; rows: number[][] }
  | { type: 'event'; event: SimEvent }
  | { type: 'done'; summary: Summary }
  | { type: 'failed'; error: SimError };

export interface BackoffOptions {
  baseMs: number;
  maxMs: number;
  /** Total reconnects allowed in one session. */
  maxRetries: number;
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 500, maxMs: 8_000, maxRetries: 5 };

/**
 * A socket that has not opened by then counts as a failed attempt. Without this, a host that
 * drops packets leaves the session "connecting" until the browser's own TCP timeout.
 */
export const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;

/** Close code for a policy violation; the service uses it for an invalid scenario. */
export const CLOSE_POLICY_VIOLATION = 1008;

/**
 * Delay before reconnect number `retry` (1-based): base × 2^(retry−1), capped, then scaled by
 * a random factor in [0.5, 1) so clients that dropped together do not reconnect together.
 */
export function backoffDelay(
  retry: number,
  { baseMs, maxMs }: BackoffOptions,
  random: () => number,
): number {
  const exponential = Math.min(maxMs, baseMs * 2 ** (retry - 1));
  return exponential * (0.5 + random() / 2);
}

export interface LiveSessionOptions {
  url: string;
  request: StreamRequest;
  onEvent: (event: LiveSessionEvent) => void;
  backoff?: BackoffOptions;
  connectTimeoutMs?: number;
  /** Injection points for tests. */
  createSocket?: (url: string) => WebSocket;
  schedule?: (callback: () => void, ms: number) => () => void;
  random?: () => number;
}

const defaultSchedule = (callback: () => void, ms: number) => {
  const id = setTimeout(callback, ms);
  return () => {
    clearTimeout(id);
  };
};

export class LiveSession {
  private readonly options: Required<LiveSessionOptions>;
  private socket: WebSocket | undefined;
  private cancelTimer: (() => void) | undefined;
  private retries = 0;
  private receivedData = false;
  private finished = false;
  private rejection: SimError | undefined;

  constructor(options: LiveSessionOptions) {
    this.options = {
      backoff: DEFAULT_BACKOFF,
      connectTimeoutMs: DEFAULT_CONNECT_TIMEOUT_MS,
      createSocket: (url) => new WebSocket(url),
      schedule: defaultSchedule,
      random: Math.random,
      ...options,
    };
  }

  start(): void {
    this.connect();
  }

  cancel(): void {
    if (this.finished) return;
    this.finished = true;
    this.cancelTimer?.();
    this.closeSocket(1000, 'cancelled');
    this.status('cancelled');
  }

  private emit(event: LiveSessionEvent): void {
    this.options.onEvent(event);
  }

  private status(status: LiveStatus, retryInMs: number | null = null): void {
    this.emit({ type: 'status', status, retry: this.retries, retryInMs });
  }

  private connect(): void {
    this.rejection = undefined;
    this.status('connecting');
    let socket: WebSocket;
    try {
      socket = this.options.createSocket(this.options.url);
    } catch (error) {
      this.fail({
        kind: 'network',
        message: `Could not open ${this.options.url}: ${String(error)}`,
      });
      return;
    }
    this.socket = socket;
    const cancelConnectTimeout = this.options.schedule(() => {
      if (socket !== this.socket || socket.readyState !== WebSocket.CONNECTING) return;
      this.socket = undefined; // ignore whatever this socket reports from now on
      socket.close();
      const seconds = String(this.options.connectTimeoutMs / 1000);
      this.scheduleReconnect(`no connection within ${seconds} s`);
    }, this.options.connectTimeoutMs);
    socket.addEventListener('open', () => {
      cancelConnectTimeout();
      socket.send(JSON.stringify(this.options.request));
    });
    socket.addEventListener('message', (event: MessageEvent) => {
      if (socket === this.socket) this.handleMessage(event.data);
    });
    socket.addEventListener('close', (event: CloseEvent) => {
      cancelConnectTimeout();
      if (socket === this.socket) this.handleClose(event.code);
    });
  }

  private handleMessage(data: unknown): void {
    if (this.finished) return;
    let json: unknown;
    try {
      json = JSON.parse(typeof data === 'string' ? data : '');
    } catch {
      this.fail({
        kind: 'protocol',
        message: 'The simulation service sent a message that is not JSON',
      });
      return;
    }
    const parsed = StreamMessageSchema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      this.fail({
        kind: 'protocol',
        message:
          `Unexpected stream message from the simulation service: ${issue?.path.join('.') ?? ''} ${issue?.message ?? ''}`.trim(),
      });
      return;
    }
    const message = parsed.data;
    switch (message.type) {
      case 'header':
        this.receivedData = true;
        this.status('streaming');
        this.emit({ type: 'header', trajectory: message.trajectory });
        break;
      case 'samples':
        this.emit({ type: 'samples', rows: message.rows });
        break;
      case 'event':
        this.emit({ type: 'event', event: message.event });
        break;
      case 'done':
        this.finished = true;
        this.emit({ type: 'done', summary: message.summary });
        this.status('done');
        this.closeSocket(1000, 'done');
        break;
      case 'error': {
        const issues = toIssues(message.errors);
        const message0 =
          issues.length === 1 && issues[0]
            ? issues[0].message
            : 'The service rejected the scenario';
        // The server closes with 1008 right after; fail then, or now if the close never comes.
        this.rejection = { kind: 'rejected', message: message0, issues };
        break;
      }
    }
  }

  private handleClose(code: number): void {
    this.socket = undefined;
    if (this.finished) return;
    if (this.rejection) {
      this.fail(this.rejection);
      return;
    }
    if (code === CLOSE_POLICY_VIOLATION) {
      this.fail({
        kind: 'rejected',
        message: 'The service refused the stream request',
        issues: [],
      });
      return;
    }
    this.scheduleReconnect(`close code ${String(code)}`);
  }

  private scheduleReconnect(why: string): void {
    const { backoff, random, schedule } = this.options;
    if (this.retries >= backoff.maxRetries) {
      this.fail({
        kind: 'network',
        message: `Lost the connection to ${this.options.url} (${why}) and ${String(backoff.maxRetries)} reconnects failed`,
      });
      return;
    }
    this.retries++;
    if (this.receivedData) {
      this.receivedData = false;
      this.emit({ type: 'reset' });
    }
    const delay = backoffDelay(this.retries, backoff, random);
    this.status('reconnecting', delay);
    this.cancelTimer = schedule(() => {
      this.cancelTimer = undefined;
      if (!this.finished) this.connect();
    }, delay);
  }

  private fail(error: SimError): void {
    if (this.finished) return;
    this.finished = true;
    this.closeSocket(1000, 'failed');
    this.emit({ type: 'failed', error });
    this.status('failed');
  }

  private closeSocket(code: number, reason: string): void {
    const socket = this.socket;
    this.socket = undefined;
    if (socket && socket.readyState !== WebSocket.CLOSED) socket.close(code, reason);
  }
}
