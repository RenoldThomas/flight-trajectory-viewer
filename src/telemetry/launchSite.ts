import { ecefToGeodetic } from '../geo/geodetic.ts';
import { greatCircleDistance, initialBearing } from '../geo/greatCircle.ts';
import { ecefToEnu } from '../geo/localFrames.ts';
import type { Enu, Geodetic } from '../geo/types.ts';
import { positionAt } from '../trajectory/interpolate.ts';
import type { Trajectory } from '../trajectory/model.ts';

/** Below this ground range (m) the bearing from the launch site is not meaningful. */
const MIN_RANGE_FOR_BEARING_M = 1;

export interface LaunchRelativeState {
  /** The first sample, treated as the launch site. */
  site: Geodetic;
  /** Vehicle position in the launch site's East-North-Up frame (m). */
  enu: Enu;
  /** Great-circle surface distance from the launch site (m). */
  groundRange: number;
  /** Initial great-circle bearing from the launch site (deg from true north), or null if ~0 range. */
  bearing: number | null;
  /** Vehicle height above the WGS84 ellipsoid (m). */
  height: number;
}

export function launchSiteOf(trajectory: Trajectory): Geodetic {
  const first = trajectory.samples[0];
  if (!first) throw new Error('A trajectory needs at least one sample');
  return { lat: first.lat, lon: first.lon, height: first.alt };
}

/** Where the vehicle is at `time`, relative to the launch site. */
export function relativeToLaunchSite(trajectory: Trajectory, time: number): LaunchRelativeState {
  const site = launchSiteOf(trajectory);
  const ecef = positionAt(trajectory.samples, time);
  const vehicle = ecefToGeodetic(ecef);
  const groundRange = greatCircleDistance(site, vehicle);
  return {
    site,
    enu: ecefToEnu(ecef, site),
    groundRange,
    bearing: groundRange >= MIN_RANGE_FOR_BEARING_M ? initialBearing(site, vehicle) : null,
    height: vehicle.height,
  };
}
