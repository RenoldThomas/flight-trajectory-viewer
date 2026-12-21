import { act, render } from '@testing-library/react';
import { HeadingPitchRange, Matrix4 } from 'cesium';
import { beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { makeTrajectory } from '../test/fixtures.ts';
import { makeFakeViewer } from '../test/fakeViewer.ts';
import { CameraController } from './CameraController.tsx';
import { ViewerContext } from './ViewerContext.ts';
import { buildTrajectoryEntities } from './trajectoryEntities.ts';

function setup() {
  const { fake, viewer } = makeFakeViewer();
  const built = buildTrajectoryEntities(makeTrajectory(), 'test');
  fake.clock.currentTime = built.start.clone();
  render(
    <ViewerContext value={viewer}>
      <CameraController vehicle={built.vehicle} chaseRange={250} />
    </ViewerContext>,
  );
  return { fake, built };
}

describe('CameraController', () => {
  beforeEach(() => {
    useAppStore.setState(initialAppState);
  });

  it('leaves the camera alone in free mode', () => {
    const { fake } = setup();
    expect(fake.trackedEntity).toBeUndefined();
    expect(fake.camera.lookAt).not.toHaveBeenCalled();
  });

  it('tracks the vehicle in follow mode and releases it when leaving', () => {
    const { fake, built } = setup();
    act(() => {
      useAppStore.getState().setCameraMode('follow');
    });
    expect(fake.trackedEntity).toBe(built.vehicle);

    act(() => {
      useAppStore.getState().setCameraMode('free');
    });
    expect(fake.trackedEntity).toBeUndefined();
  });

  it('chases the vehicle every tick and restores normal controls afterwards', () => {
    const { fake } = setup();
    act(() => {
      useAppStore.getState().setCameraMode('chase');
    });
    expect(fake.camera.lookAt).toHaveBeenCalledTimes(1);

    fake.clock.onTick.raiseEvent(fake.clock);
    expect(fake.camera.lookAt).toHaveBeenCalledTimes(2);
    const offset = fake.camera.lookAt.mock.calls[1]?.[1] as HeadingPitchRange;
    // The fixture flies north-east, so the camera should look along heading ~45°.
    expect(offset.heading).toBeCloseTo(Math.PI / 4, 1);
    expect(offset.pitch).toBeLessThan(0);
    expect(offset.range).toBe(250);

    act(() => {
      useAppStore.getState().setCameraMode('free');
    });
    expect(fake.camera.lookAtTransform).toHaveBeenCalledWith(Matrix4.IDENTITY);
    fake.clock.onTick.raiseEvent(fake.clock);
    expect(fake.camera.lookAt).toHaveBeenCalledTimes(2);
  });
});
