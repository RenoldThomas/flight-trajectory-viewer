import { act, render } from '@testing-library/react';
import { BoundingSphere, Cartesian3, JulianDate, Matrix4, type HeadingPitchRange } from 'cesium';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TrajectoryHeader } from '../simulation/api.ts';
import { initialSimState, useSimStore, type LiveState } from '../simulation/store.ts';
import { makeFakeViewer } from '../test/fakeViewer.ts';
import { MIN_FRAME_RADIUS_M } from './liveEntities.ts';
import { LiveScene } from './LiveScene.tsx';
import { ViewerContext } from './ViewerContext.ts';

const header: TrajectoryHeader = {
  format: 'flight-trajectory/v1',
  name: 'Live',
  vehicle: 'sounding-rocket',
  epoch: '2026-06-01T15:00:00Z',
  height_reference: 'WGS84_ELLIPSOID',
  columns: ['t_s', 'lat_deg', 'lon_deg', 'alt_m'],
};

const live = (patch: Partial<LiveState> = {}): LiveState => ({
  id: 1,
  status: 'streaming',
  retry: 0,
  maxRetries: 5,
  retryInMs: null,
  header,
  rows: [],
  events: [],
  summary: null,
  error: null,
  azimuthDeg: 90,
  ...patch,
});

function setup() {
  const { fake, viewer } = makeFakeViewer();
  const utils = render(
    <ViewerContext value={viewer}>
      <LiveScene />
    </ViewerContext>,
  );
  return { fake, ...utils };
}

const now = JulianDate.now();

describe('LiveScene', () => {
  beforeEach(() => {
    useSimStore.setState({ ...initialSimState, live: live() });
  });

  it('adds the live entities', () => {
    const { fake } = setup();
    expect(fake.entities.values.map((e) => e.id)).toEqual([
      'live-1-path',
      'live-1-drop-line',
      'live-1-vehicle',
    ]);
  });

  it('extends the path and moves the vehicle as rows arrive', () => {
    const { fake } = setup();
    act(() => {
      useSimStore.setState({
        live: live({
          rows: [
            [0, 37.84, -75.48, 0],
            [1, 37.84, -75.47, 5_000],
          ],
        }),
      });
    });
    const path = fake.entities
      .getById('live-1-path')
      ?.polyline?.positions?.getValue(now) as Cartesian3[];
    expect(path).toHaveLength(2);
    const vehicle = fake.entities.getById('live-1-vehicle')?.position?.getValue(now);
    expect(vehicle).toEqual(Cartesian3.fromDegrees(-75.47, 37.84, 5_000));

    act(() => {
      useSimStore.setState({
        live: live({
          rows: [
            [0, 37.84, -75.48, 0],
            [1, 37.84, -75.47, 5_000],
            [2, 37.84, -75.46, 9_000],
          ],
        }),
      });
    });
    expect(fake.entities.getById('live-1-path')?.polyline?.positions?.getValue(now)).toHaveLength(
      3,
    );
  });

  it('keeps the whole path in view from the side of the flight', () => {
    const { fake } = setup();
    act(() => {
      useSimStore.setState({
        live: live({
          rows: [
            [0, 37.84, -75.48, 0],
            [1, 37.84, -75.4799, 10],
          ],
        }),
      });
    });
    const [sphere, offset] = fake.camera.viewBoundingSphere.mock.lastCall as [
      BoundingSphere,
      HeadingPitchRange,
    ];
    expect(sphere.radius).toBe(MIN_FRAME_RADIUS_M); // tiny path, minimum frame
    expect(offset.heading).toBeCloseTo(0, 9); // flying east (azimuth 90°): look from the south, facing north
  });

  it('removes its entities and releases the camera when the live run ends', () => {
    const { fake } = setup();
    act(() => {
      useSimStore.setState({ live: null });
    });
    expect(fake.entities.values).toHaveLength(0);
    expect(fake.camera.lookAtTransform).toHaveBeenLastCalledWith(Matrix4.IDENTITY);
  });

  it('builds fresh entities for the next live run', () => {
    const { fake } = setup();
    act(() => {
      useSimStore.setState({ live: live({ id: 2 }) });
    });
    expect(fake.entities.values.map((e) => e.id)).toEqual([
      'live-2-path',
      'live-2-drop-line',
      'live-2-vehicle',
    ]);
  });
});
