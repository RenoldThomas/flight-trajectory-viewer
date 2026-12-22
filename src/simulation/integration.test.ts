// @vitest-environment node
/**
 * Against a real simulation service, not mocks. Skipped unless VITE_SIM_INTEGRATION_URL is set:
 *
 *   (cd sim && .venv/bin/uvicorn flightsim.api:app --port 8000) &
 *   VITE_SIM_INTEGRATION_URL=http://127.0.0.1:8000 npx vitest run src/simulation/integration.test.ts
 *
 * CI runs it in the "integration" job.
 */
import { describe, expect, it } from 'vitest';
import { createSimClient } from './api.ts';
import { LiveSession, type LiveSessionEvent } from './liveSession.ts';
import { defaultDraft, validateDraft, type ScenarioRequest } from './scenario.ts';

const url = import.meta.env.VITE_SIM_INTEGRATION_URL;

function defaultRequest(): ScenarioRequest {
  const result = validateDraft(defaultDraft());
  if (!result.ok) throw new Error('default draft is invalid');
  return result.request;
}

function stream(serviceUrl: string, request: unknown): Promise<LiveSessionEvent[]> {
  const events: LiveSessionEvent[] = [];
  return new Promise((resolve) => {
    new LiveSession({
      url: createSimClient(serviceUrl).streamUrl,
      request: request as never,
      backoff: { baseMs: 100, maxMs: 200, maxRetries: 1 },
      onEvent: (event) => {
        events.push(event);
        if (event.type === 'status' && ['done', 'failed', 'cancelled'].includes(event.status)) {
          resolve(events);
        }
      },
    }).start();
  });
}

// A real run takes seconds: on a CI runner POST /simulate alone took 2.6 s, and the stream
// test runs two simulations at once, which overran vitest's default 5 s.
const REAL_SERVICE_TIMEOUT_MS = 30_000;

describe.skipIf(!url)(
  'simulation service integration',
  { timeout: REAL_SERVICE_TIMEOUT_MS },
  () => {
    // The describe body runs even when skipped, so never build a client from an empty URL.
    const serviceUrl = url ?? 'http://skipped.invalid';
    const client = createSimClient(serviceUrl);

    it('is healthy', async () => {
      expect(await client.health()).toMatchObject({ ok: true, value: { status: 'ok' } });
    });

    it('simulates the default scenario', async () => {
      const result = await client.simulate(defaultRequest());
      if (!result.ok) throw new Error(result.error.message);
      expect(result.value.summary.apogee_m).toBeGreaterThan(100_000);
      expect(result.value.events.at(-1)?.name).toBe('impact');
      expect(result.value.trajectory.samples.length).toBe(result.value.rows.length);
    });

    it('streams exactly the rows that POST /simulate returns', async () => {
      const request = defaultRequest();
      const [posted, events] = await Promise.all([
        client.simulate(request),
        stream(serviceUrl, { scenario: request, realtime_factor: null, batch_size: 50 }),
      ]);
      if (!posted.ok) throw new Error(posted.error.message);
      const streamed = events.flatMap((e) => (e.type === 'samples' ? e.rows : []));
      expect(events.at(-1)).toMatchObject({ type: 'status', status: 'done' });
      expect(streamed).toEqual(posted.value.rows);
    });

    it('runs a small ensemble whose nominal run matches POST /simulate', async () => {
      const request = defaultRequest();
      const coarse = { ...request, numerics: { ...request.numerics, dt_s: 0.1 } };
      const [ensemble, single] = await Promise.all([
        client.ensemble({
          scenario: coarse,
          runs: 4,
          seed: 1,
          perturbations: { drag_scale_sd: 0.05, thrust_scale_sd: 0.02, wind_sd_mps: 2 },
        }),
        client.simulate(coarse),
      ]);
      if (!ensemble.ok) throw new Error(ensemble.error.message);
      if (!single.ok) throw new Error(single.error.message);
      expect(ensemble.value.nominal.summary).toEqual(single.value.summary);
      expect(ensemble.value.runs).toHaveLength(4);
      const spread = ensemble.value.spread.apogee_m;
      expect(spread?.min).toBeLessThanOrEqual(spread?.max ?? NaN);
    });

    it('maps a rejected scenario back to the field', async () => {
      const request = defaultRequest();
      const events = await stream(serviceUrl, {
        scenario: { ...request, launch: { ...request.launch, lat_deg: 100 } },
        realtime_factor: null,
      });
      expect(events.at(-2)).toMatchObject({
        type: 'failed',
        error: { kind: 'rejected', issues: [{ path: ['scenario', 'launch', 'lat_deg'] }] },
      });
    });
  },
);
