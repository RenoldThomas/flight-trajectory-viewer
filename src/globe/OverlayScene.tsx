import { useLayoutEffect, useMemo } from 'react';
import { useCompareStore } from '../compare/store.ts';
import { buildOverlayEntities } from './overlayEntities.ts';
import { useViewer } from './ViewerContext.ts';

/** Draws comparison trajectories next to the loaded trajectory. */
export function OverlayScene() {
  const viewer = useViewer();
  const overlays = useCompareStore((s) => s.overlays);

  // Rebuilt whenever the list changes; cheap, as there are at most three overlays.
  const overlayEntities = useMemo(
    () => overlays.map((overlay) => buildOverlayEntities(overlay)),
    [overlays],
  );
  useLayoutEffect(() => {
    const all = overlayEntities.flat();
    for (const entity of all) viewer.entities.add(entity);
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      for (const entity of all) viewer.entities.remove(entity);
      viewer.scene.requestRender();
    };
  }, [viewer, overlayEntities]);

  return null;
}
