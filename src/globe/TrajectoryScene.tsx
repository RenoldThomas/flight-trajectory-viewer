import { useLayoutEffect, useMemo } from 'react';
import { useAppStore } from '../playback/store.ts';
import { CameraController } from './CameraController.tsx';
import { ClockSync } from './ClockSync.tsx';
import { chaseRange } from './chaseCamera.ts';
import { initialView } from './framing.ts';
import { buildTrajectoryEntities } from './trajectoryEntities.ts';
import { useViewer } from './ViewerContext.ts';

/** Shows the loaded trajectory on the globe and wires up the clock and camera. */
export function TrajectoryScene() {
  const viewer = useViewer();
  const loaded = useAppStore((s) => s.loaded);

  const scene = useMemo(
    () =>
      loaded
        ? {
            entities: buildTrajectoryEntities(loaded.trajectory, `trajectory-${String(loaded.id)}`),
            chaseRange: chaseRange(loaded.trajectory),
            initialView: initialView(loaded.trajectory),
          }
        : null,
    [loaded],
  );

  // Layout effect: entities must be in the scene before the children's effects
  // (clock sync, camera tracking) run.
  useLayoutEffect(() => {
    if (!scene) return;
    const { all, path } = scene.entities;
    for (const entity of all) viewer.entities.add(entity);
    // Frame the whole path from the side, tilted down so altitude is visible.
    void viewer.zoomTo(path, scene.initialView);
    viewer.scene.requestRender();
    return () => {
      if (viewer.isDestroyed()) return;
      for (const entity of all) viewer.entities.remove(entity);
      viewer.scene.requestRender();
    };
  }, [viewer, scene]);

  if (!scene) return null;
  const { epoch, start, stop, vehicle } = scene.entities;
  return (
    <>
      <ClockSync epoch={epoch} start={start} stop={stop} />
      <CameraController vehicle={vehicle} chaseRange={scene.chaseRange} />
    </>
  );
}
