/** Metres below 10 km ("845 m", "9,999 m"), kilometres above ("12.35 km"). */
export function formatDistance(metres: number): string {
  const abs = Math.abs(metres);
  if (abs < 10_000) {
    // Round half away from zero so south/west distances match north/east ones.
    const rounded = Math.sign(metres) * Math.round(abs);
    return `${(rounded === 0 ? 0 : rounded).toLocaleString('en-US')} m`;
  }
  return `${(metres / 1000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`;
}

/** Degrees with a fixed number of decimals and a degree sign. */
export const formatDegrees = (deg: number, decimals = 1): string => `${deg.toFixed(decimals)}°`;

/** Latitude/longitude as "37.84020° N, 75.47880° W". */
export function formatLatLon(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lon).toFixed(5)}° ${ew}`;
}
