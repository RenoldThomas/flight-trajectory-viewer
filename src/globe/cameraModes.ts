import {
  HeadingPitchRange,
  Matrix4,
  VelocityVectorProperty,
  type Clock,
  type Entity,
  type Viewer,
} from 'cesium';
import type { CameraMode } from '../playback/store.ts';
import { CHASE_PITCH, chaseHeading } from './chaseCamera.ts';

/**
 * Puts the camera into `mode` and returns a function that undoes it:
 * - free: the user moves the camera.
 * - follow: Cesium's built-in entity tracking (the user can still orbit around the vehicle).
 * - chase: every tick, the camera sits behind the vehicle along its horizontal velocity.
 */
export function applyCameraMode(
  viewer: Viewer,
  vehicle: Entity,
  mode: CameraMode,
  chaseRange: number,
): () => void {
  if (mode === 'follow') {
    viewer.trackedEntity = vehicle;
    return () => {
      if (!viewer.isDestroyed()) viewer.trackedEntity = undefined;
    };
  }

  if (mode === 'chase' && vehicle.position) {
    const position = vehicle.position;
    const velocity = new VelocityVectorProperty(position, false);
    let heading = 0;
    const update = (clock: Clock) => {
      const target = position.getValue(clock.currentTime);
      if (!target) return;
      heading = chaseHeading(target, velocity.getValue(clock.currentTime), heading);
      viewer.camera.lookAt(target, new HeadingPitchRange(heading, CHASE_PITCH, chaseRange));
    };
    update(viewer.clock);
    viewer.scene.requestRender();
    const removeTick = viewer.clock.onTick.addEventListener(update);
    return () => {
      removeTick();
      // Release the camera from the vehicle-centred frame back to normal controls.
      if (!viewer.isDestroyed()) viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    };
  }

  return () => undefined;
}
