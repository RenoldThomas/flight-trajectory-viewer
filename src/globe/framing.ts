import { HeadingPitchRange, Math as CesiumMath } from 'cesium';
import type { Trajectory } from '../trajectory/model.ts';

/** Below this ground distance (m) a flight is "vertical" and has no meaningful direction. */
const MIN_GROUND_DISTANCE_M = 50;
const METERS_PER_DEGREE = 111_320;
const INITIAL_PITCH = CesiumMath.toRadians(-25);

/**
 * Camera heading (radians clockwise from north, [0, 2π)) that looks at the trajectory from
 * its side: perpendicular to the overall first-to-last ground direction, with the flight
 * moving left to right. Uses a flat-earth approximation, which is fine for choosing a view.
 */
export function sideViewHeading(trajectory: Trajectory): number {
  const first = trajectory.samples[0];
  const last = trajectory.samples.at(-1);
  if (!first || !last) return 0;
  const meanLat = CesiumMath.toRadians((first.lat + last.lat) / 2);
  const north = (last.lat - first.lat) * METERS_PER_DEGREE;
  const east = (last.lon - first.lon) * METERS_PER_DEGREE * Math.cos(meanLat);
  if (Math.hypot(north, east) < MIN_GROUND_DISTANCE_M) return 0;
  return sideViewHeadingForBearing(Math.atan2(east, north));
}

/** Heading that views a flight going toward `bearing` (radians from north) from its side. */
export function sideViewHeadingForBearing(bearing: number): number {
  return CesiumMath.zeroToTwoPi(bearing - Math.PI / 2);
}

export const SIDE_VIEW_PITCH = INITIAL_PITCH;

/** Initial camera offset for a newly loaded trajectory; range 0 lets Cesium fit the path. */
export function initialView(trajectory: Trajectory): HeadingPitchRange {
  return new HeadingPitchRange(sideViewHeading(trajectory), INITIAL_PITCH, 0);
}
