import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { SIM_URL, recorded, simServer, installSimServer } from '../test/simServer.ts';
import { createSimClient, streamUrlFor, toViewerTrajectory } from './api.ts';
import { defaultDraft, validateDraft } from './scenario.ts';

installSimServer();

const client = createSimClient(SIM_URL);
const scenario = (() => {
  const result = validateDraft(defaultDraft());
  if (!result.ok) throw new Error('default draft is invalid');
  return result.request;
})();

describe('simulation API client', () => {
  it('checks health', async () => {
    expect(await client.health()).toEqual({ ok: true, value: { status: 'ok', version: '0.3.0' } });
  });

  it('returns a validated trajectory with events and summary', async () => {
    const result = await client.simulate(scenario);
    if (!result.ok) throw new Error(result.error.message);
    const { trajectory, events, summary, rows } = result.value;
    expect(trajectory.name).toBe('Sounding rocket (simulated)');
    expect(trajectory.vehicle).toBe('sounding-rocket');
    expect(trajectory.samples).toHaveLength(recorded.simulate.trajectory.rows.length);
    expect(trajectory.samples[0]).toEqual({
      t: 0,
      lat: 37.8402,
      lon: -75.4788,
      alt: 0,
      velEnu: { e: 0, n: 0, u: 0 },
    });
    expect(rows[0]).toHaveLength(11); // all service columns kept for the dashboard
    expect(events.map((e) => e.name)).toEqual([
      'rail_exit',
      'max_q',
      'burnout',
      'apogee',
      'impact',
    ]);
    expect(summary.termination).toBe('impact');
  });

  it('sends the scenario as JSON', async () => {
    let body: unknown;
    simServer.use(
      http.post(`${SIM_URL}/simulate`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(recorded.simulate);
      }),
    );
    await client.simulate(scenario);
    expect(body).toEqual(scenario);
  });

  it('reports field errors from a 422', async () => {
    simServer.use(
      http.post(`${SIM_URL}/simulate`, () => HttpResponse.json(recorded.field422, { status: 422 })),
    );
    const result = await client.simulate(scenario);
    expect(!result.ok && result.error).toEqual({
      kind: 'rejected',
      message: 'The service rejected the scenario',
      issues: [
        {
          path: ['body', 'launch', 'elevation_deg'],
          message: 'Input should be less than or equal to 90',
        },
      ],
    });
  });

  it('reports a vehicle that cannot fly', async () => {
    simServer.use(
      http.post(`${SIM_URL}/simulate`, () =>
        HttpResponse.json(recorded.cannotFly422, { status: 422 }),
      ),
    );
    const result = await client.simulate(scenario);
    expect(!result.ok && result.error.kind).toBe('rejected');
    expect(!result.ok && result.error.message).toMatch(/never left the launch rail/);
  });

  it('reports other HTTP errors', async () => {
    simServer.use(
      http.post(
        `${SIM_URL}/simulate`,
        () => new HttpResponse('Internal Server Error', { status: 500 }),
      ),
    );
    const result = await client.simulate(scenario);
    expect(!result.ok && result.error).toEqual({
      kind: 'server',
      status: 500,
      message: 'The simulation service answered HTTP 500',
    });
  });

  it('reports an unreachable service', async () => {
    simServer.use(http.get(`${SIM_URL}/health`, () => HttpResponse.error()));
    const result = await client.health();
    expect(!result.ok && result.error.kind).toBe('network');
    expect(!result.ok && result.error.message).toMatch(
      /^Could not reach the simulation service at http:\/\/localhost:8000/,
    );
  });

  it('rejects responses of the wrong shape', async () => {
    simServer.use(
      http.get(`${SIM_URL}/health`, () => HttpResponse.json({ status: 'ok', version: 3 })),
    );
    const result = await client.health();
    expect(!result.ok && result.error).toEqual({
      kind: 'protocol',
      message: expect.stringMatching(
        /^Unexpected health response from the simulation service at version: /,
      ) as string,
    });
  });

  it('rejects a trajectory the viewer would refuse', async () => {
    const broken = structuredClone(recorded.simulate);
    const second = broken.trajectory.rows[1];
    if (second) second[1] = 95; // latitude out of range
    simServer.use(http.post(`${SIM_URL}/simulate`, () => HttpResponse.json(broken)));
    const result = await client.simulate(scenario);
    expect(!result.ok && result.error.kind).toBe('protocol');
    expect(!result.ok && result.error.message).toMatch(
      /rows\[1\], lat_deg: must be between -90 and 90 deg/,
    );
  });

  it('times out', async () => {
    simServer.use(
      http.get(`${SIM_URL}/health`, async () => {
        await delay('infinite');
        return HttpResponse.json(recorded.health);
      }),
    );
    const result = await createSimClient(SIM_URL, 20).health();
    expect(!result.ok && result.error).toEqual({
      kind: 'timeout',
      message: 'No answer from http://localhost:8000 within 0.02 s',
    });
  });

  it('can be cancelled', async () => {
    simServer.use(
      http.get(`${SIM_URL}/health`, async () => {
        await delay('infinite');
        return HttpResponse.json(recorded.health);
      }),
    );
    const controller = new AbortController();
    const pending = client.health(controller.signal);
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: { kind: 'aborted', message: 'Cancelled' } });
  });
});

describe('helpers', () => {
  it('derives the stream URL', () => {
    expect(streamUrlFor('http://localhost:8000')).toBe('ws://localhost:8000/stream');
    expect(streamUrlFor('https://sim.example.org/api/')).toBe('wss://sim.example.org/api/stream');
  });

  it('keeps only the columns the viewer reads', () => {
    const header = {
      format: 'flight-trajectory/v1' as const,
      name: 'x',
      vehicle: 'other',
      epoch: '2026-06-01T15:00:00Z',
      height_reference: 'WGS84_ELLIPSOID',
      columns: ['t_s', 'mach', 'lat_deg', 'lon_deg', 'alt_m'],
    };
    const result = toViewerTrajectory(header, [
      [0, 0.1, 1, 2, 3],
      [1, 0.2, 1, 2, 4],
    ]);
    expect(result).toEqual({
      ok: true,
      warnings: [],
      trajectory: expect.objectContaining({
        samples: [
          { t: 0, lat: 1, lon: 2, alt: 3 },
          { t: 1, lat: 1, lon: 2, alt: 4 },
        ],
      }) as unknown,
    });
  });
});
