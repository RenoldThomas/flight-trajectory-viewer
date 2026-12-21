import type { Entity } from 'cesium';
import { useEffect } from 'react';
import { useAppStore } from '../playback/store.ts';
import { applyCameraMode } from './cameraModes.ts';
import { useViewer } from './ViewerContext.ts';

export interface CameraControllerProps {
  vehicle: Entity;
  /** Chase distance in metres. */
  chaseRange: number;
}

/** Applies the store's camera mode (free, follow, chase) to the Cesium camera. */
export function CameraController({ vehicle, chaseRange }: CameraControllerProps) {
  const viewer = useViewer();
  const mode = useAppStore((s) => s.cameraMode);
  useEffect(
    () => applyCameraMode(viewer, vehicle, mode, chaseRange),
    [viewer, vehicle, mode, chaseRange],
  );
  return null;
}
