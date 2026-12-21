"""Physical constants. SI units throughout."""

# WGS84 ellipsoid (NIMA TR8350.2); must match src/geo/wgs84.ts in the web app.
WGS84_A = 6_378_137.0
"""Semi-major axis (m)."""
WGS84_F = 1 / 298.257223563
"""Flattening."""
WGS84_B = WGS84_A * (1 - WGS84_F)
"""Semi-minor axis (m)."""
WGS84_E2 = WGS84_F * (2 - WGS84_F)
"""First eccentricity squared."""
WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2)
"""Second eccentricity squared."""
MEAN_EARTH_RADIUS = (2 * WGS84_A + WGS84_B) / 3
"""IUGG mean radius R1 (m), used for great-circle range."""

GM_EARTH = 3.986004418e14
"""Earth's gravitational parameter, WGS84 value including the atmosphere (m^3/s^2)."""
G0 = 9.80665
"""Standard gravity (m/s^2)."""
