"""Behaviour of a full scenario run."""

import math
from itertools import pairwise

import pytest

from flightsim.scenario import (
    ConstantDrag,
    Environment,
    Launch,
    Numerics,
    Scenario,
    Vehicle,
    WindEnu,
)
from flightsim.simulate import COLUMNS, SimulationError, simulate


@pytest.fixture(scope="module")
def default_run():  # type: ignore[no-untyped-def]
    return simulate(Scenario())


def column(rows: list[tuple[float, ...]], name: str) -> list[float]:
    i = COLUMNS.index(name)
    return [row[i] for row in rows]


def test_events_happen_in_physical_order(default_run) -> None:  # type: ignore[no-untyped-def]
    names = [e.name for e in default_run.events]
    assert names == ["rail_exit", "max_q", "burnout", "apogee", "impact"]


def test_rows_are_well_formed(default_run) -> None:  # type: ignore[no-untyped-def]
    rows = default_run.rows
    assert all(len(row) == len(COLUMNS) for row in rows)
    times = column(rows, "t_s")
    assert all(b > a for a, b in pairwise(times))
    assert times[0] == 0.0
    assert column(rows, "alt_m")[-1] == pytest.approx(0.0, abs=1e-6)  # ends at ground level


def test_mass_burns_down_to_dry_mass(default_run) -> None:  # type: ignore[no-untyped-def]
    mass = column(default_run.rows, "mass_kg")
    assert mass[0] == pytest.approx(55.0)
    assert mass[-1] == pytest.approx(20.0)
    assert all(b <= a for a, b in pairwise(mass))


def test_summary_is_consistent_with_rows(default_run) -> None:  # type: ignore[no-untyped-def]
    summary = default_run.summary
    assert summary.termination == "impact"
    assert summary.apogee_m >= max(column(default_run.rows, "alt_m"))
    assert summary.apogee_m - max(column(default_run.rows, "alt_m")) < 50  # interpolated peak
    assert summary.flight_time_s == pytest.approx(column(default_run.rows, "t_s")[-1])
    assert summary.rail_exit_speed_mps > 0
    assert 100_000 < summary.apogee_m < 150_000


def test_air_drag_lowers_apogee() -> None:
    vacuum = simulate(Scenario(environment=Environment(atmosphere="vacuum"))).summary
    air = simulate(Scenario()).summary
    assert vacuum is not None and air is not None
    assert vacuum.apogee_m > air.apogee_m * 1.2
    assert vacuum.max_q_pa == 0


def test_wind_only_acts_through_the_air() -> None:
    windy = Environment(atmosphere="vacuum", wind_mps=WindEnu(e=30))
    calm = simulate(Scenario(environment=Environment(atmosphere="vacuum"))).rows
    assert simulate(Scenario(environment=windy)).rows == calm

    in_air = simulate(Scenario(environment=Environment(wind_mps=WindEnu(e=30)))).rows
    assert in_air != simulate(Scenario()).rows


def test_rail_length_zero_skips_rail_exit() -> None:
    result = simulate(Scenario(launch=Launch(rail_length_m=0)))
    assert "rail_exit" not in [e.name for e in result.events]


@pytest.mark.parametrize("dt", [0.01, 0.025, 0.05, 0.1])
def test_rail_exit_does_not_depend_on_the_step_size(dt: float) -> None:
    # Rail exit used to snap to the end of a step: with dt = 0.05 it came 0.03 s late and moved
    # the ground range by 0.8 km. It is now found inside the step.
    reference = simulate(Scenario()).summary
    run = simulate(Scenario(numerics=Numerics(dt_s=dt, output_interval_s=0.5))).summary
    assert reference is not None and run is not None
    assert run.rail_exit_time_s == pytest.approx(reference.rail_exit_time_s, abs=1e-6)
    assert run.rail_exit_speed_mps == pytest.approx(reference.rail_exit_speed_mps, abs=1e-4)
    assert run.ground_range_m == pytest.approx(reference.ground_range_m, abs=1.0)
    assert run.apogee_m == pytest.approx(reference.apogee_m, abs=1.0)


def test_thrust_below_weight_is_reported() -> None:
    weak = Vehicle(thrust_n=100.0, drag=ConstantDrag(cd=0.5))
    with pytest.raises(SimulationError, match="never left the launch rail"):
        simulate(Scenario(vehicle=weak))


def test_output_interval_controls_row_count() -> None:
    coarse = simulate(Scenario(numerics={"dt_s": 0.02, "output_interval_s": 2.0}))  # type: ignore[arg-type]
    assert coarse.summary is not None
    expected = math.floor(coarse.summary.flight_time_s / 2.0) + 2  # t=0, every 2 s, impact
    assert len(coarse.rows) == pytest.approx(expected, abs=1)


def test_max_time_stops_the_run() -> None:
    result = simulate(Scenario(numerics={"max_time_s": 30}))  # type: ignore[arg-type]
    assert result.summary is not None
    assert result.summary.termination == "max_time"
    assert result.events[-1].name == "max_time"


def test_output_has_no_negative_zero(default_run) -> None:  # type: ignore[no-untyped-def]
    # -0.0 survives into JSON as "-0.0"; the impact row used to have alt_m = -0.0.
    assert not any(math.copysign(1.0, v) < 0 and v == 0 for row in default_run.rows for v in row)
