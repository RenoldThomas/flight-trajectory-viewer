import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { makeFakeViewer } from '../test/fakeViewer.ts';
import { TrajectoryScene } from './TrajectoryScene.tsx';
import { ViewerContext } from './ViewerContext.ts';

function setup() {
  const { fake, viewer } = makeFakeViewer();
  const utils = render(
    <ViewerContext value={viewer}>
      <TrajectoryScene />
    </ViewerContext>,
  );
  return { fake, ...utils };
}

const ids = (fake: ReturnType<typeof makeFakeViewer>['fake']) =>
  fake.entities.values.map((e) => e.id);

describe('TrajectoryScene', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('adds nothing until a trajectory is loaded', () => {
    const { fake } = setup();
    expect(fake.entities.values).toHaveLength(0);
  });

  it('adds the trajectory entities and frames the path', () => {
    const { fake } = setup();
    act(() => {
      useAppStore.getState().loadTrajectory(makeTrajectory(), 'fixture.csv');
    });
    expect(ids(fake)).toEqual([
      'trajectory-1-path',
      'trajectory-1-ground-track',
      'trajectory-1-drop-line',
      'trajectory-1-vehicle',
    ]);
    expect(fake.zoomTo).toHaveBeenCalledWith(
      fake.entities.getById('trajectory-1-path'),
      expect.objectContaining({ range: 0 }),
    );
  });

  it('replaces the entities when another trajectory loads', () => {
    const { fake } = setup();
    act(() => {
      useAppStore.getState().loadTrajectory(makeTrajectory(), 'a.csv');
    });
    act(() => {
      useAppStore.getState().loadTrajectory(makeTrajectory({ name: 'Second' }), 'b.csv');
    });
    expect(fake.entities.values).toHaveLength(4);
    expect(fake.entities.getById('trajectory-2-vehicle')?.name).toBe('Second');
  });

  it('removes its entities on unmount', () => {
    const { fake, unmount } = setup();
    act(() => {
      useAppStore.getState().loadTrajectory(makeTrajectory(), 'a.csv');
    });
    unmount();
    expect(fake.entities.values).toHaveLength(0);
  });
});
