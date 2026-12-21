"""U.S. Standard Atmosphere 1976, lower 86 km, with a simple isothermal extension above.

Layers are defined in geopotential altitude. Above 86 km geometric (84.852 km geopotential)
temperature is held at the 86 km value and pressure decays exponentially; this is a
simplification of the real upper atmosphere, adequate for drag on suborbital vehicles.
"""

import math
from dataclasses import dataclass

from .constants import G0

R_AIR = 287.05287
"""Specific gas constant for dry air (J/(kg K))."""
GAMMA = 1.4
"""Ratio of specific heats for air."""
EARTH_RADIUS_FOR_GEOPOTENTIAL = 6_356_766.0
"""Radius used by USSA-1976 to convert geometric to geopotential altitude (m)."""

# (base geopotential altitude m, lapse rate K/m)
_LAYERS: tuple[tuple[float, float], ...] = (
    (0.0, -0.0065),
    (11_000.0, 0.0),
    (20_000.0, 0.0010),
    (32_000.0, 0.0028),
    (47_000.0, 0.0),
    (51_000.0, -0.0028),
    (71_000.0, -0.0020),
)
TOP_GEOPOTENTIAL_M = 84_852.0


def _layer_bases() -> list[tuple[float, float, float, float]]:
    """(base altitude, lapse, base temperature, base pressure) for each layer."""
    bases: list[tuple[float, float, float, float]] = []
    temperature, pressure = 288.15, 101_325.0
    for i, (base, lapse) in enumerate(_LAYERS):
        bases.append((base, lapse, temperature, pressure))
        top = _LAYERS[i + 1][0] if i + 1 < len(_LAYERS) else TOP_GEOPOTENTIAL_M
        temperature, pressure = _propagate(top - base, lapse, temperature, pressure)
    bases.append((TOP_GEOPOTENTIAL_M, 0.0, temperature, pressure))
    return bases


def _propagate(dh: float, lapse: float, t0: float, p0: float) -> tuple[float, float]:
    """Temperature and pressure after rising dh (geopotential m) within one layer."""
    if lapse == 0.0:
        return t0, p0 * math.exp(-G0 * dh / (R_AIR * t0))
    t1 = t0 + lapse * dh
    return t1, p0 * (t1 / t0) ** (-G0 / (R_AIR * lapse))


_BASES = _layer_bases()


@dataclass(frozen=True)
class AtmosphereState:
    temperature_k: float
    pressure_pa: float
    density_kg_m3: float
    speed_of_sound_mps: float


def geopotential_altitude(geometric_m: float) -> float:
    r0 = EARTH_RADIUS_FOR_GEOPOTENTIAL
    return r0 * geometric_m / (r0 + geometric_m)


def isa(geometric_altitude_m: float) -> AtmosphereState:
    """Atmosphere at a geometric altitude (m above the ellipsoid, used as sea level)."""
    h = geopotential_altitude(max(geometric_altitude_m, -5_000.0))
    base, lapse, t_base, p_base = _BASES[0]
    for layer in _BASES:
        if h >= layer[0]:
            base, lapse, t_base, p_base = layer
    temperature, pressure = _propagate(h - base, lapse, t_base, p_base)
    return AtmosphereState(
        temperature_k=temperature,
        pressure_pa=pressure,
        density_kg_m3=pressure / (R_AIR * temperature),
        speed_of_sound_mps=math.sqrt(GAMMA * R_AIR * temperature),
    )
