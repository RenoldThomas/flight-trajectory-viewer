"""Numerical checks of the equations of motion and the integrator.

In vacuum, with no thrust, the model is exactly Keplerian (central inverse-square gravity on a
non-rotating Earth), so apogee and range have closed-form answers.
"""

import math
from itertools import pairwise

import numpy as np
import pytest

from flightsim.constants import GM_EARTH, WGS84_A
from flightsim.dynamics import Dynamics, State
from flightsim.frames import enu_to_ecef_vector, geodetic_to_ecef
from flightsim.integrate import propagate, rk4_step
from flightsim.scenario import Environment, Launch, Scenario

SPEED = 2_000.0  # m/s
GAMMA = math.radians(45.0)  # flight-path angle above the local horizontal


def coasting_dynamics() -> Dynamics:
    """Pure gravity: vacuum, engine already off, not on a rail."""
    scenario = Scenario(
        launch=Launch(lat_deg=0, lon_deg=0, alt_m=0, rail_length_m=0),
        environment=Environment(atmosphere="vacuum"),
    )
    dynamics = Dynamics(scenario)
    dynamics.burning = False
    dynamics.on_rail = False
    return dynamics


def initial_state() -> State:
    """On the equator at the ellipsoid surface (r = a), moving north and up."""
    r0 = geodetic_to_ecef(0, 0, 0)
    v_enu = np.array([0.0, SPEED * math.cos(GAMMA), SPEED * math.sin(GAMMA)])
    return np.concatenate((r0, enu_to_ecef_vector(v_enu, 0, 0), [100.0]))


def kepler_apogee_and_range() -> tuple[float, float]:
    """Closed-form apogee radius and surface range back to r = r0 for a Kepler orbit."""
    r0 = WGS84_A
    energy = SPEED**2 / 2 - GM_EARTH / r0
    h = r0 * SPEED * math.cos(GAMMA)
    a = -GM_EARTH / (2 * energy)
    e = math.sqrt(1 + 2 * energy * h**2 / GM_EARTH**2)
    p = h**2 / GM_EARTH
    true_anomaly_at_launch = math.acos((p / r0 - 1) / e)
    central_angle = 2 * (math.pi - true_anomaly_at_launch)
    return a * (1 + e), r0 * central_angle


def fly(dt: float) -> tuple[list[float], list[State]]:
    dynamics = coasting_dynamics()
    y0 = initial_state()
    r0 = float(np.linalg.norm(y0[0:3]))

    def landed(t: float, y: State) -> bool:
        return t > 1 and float(np.linalg.norm(y[0:3])) < r0

    return propagate(dynamics.derivative, y0, 0.0, dt, landed, max_steps=1_000_000)


def test_vacuum_apogee_and_range_match_kepler() -> None:
    _, states = fly(dt=0.01)
    radii = [float(np.linalg.norm(s[0:3])) for s in states]
    expected_apogee, expected_range = kepler_apogee_and_range()

    # Apogee: maximum radius over the steps (measured error ~3e-6 m at dt = 0.01 s).
    assert max(radii) == pytest.approx(expected_apogee, abs=1e-4)

    # Range: interpolate the return to r0, then the arc length along the launch radius.
    r0 = radii[0]
    s = (radii[-2] - r0) / (radii[-2] - radii[-1])
    impact = states[-2][0:3] + s * (states[-1][0:3] - states[-2][0:3])
    start = states[0][0:3]
    angle = math.acos(float(impact @ start) / (np.linalg.norm(impact) * np.linalg.norm(start)))
    assert r0 * angle == pytest.approx(expected_range, abs=1e-3)  # measured ~6e-5 m
    assert expected_range > 300_000  # sanity: a ~400 km hop


def test_energy_is_conserved_without_drag_or_thrust() -> None:
    _, states = fly(dt=0.1)

    def specific_energy(y: State) -> float:
        return float(y[3:6] @ y[3:6]) / 2 - GM_EARTH / float(np.linalg.norm(y[0:3]))

    e0 = specific_energy(states[0])
    drift = max(abs(specific_energy(y) - e0) / abs(e0) for y in states)
    assert drift < 1e-13  # measured ~2.5e-15


def test_rk4_converges_at_fourth_order() -> None:
    dynamics = coasting_dynamics()
    y0 = initial_state()
    duration = 240.0

    def final_position(dt: float) -> State:
        y = y0
        t = 0.0
        for _ in range(round(duration / dt)):
            y = rk4_step(dynamics.derivative, t, y, dt)
            t += dt
        result: State = y[0:3]
        return result

    # Below dt ~ 1 s the error (~1e-7 m on a 6.4e6 m vector) is round-off, not truncation.
    reference = final_position(1 / 16)
    steps = [16.0, 8.0, 4.0, 2.0]
    errors = [float(np.linalg.norm(final_position(dt) - reference)) for dt in steps]
    orders = [math.log2(a / b) for a, b in pairwise(errors)]
    assert all(3.7 < order < 4.3 for order in orders), (errors, orders)


def test_rail_holds_the_vehicle_until_thrust_exceeds_weight() -> None:
    dynamics = Dynamics(Scenario())
    y0 = np.concatenate((dynamics.launch_position, np.zeros(3), [55.0]))
    dynamics.burning = False  # no thrust: gravity alone must not push it through the rail
    assert np.allclose(dynamics.derivative(0, y0)[3:6], 0)


def test_mach_table_interpolates_and_clamps() -> None:
    dynamics = Dynamics(Scenario())  # default table: 0.45 subsonic ... 0.35 at Mach 8
    assert dynamics.drag_coefficient(0.0) == pytest.approx(0.45)
    assert dynamics.drag_coefficient(0.9) == pytest.approx(0.575)
    assert dynamics.drag_coefficient(20.0) == pytest.approx(0.35)
