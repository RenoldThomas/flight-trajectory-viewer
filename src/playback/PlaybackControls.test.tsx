import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import { PlaybackControls } from './PlaybackControls.tsx';
import { initialAppState, useAppStore } from './store.ts';

const store = () => useAppStore.getState();

function setup() {
  store().loadTrajectory(makeTrajectory(), 'fixture.csv');
  return { user: userEvent.setup(), ...render(<PlaybackControls />) };
}

describe('PlaybackControls', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('renders nothing without a trajectory', () => {
    const { container } = render(<PlaybackControls />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the trajectory, mission time, and UTC time', () => {
    setup();
    expect(screen.getByText('Fixture flight')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Mission time' })).toHaveTextContent(
      'T+0:00.0 / 0:10.0',
    );
    expect(screen.getByText(/UTC 15:00:00\.0Z/)).toBeInTheDocument();
  });

  it('toggles play and pause', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(store().isPlaying).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(store().isPlaying).toBe(false);
  });

  it('seeks with the scrubber and shows the new time', () => {
    setup();
    const scrubber = screen.getByRole('slider', { name: 'Playback position' });
    fireEvent.change(scrubber, { target: { value: '7.5' } });
    expect(store().seekRequest?.time).toBe(7.5);
    expect(scrubber).toHaveAttribute('aria-valuetext', 'T+0:07.5');
  });

  it('follows clock-driven time updates', () => {
    setup();
    act(() => {
      store().syncTimeFromClock(4);
    });
    expect(screen.getByRole('status', { name: 'Mission time' })).toHaveTextContent('T+0:04.0');
  });

  it('restarts from the beginning', async () => {
    const { user } = setup();
    act(() => {
      store().seek(9);
    });
    await user.click(screen.getByRole('button', { name: 'Restart' }));
    expect(store().currentTime).toBe(0);
  });

  it('changes speed and camera mode', async () => {
    const { user } = setup();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Speed' }), '50');
    expect(store().speed).toBe(50);

    await user.click(screen.getByRole('radio', { name: 'Chase' }));
    expect(store().cameraMode).toBe('chase');
    expect(screen.getByRole('radio', { name: 'Chase' })).toBeChecked();
  });
});
