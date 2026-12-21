"""WGS84 geodetic <-> ECEF and local East-North-Up frames.

A Python port of src/geo in the web app; both are checked against the same shared test
vectors in test-vectors/coordinates.json. Scalar math (not numpy) keeps per-point calls fast.
"""

import math

import numpy as np
import numpy.typing as npt

from .constants import MEAN_EARTH_RADIUS, WGS84_A, WGS84_B, WGS84_E2, WGS84_EP2

Vec3 = npt.NDArray[np.float64]


def geodetic_to_ecef(lat_deg: float, lon_deg: float, height_m: float) -> Vec3:
    """Geodetic latitude/longitude (deg) and height above the ellipsoid (m) to ECEF (m)."""
    phi = math.radians(lat_deg)
    lam = math.radians(lon_deg)
    sin_phi = math.sin(phi)
    cos_phi = math.cos(phi)
    n = WGS84_A / math.sqrt(1 - WGS84_E2 * sin_phi * sin_phi)
    return np.array(
        [
            (n + height_m) * cos_phi * math.cos(lam),
            (n + height_m) * cos_phi * math.sin(lam),
            (n * (1 - WGS84_E2) + height_m) * sin_phi,
        ]
    )


def ecef_to_geodetic(x: float, y: float, z: float) -> tuple[float, float, float]:
    """ECEF (m) to (lat deg, lon deg, height m) with Heikkinen's closed form (Zhu, 1994)."""
    if x == 0 and y == 0:
        return (90.0 if z >= 0 else -90.0, 0.0, abs(z) - WGS84_B)
    a = WGS84_A
    b = WGS84_B
    e2 = WGS84_E2
    e4 = e2 * e2
    p2 = x * x + y * y
    p = math.sqrt(p2)
    z2 = z * z
    f = 54 * b * b * z2
    g = p2 + (1 - e2) * z2 - e2 * (a * a - b * b)
    c = e4 * f * p2 / (g * g * g)
    s = math.cbrt(1 + c + math.sqrt(c * c + 2 * c))
    k = s + 1 + 1 / s
    big_p = f / (3 * k * k * g * g)
    q = math.sqrt(1 + 2 * e4 * big_p)
    r0 = -big_p * e2 * p / (1 + q) + math.sqrt(
        0.5 * a * a * (1 + 1 / q) - big_p * (1 - e2) * z2 / (q * (1 + q)) - 0.5 * big_p * p2
    )
    p_minus = p - e2 * r0
    u = math.sqrt(p_minus * p_minus + z2)
    v = math.sqrt(p_minus * p_minus + (1 - e2) * z2)
    z0 = b * b * z / (a * v)
    return (
        math.degrees(math.atan2(z + WGS84_EP2 * z0, p)),
        math.degrees(math.atan2(y, x)),
        u * (1 - b * b / (a * v)),
    )


def enu_basis(lat_deg: float, lon_deg: float) -> npt.NDArray[np.float64]:
    """3x3 matrix whose rows are the East, North, Up unit vectors (in ECEF) at (lat, lon)."""
    phi = math.radians(lat_deg)
    lam = math.radians(lon_deg)
    sp, cp = math.sin(phi), math.cos(phi)
    sl, cl = math.sin(lam), math.cos(lam)
    return np.array(
        [
            [-sl, cl, 0.0],
            [-sp * cl, -sp * sl, cp],
            [cp * cl, cp * sl, sp],
        ]
    )


def ecef_to_enu(point: Vec3, ref_lat: float, ref_lon: float, ref_height: float) -> Vec3:
    """ENU position (m) of an ECEF point relative to a geodetic reference point."""
    origin = geodetic_to_ecef(ref_lat, ref_lon, ref_height)
    result: Vec3 = enu_basis(ref_lat, ref_lon) @ (point - origin)
    return result


def enu_to_ecef_vector(enu: Vec3, ref_lat: float, ref_lon: float) -> Vec3:
    """Rotate an ENU vector (e.g. a velocity) at (lat, lon) into ECEF."""
    result: Vec3 = enu_basis(ref_lat, ref_lon).T @ enu
    return result


def great_circle_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Haversine surface distance (m) on a sphere of the IUGG mean radius."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = phi2 - phi1
    d_lam = math.radians(lon2 - lon1)
    h = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2) ** 2
    return 2 * MEAN_EARTH_RADIUS * math.asin(min(1.0, math.sqrt(h)))
