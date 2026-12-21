/**
 * WGS84 ellipsoid constants (NIMA TR8350.2). All lengths in metres.
 * These define the reference surface for geodetic latitude, longitude, and ellipsoidal height.
 */

/** Semi-major (equatorial) axis, a. */
export const WGS84_A = 6_378_137.0;
/** Flattening, f = (a - b) / a. */
export const WGS84_F = 1 / 298.257223563;
/** Semi-minor (polar) axis, b = a (1 - f) ≈ 6 356 752.314 m. */
export const WGS84_B = WGS84_A * (1 - WGS84_F);
/** First eccentricity squared, e² = f (2 - f). */
export const WGS84_E2 = WGS84_F * (2 - WGS84_F);
/** Second eccentricity squared, e'² = e² / (1 - e²). */
export const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
/** IUGG mean Earth radius R1 = (2a + b) / 3, used for spherical great-circle distances. */
export const MEAN_EARTH_RADIUS = (2 * WGS84_A + WGS84_B) / 3;
