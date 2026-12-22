"""Run a scenario: fixed-step RK4 with phase changes and events at step boundaries."""

import math
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Literal

import numpy as np

from .dynamics import Dynamics, State
from .frames import ecef_to_geodetic, enu_basis, great_circle_distance
from .integrate import rk4_step
from .scenario import Scenario

COLUMNS = (
    "t_s",
    "lat_deg",
    "lon_deg",
    "alt_m",
    "ve_mps",
    "vn_mps",
    "vu_mps",
    "mass_kg",
    "mach",
    "q_pa",
    "accel_mps2",
)
"""Output columns, in the web app's unit-suffixed trajectory format."""

EventName = Literal["rail_exit", "burnout", "max_q", "apogee", "impact", "max_time"]


class SimulationError(Exception):
    """The scenario is valid but physically cannot fly (e.g. thrust below weight)."""


@dataclass(frozen=True)
class SampleRow:
    values: tuple[float, ...]


@dataclass(frozen=True)
class Event:
    name: EventName
    t_s: float
    alt_m: float


@dataclass(frozen=True)
class Summary:
    termination: Literal["impact", "max_time"]
    flight_time_s: float
    apogee_m: float
    apogee_time_s: float
    ground_range_m: float
    max_q_pa: float
    max_q_time_s: float
    max_mach: float
    burnout_time_s: float
    rail_exit_time_s: float | None
    rail_exit_speed_mps: float | None


StreamItem = SampleRow | Event | Summary


@dataclass
class SimulationResult:
    rows: list[tuple[float, ...]] = field(default_factory=list)
    events: list[Event] = field(default_factory=list)
    summary: Summary | None = None


def _round(value: float, digits: int) -> float:
    """Round for output; `+ 0.0` turns a rounded -0.0 into 0.0 (JSON would show "-0.0")."""
    return round(value, digits) + 0.0


def _row(dynamics: Dynamics, t: float, y: State) -> SampleRow:
    lat, lon, height = ecef_to_geodetic(float(y[0]), float(y[1]), float(y[2]))
    v_enu = enu_basis(lat, lon) @ y[3:6]
    d = dynamics.diagnostics(t, y)
    return SampleRow(
        (
            _round(t, 6),
            _round(lat, 9),
            _round(lon, 9),
            _round(height, 4),
            _round(float(v_enu[0]), 4),
            _round(float(v_enu[1]), 4),
            _round(float(v_enu[2]), 4),
            _round(float(y[6]), 4),
            _round(d.mach, 5),
            _round(d.dynamic_pressure_pa, 3),
            _round(d.specific_force_mps2, 4),
        )
    )


def _hermite(h0: float, v0: float, h1: float, v1: float, dt: float, s: float) -> float:
    """Cubic Hermite interpolation of height at fraction s of a step."""
    s2, s3 = s * s, s * s * s
    return (
        (2 * s3 - 3 * s2 + 1) * h0
        + (s3 - 2 * s2 + s) * dt * v0
        + (-2 * s3 + 3 * s2) * h1
        + (s3 - s2) * dt * v1
    )


RAIL_EXIT_BISECTIONS = 50
"""Halvings of the step when locating the rail exit: resolves it to dt / 2**50."""


def _advance(
    dynamics: Dynamics, t0: float, y0: State, h: float
) -> tuple[State, tuple[Event, float] | None]:
    """Integrate over [t0, t0 + h]. If the vehicle reaches the end of the launch rail inside the
    interval, split the step there (found by bisection) so rail exit does not snap to a step
    boundary; then the result does not depend on how dt lines up with the exit time.
    Returns the state at t0 + h and, if the rail exit happened, its event and speed."""
    y1 = rk4_step(dynamics.derivative, t0, y0, h)
    rail = dynamics.rail_length_m
    if not dynamics.on_rail or dynamics.distance_along_rail(y1) < rail:
        return y1, None
    lo, hi = 0.0, h
    for _ in range(RAIL_EXIT_BISECTIONS):
        mid = 0.5 * (lo + hi)
        if dynamics.distance_along_rail(rk4_step(dynamics.derivative, t0, y0, mid)) >= rail:
            hi = mid
        else:
            lo = mid
    y_exit = rk4_step(dynamics.derivative, t0, y0, hi)
    dynamics.on_rail = False
    _, _, h_exit = ecef_to_geodetic(float(y_exit[0]), float(y_exit[1]), float(y_exit[2]))
    y1 = rk4_step(dynamics.derivative, t0 + hi, y_exit, h - hi) if hi < h else y_exit
    return y1, (Event("rail_exit", t0 + hi, h_exit), float(np.linalg.norm(y_exit[3:6])))


def iter_simulation(scenario: Scenario) -> Iterator[StreamItem]:
    """Yield output samples and events as they happen; the last item is the Summary."""
    dynamics = Dynamics(scenario)
    numerics = scenario.numerics
    dt = numerics.dt_s
    output_every = max(1, round(numerics.output_interval_s / dt))
    max_steps = math.ceil(numerics.max_time_s / dt)
    ground_m = scenario.launch.alt_m
    burn_time = dynamics.burn_time_s

    t = 0.0
    m0 = scenario.vehicle.dry_mass_kg + scenario.vehicle.propellant_mass_kg
    y: State = np.concatenate((dynamics.launch_position, np.zeros(3), [m0]))
    yield _row(dynamics, t, y)

    prev_height = ground_m
    prev_vup = 0.0
    apogee: tuple[float, float] | None = None
    max_q = (0.0, 0.0)
    max_mach = 0.0
    rail_exit: tuple[float, float] | None = None

    for step in range(1, max_steps + 1):
        t_prev, y_prev = t, y
        t_next = step * dt
        if dynamics.burning and t_prev < burn_time <= t_next:
            # Split the step so thrust stops exactly at burnout, not inside an RK4 step.
            y, exited = _advance(dynamics, t_prev, y, burn_time - t_prev)
            if exited:
                rail_exit = (exited[0].t_s, exited[1])
                yield exited[0]
            dynamics.burning = False
            if dynamics.on_rail:
                raise SimulationError(
                    "The vehicle never left the launch rail: thrust is too low for its weight."
                )
            _, _, h_burn = ecef_to_geodetic(float(y[0]), float(y[1]), float(y[2]))
            yield Event("burnout", burn_time, h_burn)
            if t_next > burn_time:
                y, _ = _advance(dynamics, burn_time, y, t_next - burn_time)
        else:
            y, exited = _advance(dynamics, t_prev, y, dt)
            if exited:
                rail_exit = (exited[0].t_s, exited[1])
                yield exited[0]
        t = t_next

        diag = dynamics.diagnostics(t, y)
        height = diag.height_m
        vup = dynamics.vertical_speed(y)
        if diag.dynamic_pressure_pa > max_q[0]:
            max_q = (diag.dynamic_pressure_pa, t)
        max_mach = max(max_mach, diag.mach)

        if apogee is None and prev_vup > 0 >= vup:
            s = prev_vup / (prev_vup - vup)
            apogee = (t_prev + s * dt, _hermite(prev_height, prev_vup, height, vup, dt, s))
            yield Event("apogee", apogee[0], apogee[1])

        if not dynamics.on_rail and height <= ground_m < prev_height:
            s = (prev_height - ground_m) / (prev_height - height)
            t_impact = t_prev + s * dt
            y_impact: State = y_prev + s * (y - y_prev)
            yield _row(dynamics, t_impact, y_impact)
            yield Event("impact", t_impact, ground_m)
            yield _summary(
                scenario, "impact", t_impact, y_impact, apogee, max_q, max_mach, rail_exit
            )
            return

        if step % output_every == 0:
            yield _row(dynamics, t, y)
        prev_height, prev_vup = height, vup

    yield Event("max_time", t, prev_height)
    yield _summary(scenario, "max_time", t, y, apogee, max_q, max_mach, rail_exit)


def _summary(
    scenario: Scenario,
    termination: Literal["impact", "max_time"],
    t_end: float,
    y_end: State,
    apogee: tuple[float, float] | None,
    max_q: tuple[float, float],
    max_mach: float,
    rail_exit: tuple[float, float] | None,
) -> Summary:
    launch = scenario.launch
    lat, lon, _ = ecef_to_geodetic(float(y_end[0]), float(y_end[1]), float(y_end[2]))
    apogee_time, apogee_m = apogee if apogee else (math.nan, math.nan)
    return Summary(
        termination=termination,
        flight_time_s=t_end,
        apogee_m=apogee_m,
        apogee_time_s=apogee_time,
        ground_range_m=great_circle_distance(launch.lat_deg, launch.lon_deg, lat, lon),
        max_q_pa=max_q[0],
        max_q_time_s=max_q[1],
        max_mach=max_mach,
        burnout_time_s=scenario.vehicle.burn_time_s,
        rail_exit_time_s=rail_exit[0] if rail_exit else None,
        rail_exit_speed_mps=rail_exit[1] if rail_exit else None,
    )


def simulate(scenario: Scenario) -> SimulationResult:
    """Run the whole scenario and collect rows, events (including max-q), and the summary."""
    result = SimulationResult()
    for item in iter_simulation(scenario):
        if isinstance(item, SampleRow):
            result.rows.append(item.values)
        elif isinstance(item, Event):
            result.events.append(item)
        else:
            result.summary = item
    if result.summary is not None and result.summary.max_q_pa > 0:
        alt = _height_at(result.rows, result.summary.max_q_time_s)
        result.events.append(Event("max_q", result.summary.max_q_time_s, alt))
        result.events.sort(key=lambda e: e.t_s)
    return result


def _height_at(rows: list[tuple[float, ...]], t: float) -> float:
    times = [r[0] for r in rows]
    heights = [r[3] for r in rows]
    return float(np.interp(t, times, heights))
