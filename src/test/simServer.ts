/**
 * Mock Service Worker setup for the simulation service. Handlers replay responses recorded from
 * the real service (test-vectors/api, kept current by sim/tests/test_api_fixtures.py).
 */
import type { JsonBodyType } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { ws } from 'msw/ws';
import { afterAll, afterEach, beforeAll } from 'vitest';
import ensembleJson from '../../test-vectors/api/ensemble-response.json?raw';
import healthJson from '../../test-vectors/api/health.json?raw';
import field422Json from '../../test-vectors/api/simulate-422-field.json?raw';
import cannotFly422Json from '../../test-vectors/api/simulate-422-cannot-fly.json?raw';
import simulateJson from '../../test-vectors/api/simulate-response.json?raw';
import streamJson from '../../test-vectors/api/stream-messages.json?raw';
import { DEFAULT_SIM_API_URL, streamUrlFor } from '../simulation/api.ts';

export const SIM_URL = DEFAULT_SIM_API_URL;
export const STREAM_URL = streamUrlFor(SIM_URL);

type Json = Record<string, JsonBodyType>;

export const recorded = {
  health: JSON.parse(healthJson) as Json,
  simulate: JSON.parse(simulateJson) as Json & {
    trajectory: { rows: number[][] };
    events: { name: string }[];
    summary: { apogee_m: number };
  },
  field422: JSON.parse(field422Json) as Json,
  cannotFly422: JSON.parse(cannotFly422Json) as Json,
  stream: JSON.parse(streamJson) as (Json & { type: string })[],
  ensemble: JSON.parse(ensembleJson) as Json & {
    name: string;
    runs: { path: number[][] }[];
    nominal: { summary: { apogee_m: number; ground_range_m: number } };
    spread: Record<string, { p5: number; p50: number; p95: number; sd: number }>;
  },
};

export const streamLink = ws.link(STREAM_URL);

/** Sends messages one per macrotask, like a real socket, then closes normally. */
export function replay(
  client: { send: (data: string) => void; close: (code?: number, reason?: string) => void },
  messages: readonly unknown[],
  closeCode = 1000,
): void {
  let i = 0;
  const next = () => {
    const message = messages[i++];
    if (message === undefined) {
      // MSW delivers send() asynchronously but close() at once; defer so messages arrive first.
      setTimeout(() => {
        client.close(closeCode);
      }, 0);
      return;
    }
    client.send(JSON.stringify(message));
    setTimeout(next, 0);
  };
  next();
}

export const handlers = [
  http.get(`${SIM_URL}/health`, () => HttpResponse.json(recorded.health)),
  http.post(`${SIM_URL}/simulate`, () => HttpResponse.json(recorded.simulate)),
  http.post(`${SIM_URL}/ensemble`, () => HttpResponse.json(recorded.ensemble)),
  streamLink.addEventListener('connection', ({ client }) => {
    client.addEventListener('message', () => {
      replay(client, recorded.stream);
    });
  }),
];

export const simServer = setupServer(...handlers);

/** Call at the top of a test file that talks to the simulation service. */
export function installSimServer(): void {
  beforeAll(() => {
    // MSW 3: onUnhandledFrame (was onUnhandledRequest) also covers WebSocket connections.
    simServer.listen({ onUnhandledFrame: 'error' });
  });
  afterEach(() => {
    simServer.resetHandlers();
  });
  afterAll(() => {
    simServer.close();
  });
}
