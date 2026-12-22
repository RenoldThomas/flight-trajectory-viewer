import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import requestJson from '../../test-vectors/api/ensemble-request.json?raw';
import { installSimServer, recorded, SIM_URL, simServer } from '../test/simServer.ts';
import { createSimClient, type EnsembleRequest } from './api.ts';
import { cancelEnsemble, configureController } from './controller.ts';
import {
  defaultEnsembleDraft,
  ensembleRequest,
  validateEnsembleDraft,
  type EnsembleDraft,
} from './ensembleDraft.ts';
import { EnsembleSection } from './EnsembleSection.tsx';
import { defaultDraft, validateDraft } from './scenario.ts';
import { initialSimState, useSimStore } from './store.ts';

installSimServer();

const sim = () => useSimStore.getState();
const recordedRequest = JSON.parse(requestJson) as EnsembleRequest;
const scenario = (() => {
  const result = validateDraft(defaultDraft());
  if (!result.ok) throw new Error('default draft is invalid');
  return result.request;
})();

describe('ensemble settings', () => {
  const draft = (patch: Partial<EnsembleDraft>) => ({ ...defaultEnsembleDraft(), ...patch });

  it('converts percentages to standard deviations', () => {
    const result = validateEnsembleDraft(draft({ dragPct: '10', thrustPct: '2.5' }));
    expect(result).toEqual({
      ok: true,
      settings: {
        runs: 30,
        seed: 1,
        perturbations: { drag_scale_sd: 0.1, thrust_scale_sd: 0.025, wind_sd_mps: 2 },
      },
    });
    if (!result.ok) return;
    expect(ensembleRequest(scenario, result.settings)).toMatchObject({ path_points: 100 });
  });

  it('reports each bad field', () => {
    const result = validateEnsembleDraft(
      draft({ runs: '2.5', seed: '', dragPct: 'lots', thrustPct: '30', windSdMps: '-1' }),
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        runs: 'Must be a whole number',
        seed: 'Required',
        dragPct: 'Must be a number',
        thrustPct: 'Must be from 0 to 20',
        windSdMps: 'Must be from 0 to 20',
      },
    });
  });
});

describe('ensemble client', () => {
  it('parses the recorded response', async () => {
    const result = await createSimClient(SIM_URL).ensemble(recordedRequest);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.value.runs).toHaveLength(recorded.ensemble.runs.length);
    expect(result.value.nominal.index).toBe(-1);
    expect(result.value.spread.apogee_m?.p50).toBe(recorded.ensemble.spread.apogee_m?.p50);
  });

  it('rejects a response of the wrong shape', async () => {
    simServer.use(http.post(`${SIM_URL}/ensemble`, () => HttpResponse.json({ runs: 'many' })));
    const result = await createSimClient(SIM_URL).ensemble(recordedRequest);
    expect(!result.ok && result.error.kind).toBe('protocol');
  });

  it('allows an ensemble longer than an ordinary request', async () => {
    simServer.use(
      http.post(`${SIM_URL}/ensemble`, async () => {
        await delay(60);
        return HttpResponse.json(recorded.ensemble);
      }),
    );
    // 20 ms for ordinary requests, 2 s for ensembles.
    const result = await createSimClient(SIM_URL, 20, 2000).ensemble(recordedRequest);
    expect(result.ok).toBe(true);
    const short = await createSimClient(SIM_URL, 20, 30).ensemble(recordedRequest);
    expect(!short.ok && short.error.message).toBe(
      'No answer from http://localhost:8000 within 0.03 s',
    );
  });
});

describe('EnsembleSection', () => {
  beforeEach(() => {
    useSimStore.setState(initialSimState);
    configureController({ client: createSimClient(SIM_URL) });
  });
  afterEach(() => {
    cancelEnsemble();
  });

  const renderSection = () => ({ user: userEvent.setup(), ...render(<EnsembleSection />) });

  it('runs an ensemble and shows the spread', async () => {
    const { user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'Run ensemble' }));
    const result = await screen.findByRole('region', { name: 'Ensemble result' });
    const table = within(result).getByRole('table');
    expect(table).toHaveTextContent(`Spread over ${String(recorded.ensemble.runs.length)} runs`);
    const apogee = within(table).getByRole('row', { name: /Apogee \(km\)/ });
    const nominalKm = (recorded.ensemble.nominal.summary.apogee_m / 1000).toFixed(3);
    expect(within(apogee).getAllByRole('cell')[0]).toHaveTextContent(nominalKm);
    expect(sim().ensemble.status).toBe('succeeded');
    await user.click(screen.getByRole('button', { name: 'Clear from globe' }));
    expect(sim().ensemble.status).toBe('idle');
  });

  it('shows imperial units when the scenario form uses them', async () => {
    useSimStore.setState({ draft: defaultDraft('imperial') });
    const { user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'Run ensemble' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('row', { name: /Apogee \(ft\)/ })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /Ground range \(nmi\)/ })).toBeInTheDocument();
  });

  it('marks invalid settings without calling the service', async () => {
    const { user } = renderSection();
    const runs = screen.getByLabelText('Runs');
    await user.clear(runs);
    await user.type(runs, '500');
    await user.click(screen.getByRole('button', { name: 'Run ensemble' }));
    expect(runs).toHaveAttribute('aria-invalid', 'true');
    expect(runs).toHaveAccessibleDescription(/2 to 200 Must be from 2 to 200/);
    expect(sim().ensemble.status).toBe('idle');
    await user.type(runs, '{Backspace}');
    expect(runs).toHaveAttribute('aria-invalid', 'false');
  });

  it('shows the service’s reason when it refuses the request', async () => {
    simServer.use(
      http.post(`${SIM_URL}/ensemble`, () =>
        HttpResponse.json(
          {
            detail: [
              {
                loc: ['body'],
                msg: 'Value error, runs x max_time_s / dt_s must be at most 4,000,000 steps',
                type: 'value_error',
              },
            ],
          },
          { status: 422 },
        ),
      ),
    );
    const { user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'Run ensemble' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ensemble failed');
    expect(screen.getByText(/must be at most 4,000,000 steps/)).toBeInTheDocument();
  });

  it('asks for the scenario to be fixed first', async () => {
    useSimStore.setState({
      draft: { ...defaultDraft(), values: { ...defaultDraft().values, 'launch.lat_deg': 'x' } },
    });
    const { user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'Run ensemble' }));
    expect(screen.getByText('Fix the highlighted scenario fields first.')).toBeInTheDocument();
    expect(sim().fieldErrors['launch.lat_deg']).toBe('Must be a number');
  });

  it('can be cancelled while running', async () => {
    simServer.use(
      http.post(`${SIM_URL}/ensemble`, async () => {
        await delay('infinite');
        return HttpResponse.json(recorded.ensemble);
      }),
    );
    const { user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'Run ensemble' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Flying 30 runs…');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sim().ensemble.status).toBe('idle');
  });
});
