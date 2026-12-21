/** Geodetic coordinates on the WGS84 ellipsoid. */
export interface Geodetic {
  /** Geodetic latitude in degrees, -90..90 (north positive). */
  lat: number;
  /** Longitude in degrees, -180..180 (east positive). */
  lon: number;
  /** Height above the WGS84 ellipsoid in metres. */
  height: number;
}

/** Earth-Centred, Earth-Fixed Cartesian coordinates (WGS84 / ITRF-aligned), metres. */
export interface Ecef {
  x: number;
  y: number;
  z: number;
}

/** Local East-North-Up coordinates about a reference point, metres (or m/s for velocity). */
export interface Enu {
  e: number;
  n: number;
  u: number;
}

/** Local North-East-Down coordinates about a reference point, metres (or m/s for velocity). */
export interface Ned {
  n: number;
  e: number;
  d: number;
}
