import { describe, expect, it } from 'vitest';
import {
  STREAM_URL,
  installSimServer,
  recorded,
  replay,
  simServer,
  streamLink,
} from '../test/simServer.ts';
import { defaultDraft, validateDraft } from './scenario.ts';
import {
  CLOSE_POLICY_VIOLATION,
  DEFAULT_BACKOFF,
  LiveSession,
  backoffDelay,
  type LiveSessionEvent,
  type LiveSessionOptions,
  type LiveStatus,
} from './liveSession.ts';
import type { StreamRequest } from './api.ts';

installSimServer();

const draft = validateDraft(defaultDraft());
if (!draft.ok) throw new Error('default draft is invalid');
const REQUEST: StreamRequest = { scenario: draft.request, realtime_factor: null };
const FAST = { baseMs: 1, maxMs: 4, maxRetries: 3 };
const TERMINAL: readonly LiveStatus[] = ['done', 'failed', 'cancelled'];

const recordedRows = recorded.stream.flatMap((m) =>
  m.type === 'samples' ? (m as unknown as { rows: number[][] }).rows : [],
);

function run(options: Partial<LiveSessionOptions> = {}, onStart?: (s: LiveSession) => void) {
  const { onEvent: observe, ...rest } = options;
  const events: LiveSessionEvent[] = [];
  return new Promise<LiveSessionEvent[]>((resolve) => {
    const session = new LiveSession({
      url: STREAM_URL,
      request: REQUEST,
      backoff: FAST,
      random: () => 0,
      ...rest,
      onEvent: (event) => {
        events.push(event);
        observe?.(event);
        if (event.type === 'status' && TERMINAL.includes(event.status)) resolve(events);
      },
    });
    session.start();
    onStart?.(session);
  });
}

const statuses = (events: LiveSessionEvent[]) =>
  events.flatMap((e) =>
    e.type === 'status' ? [e.retry > 0 ? `${e.status}#${String(e.retry)}` : e.status] : [],
  );

/** Rows the consumer would hold at the end: everything after the last reset. */
function finalRows(events: LiveSessionEvent[]): number[][] {
  const lastReset = events.findLastIndex((e) => e.type === 'reset');
  return events.slice(lastReset + 1).flatMap((e) => (e.type === 'samples' ? e.rows : []));
}

/** Replaces the stream handler; `onConnection` gets the 0-based connection number. */
function serveStream(
  onConnection: (args: { client: Parameters<typeof replay>[0]; connection: number }) => void,
) {
  let connection = 0;
  simServer.use(
    streamLink.addEventListener('connection', ({ client }) => {
      const n = connection++;
      client.addEventListener('message', (event) => {
        // Unlike HTTP, every matching WebSocket handler runs; stop the default replay.
        event.stopImmediatePropagation();
        onConnection({ client, connection: n });
      });
    }),
  );
  return () => connection;
}

describe('LiveSession', () => {
  it('streams header, samples, events, and the summary', async () => {
    const events = await run();
    expect(statuses(events)).toEqual(['connecting', 'streaming', 'done']);
    expect(events.find((e) => e.type === 'header')).toMatchObject({
      trajectory: { columns: expect.arrayContaining(['t_s', 'mach']) as unknown },
    });
    expect(finalRows(events)).toEqual(recordedRows);
    expect(events.flatMap((e) => (e.type === 'event' ? [e.event.name] : []))).toEqual([
      'rail_exit',
      'burnout',
      'apogee',
      'impact',
    ]);
    expect(events.find((e) => e.type === 'done')).toMatchObject({
      summary: { termination: 'impact' },
    });
  });

  it('sends the request once the socket opens', async () => {
    let received: unknown;
    simServer.use(
      streamLink.addEventListener('connection', ({ client }) => {
        client.addEventListener('message', (event) => {
          event.stopImmediatePropagation();
          received = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          replay(client, recorded.stream);
        });
      }),
    );
    await run();
    expect(received).toEqual(REQUEST);
  });

  it('reconnects after a dropped connection and restarts the stream from scratch', async () => {
    const connections = serveStream(({ client, connection }) => {
      // First connection: header and two messages, then an abnormal close.
      if (connection === 0) replay(client, recorded.stream.slice(0, 3), 1011);
      else replay(client, recorded.stream);
    });
    const events = await run();
    expect(connections()).toBe(2);
    expect(statuses(events)).toEqual([
      'connecting',
      'streaming',
      'reconnecting#1',
      'connecting#1',
      'streaming#1',
      'done#1',
    ]);
    expect(events.filter((e) => e.type === 'reset')).toHaveLength(1);
    expect(finalRows(events)).toEqual(recordedRows); // nothing duplicated from the first attempt
  });

  it('backs off between reconnects and gives up after the retry budget', async () => {
    const connections = serveStream(({ client }) => {
      replay(client, [], 1011);
    });
    const events = await run();
    expect(connections()).toBe(FAST.maxRetries + 1);
    const waits = events.flatMap((e) =>
      e.type === 'status' && e.status === 'reconnecting' ? [e.retryInMs] : [],
    );
    expect(waits).toEqual([0.5, 1, 2]); // base 1 ms doubling, × 0.5 with random() = 0
    expect(events.at(-2)).toEqual({
      type: 'failed',
      error: {
        kind: 'network',
        message: `Lost the connection to ${STREAM_URL} (close code 1011) and 3 reconnects failed`,
      },
    });
    // No reset: no data had arrived, so there was nothing to throw away.
    expect(events.some((e) => e.type === 'reset')).toBe(false);
  });

  it('fails without retrying when the server rejects the scenario', async () => {
    const connections = serveStream(({ client }) => {
      replay(
        client,
        [
          {
            type: 'error',
            errors: [
              {
                loc: ['scenario', 'launch', 'lat_deg'],
                msg: 'Input should be less than or equal to 90',
                type: 'less_than_equal',
              },
            ],
          },
        ],
        CLOSE_POLICY_VIOLATION,
      );
    });
    const events = await run();
    expect(connections()).toBe(1);
    expect(statuses(events)).toEqual(['connecting', 'failed']);
    expect(events.at(-2)).toEqual({
      type: 'failed',
      error: {
        kind: 'rejected',
        message: 'Input should be less than or equal to 90',
        issues: [
          {
            path: ['scenario', 'launch', 'lat_deg'],
            message: 'Input should be less than or equal to 90',
          },
        ],
      },
    });
  });

  it('fails on a simulation error that arrives mid-stream', async () => {
    serveStream(({ client }) => {
      replay(
        client,
        [
          recorded.stream[0],
          { type: 'error', errors: [{ msg: 'The vehicle never left the launch rail' }] },
        ],
        CLOSE_POLICY_VIOLATION,
      );
    });
    const events = await run();
    expect(statuses(events)).toEqual(['connecting', 'streaming', 'failed']);
    expect(events.at(-2)).toMatchObject({
      error: { kind: 'rejected', message: 'The vehicle never left the launch rail' },
    });
  });

  it('fails without retrying on a message it does not understand', async () => {
    const connections = serveStream(({ client }) => {
      replay(client, [{ type: 'samples', rows: [['not', 'numbers']] }]);
    });
    const events = await run();
    expect(connections()).toBe(1);
    expect(events.at(-2)).toMatchObject({ type: 'failed', error: { kind: 'protocol' } });
  });

  it('stops reconnecting when cancelled', async () => {
    const connections = serveStream(({ client }) => {
      replay(client, [], 1011);
    });
    let session: LiveSession | undefined;
    const events = await run(
      {
        backoff: { baseMs: 10_000, maxMs: 10_000, maxRetries: 5 },
        onEvent: (event) => {
          if (event.type === 'status' && event.status === 'reconnecting') session?.cancel();
        },
      },
      (s) => {
        session = s;
      },
    );
    expect(statuses(events)).toEqual(['connecting', 'reconnecting#1', 'cancelled#1']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(connections()).toBe(1);
  });
});

describe('LiveSession connect timeout', () => {
  /** A socket that never opens, like one aimed at a host that drops packets. */
  class HangingSocket extends EventTarget {
    readyState: number = WebSocket.CONNECTING;
    closed = false;
    send(): void {
      throw new Error('not open');
    }
    close(): void {
      this.closed = true;
      this.readyState = WebSocket.CLOSED;
    }
  }

  it('gives up on a socket that never opens and retries', async () => {
    const sockets: HangingSocket[] = [];
    const events = await run({
      connectTimeoutMs: 5,
      backoff: { baseMs: 1, maxMs: 1, maxRetries: 2 },
      createSocket: () => {
        const socket = new HangingSocket();
        sockets.push(socket);
        return socket as unknown as WebSocket;
      },
    });
    expect(sockets).toHaveLength(3);
    expect(sockets.every((s) => s.closed)).toBe(true);
    expect(statuses(events)).toEqual([
      'connecting',
      'reconnecting#1',
      'connecting#1',
      'reconnecting#2',
      'connecting#2',
      'failed#2',
    ]);
    expect(events.at(-2)).toMatchObject({
      error: {
        message: `Lost the connection to ${STREAM_URL} (no connection within 0.005 s) and 2 reconnects failed`,
      },
    });
  });
});

describe('backoffDelay', () => {
  it('doubles from the base, caps, and jitters into [0.5, 1) of that', () => {
    const at = (retry: number, r: number) => backoffDelay(retry, DEFAULT_BACKOFF, () => r);
    expect([1, 2, 3, 4, 5, 6].map((n) => at(n, 0))).toEqual([250, 500, 1000, 2000, 4000, 4000]);
    expect(at(1, 0.999999)).toBeCloseTo(500, 3);
  });
});
