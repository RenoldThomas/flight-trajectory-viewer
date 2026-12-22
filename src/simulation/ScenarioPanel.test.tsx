import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import {
  SIM_URL,
  recorded,
  replay,
  simServer,
  installSimServer,
  streamLink,
} from '../test/simServer.ts';
import { cancelRun, configureController, stopLive } from './controller.ts';
import { ScenarioPanel } from './ScenarioPanel.tsx';
import { initialSimState, useSimStore } from './store.ts';

installSimServer();

const app = () => useAppStore.getState();
const sim = () => useSimStore.getState();

function renderPanel() {
  return { user: userEvent.setup(), ...render(<ScenarioPanel />) };
}

describe('ScenarioPanel', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
    useSimStore.setState({ ...initialSimState, panelOpen: true });
    configureController({ backoff: { baseMs: 1, maxMs: 2, maxRetries: 2 } });
  });
  afterEach(() => {
    stopLive();
    cancelRun();
  });

  it('checks the service when it opens', async () => {
    renderPanel();
    expect(await screen.findByText(/Online \(v0\.3\.0\)/)).toBeInTheDocument();
  });

  it('explains how to start the service when it is not running', async () => {
    simServer.use(http.get(`${SIM_URL}/health`, () => HttpResponse.error()));
    simServer.use(http.post(`${SIM_URL}/simulate`, () => HttpResponse.error()));
    const { user } = renderPanel();
    expect(await screen.findByText(/Not reachable/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Simulation failed');
    expect(alert).toHaveTextContent('cd sim && .venv/bin/uvicorn flightsim.api:app --port 8000');
  });

  it('shows units and the allowed range with each field', () => {
    renderPanel();
    const latitude = screen.getByLabelText('Latitude');
    expect(latitude).toHaveValue('37.8402');
    expect(latitude).toHaveAccessibleDescription('North positive; between -90 and 90°');
    expect(screen.getByLabelText('Dry mass').parentElement).toHaveTextContent('kg');
  });

  it('validates before sending anything', async () => {
    let requests = 0;
    simServer.use(
      http.post(`${SIM_URL}/simulate`, () => {
        requests++;
        return HttpResponse.json(recorded.simulate);
      }),
    );
    const { user } = renderPanel();
    const thrust = screen.getByLabelText('Thrust');
    await user.clear(thrust);
    await user.type(thrust, '-5');
    await user.click(screen.getByRole('button', { name: 'Run' }));

    expect(thrust).toHaveAttribute('aria-invalid', 'true');
    expect(thrust).toHaveAccessibleDescription(/Must be greater than 0 and at most 500,000 N$/);
    expect(requests).toBe(0);

    // Editing the field clears its error.
    await user.type(thrust, '0');
    expect(thrust).toHaveAttribute('aria-invalid', 'false');
  });

  it('runs the scenario and loads the result on the globe', async () => {
    const { user } = renderPanel();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    const result = await screen.findByRole('region', { name: 'Simulation result' });
    const apogeeKm = recorded.simulate.summary.apogee_m / 1000;
    expect(within(result).getByText('Apogee').nextSibling).toHaveTextContent(
      `${apogeeKm.toFixed(2)} km`,
    );
    expect(app().loaded?.sourceName).toBe('Simulation: Sounding rocket (simulated)');
    expect(app().loaded?.trajectory.samples).toHaveLength(recorded.simulate.trajectory.rows.length);
    expect(app().loaded?.events?.map((e) => e.name)).toEqual([
      'rail_exit',
      'max_q',
      'burnout',
      'apogee',
      'impact',
    ]);
  });

  it('puts server-side validation errors on the matching field', async () => {
    simServer.use(
      http.post(`${SIM_URL}/simulate`, () => HttpResponse.json(recorded.field422, { status: 422 })),
    );
    const { user } = renderPanel();
    await user.click(screen.getByRole('button', { name: 'Run' }));
    const elevation = screen.getByLabelText('Rail elevation');
    await waitFor(() => {
      expect(elevation).toHaveAccessibleDescription(/Input should be less than or equal to 90$/);
    });
  });

  it('switches units, converting what was typed', async () => {
    const { user } = renderPanel();
    await user.click(screen.getByRole('radio', { name: 'Imperial' }));
    expect(screen.getByLabelText('Dry mass')).toHaveValue('44.0925');
    expect(screen.getByLabelText('Dry mass').parentElement).toHaveTextContent('lb');
    expect(screen.getByLabelText('Thrust').parentElement).toHaveTextContent('lbf');
    await user.click(screen.getByRole('radio', { name: 'SI' }));
    expect(screen.getByLabelText('Dry mass')).toHaveValue('20');
  });

  it('shows the drag coefficient only for constant drag', async () => {
    const { user } = renderPanel();
    expect(screen.queryByLabelText('Drag coefficient')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Drag model'), 'constant');
    expect(screen.getByLabelText('Drag coefficient')).toHaveValue('0.5');
  });

  it('streams a live run, then loads it for playback', async () => {
    app().loadTrajectory(makeTrajectory(), 'previous.csv');
    const { user } = renderPanel();
    await user.click(screen.getByRole('button', { name: 'Run live' }));
    expect(screen.getByRole('region', { name: 'Live simulation' })).toBeInTheDocument();
    expect(app().loaded).toBeNull(); // the live scene draws instead

    await screen.findByRole('region', { name: 'Simulation result' });
    expect(sim().live).toBeNull();
    expect(app().loaded?.sourceName).toBe('Simulation: Sounding rocket (simulated)');
    expect(app().loaded?.trajectory.samples).toHaveLength(recorded.simulate.trajectory.rows.length);
    expect(sim().run).toMatchObject({ status: 'succeeded' });
    // The stream reports max q only in its summary; it still becomes a marker.
    expect(app().loaded?.events?.map((e) => e.name)).toEqual([
      'rail_exit',
      'max_q',
      'burnout',
      'apogee',
      'impact',
    ]);
  });

  it('shows reconnect attempts and the final error when the connection keeps dropping', async () => {
    simServer.use(
      streamLink.addEventListener('connection', ({ client }) => {
        client.addEventListener('message', (event) => {
          event.stopImmediatePropagation();
          replay(client, recorded.stream.slice(0, 2), 1011);
        });
      }),
    );
    const { user } = renderPanel();
    await user.click(screen.getByRole('button', { name: 'Run live' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Live run failed');
    expect(alert).toHaveTextContent('2 reconnects failed');
    expect(screen.getByText('Stopped by an error')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(sim().live).toBeNull();
  });

  it('can cancel a live run and keeps what it drew', async () => {
    simServer.use(
      streamLink.addEventListener('connection', ({ client }) => {
        client.addEventListener('message', (event) => {
          event.stopImmediatePropagation();
          client.send(JSON.stringify(recorded.stream[0])); // header, then nothing
        });
      }),
    );
    const { user } = renderPanel();
    await user.click(screen.getByRole('button', { name: 'Run live' }));
    expect(await screen.findByText('Receiving samples')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(sim().live?.header).not.toBeNull();
  });
});
