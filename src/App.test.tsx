import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { initialAppState, useAppStore } from './playback/store.ts';
import { initialSimState, useSimStore } from './simulation/store.ts';
import { installSimServer } from './test/simServer.ts';

installSimServer();

// The globe has its own tests; here it is a stub so App tests do not need Cesium or WebGL.
vi.mock('./globe/GlobeViewer.tsx', () => ({
  GlobeViewer: () => <div role="region" aria-label="3D globe" />,
}));

describe('App', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
    useSimStore.setState(initialSimState);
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
