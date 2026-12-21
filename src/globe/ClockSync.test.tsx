import { act, render } from '@testing-library/react';
import { ClockRange, JulianDate } from 'cesium';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { makeFakeViewer } from '../test/fakeViewer.ts';
import { ClockSync } from './ClockSync.tsx';
import { ViewerContext } from './ViewerContext.ts';

const epoch = JulianDate.fromIso8601('2026-06-01T15:00:00Z');
const at = (s: number) => JulianDate.addSeconds(epoch, s, new JulianDate());
const store = () => useAppStore.getState();

function setup() {
  const { fake, viewer } = makeFakeViewer();
  store().loadTrajectory(makeTrajectory(), 'fixture.csv');
  const utils = render(
    <ViewerContext value={viewer}>
      <ClockSync epoch={epoch} start={at(0)} stop={at(10)} />
    </ViewerContext>,
  );
  const tickAt = (seconds: number) => {
    act(() => {
      fake.clock.currentTime = at(seconds);
      fake.clock.onTick.raiseEvent(fake.clock);
    });
  };
  return { fake, tickAt, ...utils };
}

describe('ClockSync', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('bounds the Cesium clock to the trajectory and starts paused at the beginning', () => {
    const { fake } = setup();
    expect(JulianDate.equals(fake.clock.startTime, at(0))).toBe(true);
    expect(JulianDate.equals(fake.clock.stopTime, at(10))).toBe(true);
    expect(JulianDate.equals(fake.clock.currentTime, at(0))).toBe(true);
    expect(fake.clock.clockRange).toBe(ClockRange.CLAMPED);
    expect(fake.clock.shouldAnimate).toBe(false);
  });

  it('pushes play, speed, and seeks from the store to the clock', () => {
    const { fake } = setup();
    act(() => {
      store().setSpeed(25);
      store().play();
    });
    expect(fake.clock.shouldAnimate).toBe(true);
    expect(fake.clock.multiplier).toBe(25);

    act(() => {
      store().seek(7.5);
    });
    expect(JulianDate.secondsDifference(fake.clock.currentTime, epoch)).toBeCloseTo(7.5, 9);
  });

  it('mirrors clock ticks into the store and requests frames while playing', () => {
    const { fake, tickAt } = setup();
    act(() => {
      store().play();
    });
    fake.scene.requestRender.mockClear();

    tickAt(3.25);
    expect(store().currentTime).toBeCloseTo(3.25, 9);
    expect(fake.scene.requestRender).toHaveBeenCalled();
  });

  it('pauses the store when the clock reaches the end', () => {
    const { tickAt } = setup();
    act(() => {
      store().play();
    });
    tickAt(10);
    expect(store()).toMatchObject({ isPlaying: false, currentTime: 10 });
  });

  it('stops listening and animating on unmount', () => {
    const { fake, unmount } = setup();
    act(() => {
      store().play();
    });
    unmount();
    expect(fake.clock.shouldAnimate).toBe(false);

    act(() => {
      store().setSpeed(50);
    });
    expect(fake.clock.multiplier).not.toBe(50);
  });
});
