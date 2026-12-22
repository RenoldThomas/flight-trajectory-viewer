import { useLayoutEffect, useMemo } from 'react';
import { useCompareStore } from '../compare/store.ts';
import { useSimStore } from '../simulation/store.ts';
import { buildEnsembleEntities, buildOverlayEntities } from './overlayEntities.ts';
import { useViewer } from './ViewerContext.ts';

/** Draws comparison trajectories and the last ensemble next to the loaded trajectory. */
export function OverlayScene() {
  const viewer = useViewer();
  const overlays = useCompareStore((s) => s.overlays);
  const ensemble = useSimStore((s) => s.ensemble);
  const ensembleResult = ensemble.status === 'succeeded' ? ensemble : null;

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

  const ensembleEntities = useMemo(
    () =>
      ensembleResult
        ? buildEnsembleEntities(ensembleResult.result, `ensemble-${String(ensembleResult.id)}`)
        : [],
    [ensembleResult],
  );
  useLayoutEffect(() => {
    if (ensembleEntities.length === 0) return;
    for (const entity of ensembleEntities) viewer.entities.add(entity);
    // Frame the whole spread once, when a new result arrives.
    void viewer.zoomTo(ensembleEntities);
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      for (const entity of ensembleEntities) viewer.entities.remove(entity);
      viewer.scene.requestRender();
    };
  }, [viewer, ensembleEntities]);

  return null;
}
