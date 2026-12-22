import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialDashboardState, useDashboardStore } from '../dashboard/store.ts';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { ComparePanel } from './ComparePanel.tsx';
import { initialCompareState, useCompareStore } from './store.ts';

const loaded = makeTrajectory({ name: 'Loaded flight' });
const other = makeTrajectory({
  name: 'Higher flight',
  samples: loaded.samples.map((s) => ({ ...s, alt: s.alt + 500 })),
});

describe('ComparePanel', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
    useCompareStore.setState({ ...initialCompareState, open: true });
    useDashboardStore.setState(initialDashboardState);
  });

  it('asks for a trajectory when none is loaded', () => {
    render(<ComparePanel />);
    expect(screen.getByText('Load a trajectory to compare others with it.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep loaded trajectory' })).toBeDisabled();
  });

  it('lists the loaded trajectory and the differences of each overlay from it', async () => {
    const user = userEvent.setup();
    useAppStore.getState().loadTrajectory(loaded, 'loaded.csv');
    useCompareStore.getState().addOverlay(other, 'higher.csv');
    render(<ComparePanel />);
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Trajectory', 'Apogee (km)', 'Ground range (km)', 'Flight time (s)']);
    const row = within(table).getByRole('row', { name: /Higher flight/ });
    const [apogee, range, time] = within(row).getAllByRole('cell');
    expect(apogee).toHaveTextContent('1.550Δ +0.500');
    expect(range).toHaveTextContent('Δ 0.000');
    expect(time).toHaveTextContent('10.0Δ 0.0');

    await user.click(
      screen.getByRole('button', { name: 'Remove Higher flight from the comparison' }),
    );
    expect(within(table).queryByRole('row', { name: /Higher flight/ })).not.toBeInTheDocument();
  });

  it('follows the dashboard units', () => {
    useAppStore.getState().loadTrajectory(loaded, 'loaded.csv');
    useDashboardStore.setState({ unitSystem: 'imperial' });
    render(<ComparePanel />);
    expect(screen.getByRole('columnheader', { name: 'Apogee (ft)' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Ground range (nmi)' })).toBeInTheDocument();
  });

  it('keeps the loaded trajectory and explains a refusal', async () => {
    const user = userEvent.setup();
    useAppStore.getState().loadTrajectory(loaded, 'loaded.csv');
    render(<ComparePanel />);
    const keep = screen.getByRole('button', { name: 'Keep loaded trajectory' });
    await user.click(keep);
    expect(useCompareStore.getState().overlays).toHaveLength(1);
    await user.click(keep);
    expect(screen.getByRole('status')).toHaveTextContent('already in the comparison');
  });

  it('adds a file through the file input', async () => {
    const user = userEvent.setup();
    useAppStore.getState().loadTrajectory(loaded, 'loaded.csv');
    render(<ComparePanel />);
    const csv = [
      '# name: From a file',
      '# epoch: 2026-06-01T15:00:00Z',
      '# height_reference: WGS84_ELLIPSOID',
      't_s,lat_deg,lon_deg,alt_m',
      '0,40,-80,100',
      '10,40.01,-80,900',
    ].join('\n');
    await user.upload(screen.getByLabelText('Comparison file'), new File([csv], 'file.csv'));
    expect(await screen.findByRole('row', { name: /From a file/ })).toBeInTheDocument();
  });

  it('closes', async () => {
    const user = userEvent.setup();
    render(<ComparePanel />);
    await user.click(screen.getByRole('button', { name: 'Close comparison panel' }));
    expect(useCompareStore.getState().open).toBe(false);
  });
});
