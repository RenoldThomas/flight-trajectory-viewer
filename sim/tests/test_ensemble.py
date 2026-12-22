"""Ensemble runs: reproducible perturbations, correct spread, and the request limits."""

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from flightsim.api import app
from flightsim.ensemble import (
    EnsembleRequest,
    Factors,
    Perturbations,
    draw_factors,
    path_of,
    perturbed,
    run_ensemble,
    spread_of,
)
from flightsim.scenario import ConstantDrag, Environment, Numerics, Scenario, Vehicle, WindEnu
from flightsim.simulate import simulate

# Coarse steps keep each run near 0.1 s; results barely depend on dt since rail exit is exact.
FAST = Scenario(numerics=Numerics(dt_s=0.1, output_interval_s=2.0))


def request(**kwargs: object) -> EnsembleRequest:
    return EnsembleRequest.model_validate({"scenario": FAST.model_dump(), **kwargs})


def test_same_seed_same_runs_and_different_seed_different_runs() -> None:
    a = draw_factors(request(runs=5, seed=7))
    assert a == draw_factors(request(runs=5, seed=7))
    assert a != draw_factors(request(runs=5, seed=8))


def test_factors_follow_the_requested_spread() -> None:
    p = Perturbations(drag_scale_sd=0.1, thrust_scale_sd=0.03, wind_sd_mps=4.0)
    factors = draw_factors(request(runs=200, seed=3, perturbations=p.model_dump()))
    drag = np.array([f.drag_scale for f in factors])
    thrust = np.array([f.thrust_scale for f in factors])
    wind_e = np.array([f.wind_e_mps for f in factors])
    # 200 draws: sample SD within about 15% of the true SD, mean within a few standard errors.
    assert drag.std(ddof=1) == pytest.approx(0.1, rel=0.15)
    assert thrust.std(ddof=1) == pytest.approx(0.03, rel=0.15)
    assert wind_e.std(ddof=1) == pytest.approx(4.0, rel=0.15)
    assert abs(drag.mean() - 1) < 4 * 0.1 / np.sqrt(200)


def test_wind_offsets_are_added_to_the_scenario_wind() -> None:
    windy = FAST.model_copy(update={"environment": Environment(wind_mps=WindEnu(e=10, n=-5))})
    factors = draw_factors(
        EnsembleRequest(scenario=windy, runs=50, perturbations=Perturbations(wind_sd_mps=1.0))
    )
    assert np.mean([f.wind_e_mps for f in factors]) == pytest.approx(10, abs=0.6)
    assert np.mean([f.wind_n_mps for f in factors]) == pytest.approx(-5, abs=0.6)


def test_perturbed_scenario_scales_drag_and_thrust_and_sets_wind() -> None:
    factors = Factors(drag_scale=1.2, thrust_scale=0.9, wind_e_mps=3.0, wind_n_mps=-4.0)
    s = perturbed(FAST, factors)
    assert s.vehicle.thrust_n == pytest.approx(FAST.vehicle.thrust_n * 0.9)
    assert s.vehicle.burn_time_s == FAST.vehicle.burn_time_s
    table = FAST.vehicle.drag.table  # type: ignore[union-attr]
    assert s.vehicle.drag.table == [(m, cd * 1.2) for m, cd in table]  # type: ignore[union-attr]
    assert (s.environment.wind_mps.e, s.environment.wind_mps.n) == (3.0, -4.0)
    constant = FAST.model_copy(update={"vehicle": Vehicle(drag=ConstantDrag(cd=4.5))})
    # Scaling may exceed the input limit (cd <= 5); the run still uses the scaled value.
    assert perturbed(constant, factors).vehicle.drag.cd == pytest.approx(5.4)  # type: ignore[union-attr]


def test_no_perturbation_reproduces_the_nominal_run() -> None:
    none = Perturbations(drag_scale_sd=0, thrust_scale_sd=0, wind_sd_mps=0)
    result = run_ensemble(request(runs=3, perturbations=none.model_dump()))
    nominal = simulate(FAST).summary
    assert result.nominal.summary == nominal
    assert all(r.summary == nominal for r in result.runs)
    spread = result.spread["apogee_m"]
    assert spread is not None and spread.sd == pytest.approx(0, abs=1e-6)
    assert spread.min == spread.max == pytest.approx(nominal.apogee_m)  # type: ignore[union-attr]


def test_more_drag_means_a_lower_apogee() -> None:
    only_drag = Perturbations(drag_scale_sd=0.1, thrust_scale_sd=0, wind_sd_mps=0)
    result = run_ensemble(request(runs=12, perturbations=only_drag.model_dump()))
    drag = [r.factors.drag_scale for r in result.runs]
    apogee = [r.summary.apogee_m for r in result.runs if r.summary]
    order = np.argsort(drag)
    assert all(np.diff(np.array(apogee)[order]) < 0)


def test_spread_matches_the_runs() -> None:
    result = run_ensemble(request(runs=10, seed=11))
    ranges = np.array([r.summary.ground_range_m for r in result.runs if r.summary])
    spread = result.spread["ground_range_m"]
    assert spread is not None
    assert spread.mean == pytest.approx(ranges.mean())
    assert spread.sd == pytest.approx(ranges.std(ddof=1))
    assert (spread.min, spread.max) == (ranges.min(), ranges.max())
    assert spread.p5 <= spread.p50 <= spread.p95
    assert spread.p50 == pytest.approx(np.median(ranges))


def test_spread_of_ignores_missing_values() -> None:
    assert spread_of([]) is None
    assert spread_of([float("nan")]) is None
    one = spread_of([2.0, float("nan")])
    assert one is not None and (one.mean, one.sd) == (2.0, 0.0)


def test_paths_keep_the_first_and_last_sample() -> None:
    rows = [(float(i), 1.0, 2.0, 3.0, 9.0) for i in range(11)]
    path = path_of(rows, 4)
    assert [p[0] for p in path] == [0.0, 3.0, 7.0, 10.0]
    assert path[0] == [0.0, 1.0, 2.0, 3.0]
    assert len(path_of(rows, 50)) == 11


def test_a_run_that_cannot_fly_is_reported_not_raised() -> None:
    # Nominal thrust just enough to leave the rail before burnout (250 N is the threshold here):
    # with a 20% thrust spread, some runs fall below it.
    marginal = FAST.model_copy(update={"vehicle": Vehicle(thrust_n=260.0)})
    result = run_ensemble(
        EnsembleRequest(
            scenario=marginal, runs=20, perturbations=Perturbations(thrust_scale_sd=0.2)
        )
    )
    failed = [r for r in result.runs if r.error]
    assert failed, "expected at least one run below weight"
    assert all("never left the launch rail" in (r.error or "") for r in failed)
    assert all(r.summary is None and r.path == [] for r in failed)


def test_the_step_budget_is_enforced() -> None:
    with pytest.raises(ValidationError, match="at most 4,000,000 steps"):
        EnsembleRequest(scenario=Scenario(numerics=Numerics(dt_s=0.02)), runs=50)


client = TestClient(app)


def test_endpoint_returns_nominal_runs_and_spread() -> None:
    body = request(runs=4, path_points=20).model_dump(mode="json")
    response = client.post("/ensemble", json=body)
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == FAST.vehicle.name and data["epoch"] == "2026-06-01T15:00:00Z"
    assert len(data["runs"]) == 4 and data["nominal"]["index"] == -1
    assert all(len(r["path"]) == 20 and len(r["path"][0]) == 4 for r in data["runs"])
    assert set(data["spread"]) == {"apogee_m", "ground_range_m", "flight_time_s", "max_q_pa"}
    assert data["nominal"]["factors"] == {
        "drag_scale": 1.0,
        "thrust_scale": 1.0,
        "wind_e_mps": 0.0,
        "wind_n_mps": 0.0,
    }


def test_endpoint_rejects_bad_requests_and_a_nominal_that_cannot_fly() -> None:
    assert client.post("/ensemble", json={"runs": 1}).status_code == 422
    weak = {"scenario": {"vehicle": {"thrust_n": 100.0}}, "runs": 2}
    response = client.post("/ensemble", json=weak)
    assert response.status_code == 422
    assert "never left the launch rail" in response.json()["detail"]
