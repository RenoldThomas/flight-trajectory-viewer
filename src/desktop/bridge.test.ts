import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAppState, useAppStore } from '../playback/store.ts';
import { desktopBridge, openWithDesktopDialog, type DesktopBridge } from './bridge.ts';

const csv = `# name: Desktop file
# epoch: 2026-06-01T15:00:00Z
# height_reference: WGS84_ELLIPSOID
t_s,lat_deg,lon_deg,alt_m
0,40,-80,0
1,40,-80,10
`;

function fakeBridge(
  result: Awaited<ReturnType<DesktopBridge['openTrajectoryFile']>>,
): DesktopBridge {
  return {
    platform: 'darwin',
    openTrajectoryFile: vi.fn(() => Promise.resolve(result)),
    onOpenTrajectoryRequest: () => () => undefined,
  };
}

beforeEach(() => {
  useAppStore.setState(initialAppState);
});

afterEach(() => {
  delete window.desktop;
});

describe('desktop bridge', () => {
  it('is absent in the browser', () => {
    expect(desktopBridge()).toBeUndefined();
  });

  it('loads a file picked in the native dialog', async () => {
    const data = new TextEncoder().encode(csv);
    await openWithDesktopDialog(fakeBridge({ ok: true, name: 'desktop.csv', data }));
    expect(useAppStore.getState().loaded?.trajectory.name).toBe('Desktop file');
    expect(useAppStore.getState().loaded?.sourceName).toBe('desktop.csv');
  });

  it('reports a file the main process refused', async () => {
    await openWithDesktopDialog(fakeBridge({ ok: false, name: 'huge.csv', error: 'Too big' }));
    expect(useAppStore.getState().loadFailure).toEqual({
      fileName: 'huge.csv',
      errors: ['Too big'],
    });
  });

  it('does nothing when the dialog is cancelled', async () => {
    await openWithDesktopDialog(fakeBridge(null));
    expect(useAppStore.getState().loaded).toBeNull();
    expect(useAppStore.getState().loadFailure).toBeNull();
  });
});
