import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { initialCompareState, useCompareStore } from './compare/store.ts';
import { initialDashboardState, useDashboardStore } from './dashboard/store.ts';
import { initialAppState, useAppStore } from './playback/store.ts';
import { initialSimState, useSimStore } from './simulation/store.ts';
import { installSimServer } from './test/simServer.ts';

installSimServer();

// The globe has its own tests; here it is a stub so App tests do not need Cesium or WebGL.
const globe = vi.hoisted(() => ({ failWith: null as Error | null }));
vi.mock('./globe/GlobeViewer.tsx', () => ({
  GlobeViewer: () => {
    if (globe.failWith) throw globe.failWith;
    return <div role="region" aria-label="3D globe" />;
  },
}));

describe('App', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
    useSimStore.setState(initialSimState);
    useDashboardStore.setState(initialDashboardState);
    useCompareStore.setState(initialCompareState);
    globe.failWith = null;
  });

  it('keeps playback and the dashboard when the globe cannot start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    globe.failWith = new Error('WebGL is not supported');
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The 3D globe stopped working. WebGL is not supported',
    );
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: /^Telemetry/ })).toBeInTheDocument();
    vi.mocked(console.error).mockRestore();
  });

  it('opens and closes the simulation panel', async () => {
    const user = userEvent.setup();
    render(<App />);
    const toggle = screen.getByRole('button', { name: 'Simulate…' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('complementary', { name: 'Simulate a flight' })).toBeInTheDocument();
    expect(await screen.findByText(/Online/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close simulation panel' }));
    expect(
      screen.queryByRole('complementary', { name: 'Simulate a flight' }),
    ).not.toBeInTheDocument();
  });

  it('shows one side panel at a time: comparison or simulation', async () => {
    const user = userEvent.setup();
    render(<App />);
    const compare = screen.getByRole('button', { name: 'Compare' });
    const simulate = screen.getByRole('button', { name: 'Simulate…' });
    await user.click(compare);
    expect(compare).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('complementary', { name: 'Compare trajectories' })).toBeVisible();
    await user.click(simulate);
    expect(compare).toHaveAttribute('aria-expanded', 'false');
    expect(simulate).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('complementary', { name: 'Compare trajectories' })).toBeNull();
    await user.click(compare);
    expect(simulate).toHaveAttribute('aria-expanded', 'false');
    await user.click(compare);
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('shows the dashboard for the loaded sample and can hide it', async () => {
    const user = userEvent.setup();
    render(<App />);
    const toggle = screen.getByRole('button', { name: 'Dashboard' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Flight dashboard' })).toBeInTheDocument();
    expect(await screen.findAllByRole('img', { name: /^Altitude/ })).toHaveLength(1);
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Flight dashboard' })).not.toBeInTheDocument();
  });

  it('renders the app title as the main heading', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Flight Trajectory Viewer' }),
    ).toBeInTheDocument();
  });

  it('renders the globe', () => {
    render(<App />);
    expect(screen.getByRole('region', { name: '3D globe' })).toBeInTheDocument();
  });

  it('starts with the sounding rocket sample loaded and paused', () => {
    render(<App />);
    expect(screen.getByText('Sounding rocket (synthetic)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sample' })).toHaveValue('sounding-rocket');
  });

  it('shows the position relative to the launch site', () => {
    render(<App />);
    expect(
      screen.getByRole('region', { name: 'Position relative to launch site' }),
    ).toHaveTextContent('37.84020° N, 75.47880° W');
  });
});
