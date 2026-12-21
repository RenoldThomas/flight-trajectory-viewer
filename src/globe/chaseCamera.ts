import { Cartesian3, Math as CesiumMath, Matrix4, Transforms } from 'cesium';
import type { Trajectory } from '../trajectory/model.ts';

/** Chase camera looks slightly down at the vehicle. */
export const CHASE_PITCH = CesiumMath.toRadians(-15);
/** Below this horizontal speed the heading is unreliable, so the previous one is kept. */
export const MIN_HEADING_SPEED_MPS = 0.5;

const METERS_PER_DEGREE = 111_320;

/**
 * Heading of the horizontal velocity at `position`, in radians clockwise from north, [0, 2π).
 * The ECEF velocity is rotated into the local East-North-Up frame first.
 */
export function chaseHeading(
  position: Cartesian3,
  velocityEcef: Cartesian3 | undefined,
  previousHeading: number,
): number {
  if (!velocityEcef) return previousHeading;
  const enuToEcef = Transforms.eastNorthUpToFixedFrame(position);
  const ecefToEnu = Matrix4.inverseTransformation(enuToEcef, new Matrix4());
  const enu = Matrix4.multiplyByPointAsVector(ecefToEnu, velocityEcef, new Cartesian3());
  if (Math.hypot(enu.x, enu.y) < MIN_HEADING_SPEED_MPS) return previousHeading;
  // atan2 gives (-π, π]; normalize to [0, 2π) so "south" is always π, not sometimes -π.
  const heading = Math.atan2(enu.x, enu.y);
  return heading < 0 ? heading + 2 * Math.PI : heading;
}

/** Chase distance in metres: ~3% of the trajectory's extent, kept between 60 m and 15 km. */
export function chaseRange(trajectory: Trajectory): number {
  const lats = trajectory.samples.map((s) => s.lat);
  const lons = trajectory.samples.map((s) => s.lon);
  const alts = trajectory.samples.map((s) => s.alt);
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);
  const meanLat = lats.reduce((sum, v) => sum + v, 0) / lats.length;
  const north = span(lats) * METERS_PER_DEGREE;
  const east = span(lons) * METERS_PER_DEGREE * Math.cos(CesiumMath.toRadians(meanLat));
  const extent = Math.hypot(north, east, span(alts));
  return Math.min(15_000, Math.max(60, extent * 0.03));
}
