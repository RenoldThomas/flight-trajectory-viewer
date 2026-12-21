"""ISA checks against published U.S. Standard Atmosphere 1976 values."""

import math
from itertools import pairwise

import pytest

from flightsim.atmosphere import EARTH_RADIUS_FOR_GEOPOTENTIAL, geopotential_altitude, isa


def geometric(geopotential_m: float) -> float:
    r0 = EARTH_RADIUS_FOR_GEOPOTENTIAL
    return r0 * geopotential_m / (r0 - geopotential_m)


@pytest.mark.parametrize(
    ("geopotential_m", "temperature_k", "pressure_pa"),
    [
        (0, 288.15, 101_325.0),
        (11_000, 216.65, 22_632.06),
        (20_000, 216.65, 5_474.889),
        (32_000, 228.65, 868.0187),
        (47_000, 270.65, 110.9063),
        (51_000, 270.65, 66.93887),
        (71_000, 214.65, 3.956420),
    ],
)
def test_layer_bases_match_ussa_1976(
    geopotential_m: float, temperature_k: float, pressure_pa: float
) -> None:
    state = isa(geometric(geopotential_m))
    assert state.temperature_k == pytest.approx(temperature_k, abs=1e-6)
    # The 1976 tables were computed with R* = 8.31432 and slightly different rounding; 1e-5
    # relative is far below anything that matters for drag.
    assert state.pressure_pa == pytest.approx(pressure_pa, rel=1e-5)


def test_sea_level_density_and_speed_of_sound() -> None:
    state = isa(0.0)
    assert state.density_kg_m3 == pytest.approx(1.2250, abs=5e-5)
    assert state.speed_of_sound_mps == pytest.approx(340.294, abs=1e-3)


def test_geopotential_altitude_is_slightly_below_geometric() -> None:
    assert geopotential_altitude(0.0) == 0.0
    assert geopotential_altitude(11_019.0) == pytest.approx(11_000, abs=1)


def test_density_keeps_falling_above_86_km() -> None:
    densities = [isa(h).density_kg_m3 for h in (80_000, 86_000, 100_000, 150_000, 300_000)]
    assert all(b < a for a, b in pairwise(densities))
    assert all(math.isfinite(d) and d > 0 for d in densities)
    assert isa(300_000).density_kg_m3 < 1e-12
