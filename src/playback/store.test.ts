import { beforeEach, describe, expect, it } from 'vitest';
import { makeTrajectory } from '../test/fixtures.ts';
import { initialAppState, useAppStore } from './store.ts';

const store = () => useAppStore.getState();

describe('playback store', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('ignores playback actions until a trajectory is loaded', () => {
    store().play();
    store().seek(5);
    expect(store().isPlaying).toBe(false);
    expect(store().seekRequest).toBeNull();
  });

  it('loads a trajectory paused at its first sample and clears a previous failure', () => {
    store().failLoad('bad.csv', ['nope']);
    store().loadTrajectory(makeTrajectory(), 'fixture.csv', ['a warning']);

    const { loaded, loadFailure, isPlaying, currentTime, seekRequest } = store();
    expect(loaded).toMatchObject({
      id: 1,
      sourceName: 'fixture.csv',
      warnings: ['a warning'],
      start: 0,
      end: 10,
    });
    expect(loadFailure).toBeNull();
    expect(isPlaying).toBe(false);
    expect(currentTime).toBe(0);
    expect(seekRequest).toEqual({ id: 1, time: 0 });
  });

  it('gives every load a new id', () => {
    store().loadTrajectory(makeTrajectory(), 'a.csv');
    store().loadTrajectory(makeTrajectory(), 'a.csv');
    expect(store().loaded?.id).toBe(2);
  });

  it('keeps the current trajectory when a later load fails', () => {
    store().loadTrajectory(makeTrajectory(), 'good.csv');
    store().failLoad('bad.csv', ['line 2: broken']);
    expect(store().loaded?.sourceName).toBe('good.csv');
    expect(store().loadFailure).toEqual({ fileName: 'bad.csv', errors: ['line 2: broken'] });
    store().dismissLoadFailure();
    expect(store().loadFailure).toBeNull();
  });

  it('clamps seeks to the trajectory and issues a new seek request each time', () => {
    store().loadTrajectory(makeTrajectory(), 'f.csv');
    store().seek(42);
    expect(store().currentTime).toBe(10);
    expect(store().seekRequest).toEqual({ id: 2, time: 10 });
    store().seek(-3);
    expect(store().seekRequest).toEqual({ id: 3, time: 0 });
  });

  it('updates time from the clock without issuing a seek request', () => {
    store().loadTrajectory(makeTrajectory(), 'f.csv');
    store().syncTimeFromClock(4.2);
    expect(store().currentTime).toBe(4.2);
    expect(store().seekRequest?.id).toBe(1);
  });

  it('toggles play and pause', () => {
    store().loadTrajectory(makeTrajectory(), 'f.csv');
    store().togglePlay();
    expect(store().isPlaying).toBe(true);
    store().togglePlay();
    expect(store().isPlaying).toBe(false);
  });

  it('stops at the end, and playing again restarts from the beginning', () => {
    store().loadTrajectory(makeTrajectory(), 'f.csv');
    store().play();
    store().reachedEnd();
    expect(store()).toMatchObject({ isPlaying: false, currentTime: 10 });

    store().play();
    expect(store()).toMatchObject({ isPlaying: true, currentTime: 0 });
    expect(store().seekRequest?.time).toBe(0);
  });

  it('accepts only positive finite speeds', () => {
    store().setSpeed(25);
    store().setSpeed(0);
    store().setSpeed(-1);
    store().setSpeed(Number.NaN);
    expect(store().speed).toBe(25);
  });

  it('switches camera mode', () => {
    store().setCameraMode('chase');
    expect(store().cameraMode).toBe('chase');
  });
});

describe('loading state', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('tracks a pending file until it loads or fails', () => {
    store().beginLoad('big.csv');
    expect(store().pendingLoad).toBe('big.csv');
    store().loadTrajectory(makeTrajectory(), 'big.csv');
    expect(store().pendingLoad).toBeNull();

    store().beginLoad('bad.csv');
    store().failLoad('bad.csv', ['nope']);
    expect(store().pendingLoad).toBeNull();
  });

  it('unloads the trajectory and stops playback', () => {
    store().loadTrajectory(makeTrajectory(), 'a.csv');
    store().play();
    store().unloadTrajectory();
    expect(store()).toMatchObject({ loaded: null, isPlaying: false, seekRequest: null });
    store().play();
    expect(store().isPlaying).toBe(false);
  });
});
