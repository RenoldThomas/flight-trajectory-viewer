import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useSimStore } from '../simulation/store.ts';
import {
  createLiveEntities,
  livePositions,
  releaseLiveCamera,
  updateLiveEntities,
} from './liveEntities.ts';
import { useViewer } from './ViewerContext.ts';

/** Draws a live simulation as its rows arrive. TrajectoryScene takes over once it is done. */
export function LiveScene() {
  const viewer = useViewer();
  const id = useSimStore((s) => s.live?.id);
  const header = useSimStore((s) => s.live?.header);
  const rows = useSimStore((s) => s.live?.rows);
  const azimuthDeg = useSimStore((s) => s.live?.azimuthDeg ?? 0);

  const entities = useMemo(
    () => (id === undefined ? null : createLiveEntities(`live-${String(id)}`, header?.vehicle)),
    [id, header?.vehicle],
  );

  useLayoutEffect(() => {
    if (!entities) return;
    for (const entity of entities.all) viewer.entities.add(entity);
    return () => {
      if (viewer.isDestroyed()) return;
      for (const entity of entities.all) viewer.entities.remove(entity);
      releaseLiveCamera(viewer);
      viewer.scene.requestRender();
    };
  }, [viewer, entities]);

  useEffect(() => {
    if (!entities) return;
    const positions = header && rows ? livePositions(header.columns, rows) : [];
    updateLiveEntities(viewer, entities, positions, azimuthDeg);
  }, [viewer, entities, header, rows, azimuthDeg]);

  return null;
}
