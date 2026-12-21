import { Clock, EntityCollection, type Viewer } from 'cesium';
import { vi } from 'vitest';

/**
 * A stand-in for Cesium's Viewer with the parts the scene components use. The clock and
 * entity collection are real Cesium objects (no WebGL needed); camera and rendering are spies.
 */
export function makeFakeViewer() {
  const fake = {
    clock: new Clock(),
    entities: new EntityCollection(),
    trackedEntity: undefined as unknown,
    camera: { lookAt: vi.fn(), lookAtTransform: vi.fn(), viewBoundingSphere: vi.fn() },
    scene: { requestRender: vi.fn() },
    zoomTo: vi.fn(() => Promise.resolve(true)),
    isDestroyed: () => false,
  };
  return { fake, viewer: fake as unknown as Viewer };
}
