import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { simulationEvents } from '../flight/events.ts';
import { useAppStore, initialAppState } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { Dashboard } from './Dashboard.tsx';
import { downloadText } from './download.ts';
import { initialDashboardState, useDashboardStore } from './store.ts';
import { labelRow, toPlotValues } from './uplotChart.ts';

vi.mock('./download.ts', () => ({ downloadText: vi.fn() }));

/** Up 1 km/s for 10 s then down: apogee at t = 10 s, from (40 N, 80 W). */
const arc = makeTrajectory({
  name: 'Test arc',
  samples: Array.from({ length: 21 }, (_, t) => ({
    t,
    lat: 40,
    lon: -80 + t * 1e-3,
    alt: 1000 + 1000 * t - 50 * t * t,
    velEnu: { e: 85, n: 0, u: 1000 - 100 * t },
  })),
});

/** Renders the dashboard and waits for the deferred flight data. */
async function renderReady() {
  const view = render(<Dashboard />);
  await screen.findByRole('region', { name: /telemetry/i });
  // The data arrives from a timer outside act(); let React run the effects that subscribe
  // the readout to the playback store before a test changes it.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return view;
}

const readout = () => within(screen.getByRole('region', { name: /telemetry/i }));
const value = (term: string) => readout().getByText(term).nextElementSibling?.textContent;

beforeEach(() => {
  useAppStore.setState(initialAppState);
  useDashboardStore.setState(initialDashboardState);
  vi.mocked(downloadText).mockClear();
});

describe('Dashboard', () => {
  it('shows progress while the flight data is computed', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    render(<Dashboard />);
    expect(screen.getByRole('status')).toHaveTextContent('Computing flight data…');
    expect(await screen.findAllByRole('img')).toHaveLength(7);
  });

  it('asks for a trajectory when none is loaded', () => {
    render(<Dashboard />);
    expect(screen.getByText(/charts appear when a trajectory is loaded/i)).toBeInTheDocument();
  });

  it('draws the seven charts with text alternatives', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    await renderReady();
    const charts = screen.getAllByRole('img');
    expect(charts).toHaveLength(7);
    expect(
      screen.getByRole('img', { name: /^altitude \(hae\): from 1\.000 km to 6\.000 km$/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Flight-path angle (°)')).toBeInTheDocument();
  });

  it('reads out values at the playback cursor and follows seeks', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    await renderReady();
    expect(value('Altitude')).toBe('1.000 km');
    act(() => {
      useAppStore.getState().seek(10);
    });
    expect(value('Altitude')).toBe('6.000 km');
    expect(value('Flight-path angle')).toBe('0.00°');
    expect(readout().getByText('T+0:10.0')).toBeInTheDocument();
  });

  it('switches the readout to imperial units', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    await renderReady();
    await userEvent.click(screen.getByRole('radio', { name: 'Imperial' }));
    expect(value('Altitude')).toBe('3,281 ft');
    expect(screen.getByText('Speed (ft/s)')).toBeInTheDocument();
  });

  it('exports the data as CSV in the chosen units', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    await renderReady();
    await userEvent.click(screen.getByRole('radio', { name: 'Imperial' }));
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    const [fileName, text, type] = vi.mocked(downloadText).mock.calls[0] ?? [];
    expect(fileName).toBe('test-arc.csv');
    expect(type).toBe('text/csv');
    expect(text).toContain('t_s,lat_deg,lon_deg,alt_ft,');
    expect(text).toContain('# Exported by Flight Trajectory Viewer from: arc.json');
  });

  it('says where the event markers come from', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    const { unmount } = await renderReady();
    expect(screen.getByText(/events are read off the data/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apogee' })).toBeInTheDocument();
    unmount();
    useAppStore
      .getState()
      .loadTrajectory(arc, 'Simulation: arc', [], simulationEvents([{ name: 'burnout', t_s: 4 }]));
    await renderReady();
    expect(screen.getByText(/events are the simulator’s/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Burnout' }));
    expect(useAppStore.getState().currentTime).toBe(4);
  });

  it('seeks when a chart is clicked and moves the cursor line', async () => {
    useAppStore.getState().loadTrajectory(arc, 'arc.json');
    const { container } = await renderReady();
    await act(async () => {
      await Promise.resolve(); // uPlot applies data in a microtask
    });
    act(() => {
      useAppStore.getState().seek(15);
    });
    const cursor = container.querySelector<HTMLElement>('.chart-cursor');
    expect(cursor?.style.display).toBe('block');
    const before = cursor?.style.left;
    const over = container.querySelector('.u-over');
    if (!over) throw new Error('no chart overlay');
    fireEvent.click(over); // offsetX 0 in jsdom: the left edge, mission time 0
    expect(useAppStore.getState().currentTime).toBe(0);
    expect(cursor?.style.left).not.toBe(before);
  });
});

describe('labelRow', () => {
  it('stacks overlapping labels and drops one when three rows are taken', () => {
    const rows: number[] = [];
    expect(labelRow(rows, 0, 50)).toBe(0);
    expect(labelRow(rows, 10, 50)).toBe(1);
    expect(labelRow(rows, 20, 50)).toBe(2);
    expect(labelRow(rows, 30, 50)).toBeNull();
    expect(labelRow(rows, 200, 50)).toBe(0);
  });
});

describe('toPlotValues', () => {
  it('turns undefined values into gaps', () => {
    expect(toPlotValues(new Float64Array([1, NaN, Infinity, 2]))).toEqual([1, null, null, 2]);
  });
});
