/**
 * Which imagery/terrain source the globe uses.
 * - "ion": Cesium ion world imagery + world terrain (needs a token).
 * - "osm": OpenStreetMap tiles on a smooth WGS84 ellipsoid (no token needed).
 */
export type ImageryConfig = { kind: 'ion'; token: string } | { kind: 'osm' };

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/';

/** Picks the imagery source from an optional ion token; blank or missing tokens fall back to OSM. */
export function resolveImagery(ionToken: string | undefined): ImageryConfig {
  const token = ionToken?.trim() ?? '';
  return token.length > 0 ? { kind: 'ion', token } : { kind: 'osm' };
}
