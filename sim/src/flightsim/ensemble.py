"""Ensemble runs: one scenario flown many times with randomly perturbed inputs.

Shows how much apogee, ground range, flight time and max q spread when the drag coefficient,
thrust and wind are uncertain: a sensitivity view of a generic vehicle's flight. It reports the
spread of those flight quantities only.

Each run draws, from a seeded generator (same seed, same runs):

- a drag scale factor, 1 + drag_scale_sd * z, applied to every drag coefficient
- a thrust scale factor, 1 + thrust_scale_sd * z (burn time and propellant mass unchanged)
- east and north wind offsets, wind_sd_mps * z each, added to the scenario's constant wind

with z standard normal. Factors are clipped to stay physical (scale >= 0.05, |wind| <= 100 m/s).
"""

from dataclasses import dataclass
from typing import Annotated

import numpy as np
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .scenario import ConstantDrag, Scenario, WindEnu
from .simulate import SimulationError, Summary, simulate

MAX_TOTAL_STEPS = 4_000_000
"""Upper bound on runs x (max_time_s / dt_s). A step costs about 33 us (Apple M5), so the worst
case, every run lasting max_time_s, is about 2 minutes: inside the web client's 3-minute wait.
The default scenario (30 runs, dt 0.02 s, max_time_s 1,800 s) is 2.7 million."""

MIN_SCALE = 0.05
MAX_WIND_MPS = 100.0

SPREAD_QUANTITIES = ("apogee_m", "ground_range_m", "flight_time_s", "max_q_pa")


class Perturbations(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    drag_scale_sd: Annotated[
        float, Field(ge=0, le=0.5, description="Standard deviation of the drag scale factor")
    ] = 0.05
    thrust_scale_sd: Annotated[
        float, Field(ge=0, le=0.2, description="Standard deviation of the thrust scale factor")
    ] = 0.02
    wind_sd_mps: Annotated[
        float, Field(ge=0, le=20, description="Standard deviation of each added wind component")
    ] = 2.0


class EnsembleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    scenario: Scenario = Scenario()
    runs: Annotated[int, Field(ge=2, le=200)] = 30
    seed: Annotated[int, Field(ge=0, le=2**32 - 1)] = 1
    perturbations: Perturbations = Perturbations()
    path_points: Annotated[
        int, Field(ge=2, le=500, description="Points per returned path, evenly spaced in samples")
    ] = 100

    @model_validator(mode="after")
    def _budget(self) -> "EnsembleRequest":
        numerics = self.scenario.numerics
        if self.runs * numerics.max_time_s / numerics.dt_s > MAX_TOTAL_STEPS:
            raise ValueError(
                f"runs x max_time_s / dt_s must be at most {MAX_TOTAL_STEPS:,} steps: "
                "use fewer runs, a larger dt_s or a shorter max_time_s"
            )
        return self


@dataclass(frozen=True)
class Factors:
    drag_scale: float
    thrust_scale: float
    wind_e_mps: float
    wind_n_mps: float


@dataclass(frozen=True)
class Run:
    index: int
    factors: Factors
    summary: Summary | None
    path: list[list[float]]
    error: str | None = None


@dataclass(frozen=True)
class Spread:
    mean: float
    sd: float
    min: float
    p5: float
    p50: float
    p95: float
    max: float


@dataclass(frozen=True)
class EnsembleResult:
    nominal: Run
    runs: list[Run]
    spread: dict[str, Spread | None]


def draw_factors(request: EnsembleRequest) -> list[Factors]:
    """The perturbations for every run, in run order, from the request's seed."""
    p = request.perturbations
    z = np.random.default_rng(request.seed).standard_normal((request.runs, 4))
    wind = request.scenario.environment.wind_mps
    return [
        Factors(
            drag_scale=max(MIN_SCALE, 1 + p.drag_scale_sd * float(row[0])),
            thrust_scale=max(MIN_SCALE, 1 + p.thrust_scale_sd * float(row[1])),
            wind_e_mps=float(np.clip(wind.e + p.wind_sd_mps * row[2], -MAX_WIND_MPS, MAX_WIND_MPS)),
            wind_n_mps=float(np.clip(wind.n + p.wind_sd_mps * row[3], -MAX_WIND_MPS, MAX_WIND_MPS)),
        )
        for row in z
    ]


def perturbed(scenario: Scenario, factors: Factors) -> Scenario:
    """The scenario with one run's factors applied."""
    vehicle = scenario.vehicle
    drag = vehicle.drag
    # model_copy skips validation: a scaled coefficient may exceed the input limit (cd <= 5).
    scaled_drag = (
        drag.model_copy(update={"cd": drag.cd * factors.drag_scale})
        if isinstance(drag, ConstantDrag)
        else drag.model_copy(
            update={"table": [(m, cd * factors.drag_scale) for m, cd in drag.table]}
        )
    )
    environment = scenario.environment
    wind = environment.wind_mps
    return scenario.model_copy(
        update={
            "vehicle": vehicle.model_copy(
                update={"drag": scaled_drag, "thrust_n": vehicle.thrust_n * factors.thrust_scale}
            ),
            "environment": environment.model_copy(
                update={"wind_mps": WindEnu(e=factors.wind_e_mps, n=factors.wind_n_mps, u=wind.u)}
            ),
        }
    )


def path_of(rows: list[tuple[float, ...]], points: int) -> list[list[float]]:
    """[t_s, lat_deg, lon_deg, alt_m] at `points` evenly spaced samples, first and last kept."""
    if len(rows) <= points:
        picked = rows
    else:
        picked = [rows[round(i * (len(rows) - 1) / (points - 1))] for i in range(points)]
    return [[r[0], r[1], r[2], r[3]] for r in picked]


def _fly(index: int, scenario: Scenario, factors: Factors, points: int) -> Run:
    try:
        result = simulate(scenario)
    except SimulationError as error:
        return Run(index, factors, None, [], str(error))
    return Run(index, factors, result.summary, path_of(result.rows, points))


def spread_of(values: list[float]) -> Spread | None:
    finite = np.array([v for v in values if np.isfinite(v)])
    if finite.size == 0:
        return None
    p5, p50, p95 = np.percentile(finite, [5, 50, 95])
    return Spread(
        mean=float(finite.mean()),
        sd=float(finite.std(ddof=1)) if finite.size > 1 else 0.0,
        min=float(finite.min()),
        p5=float(p5),
        p50=float(p50),
        p95=float(p95),
        max=float(finite.max()),
    )


def run_ensemble(request: EnsembleRequest) -> EnsembleResult:
    """Fly the nominal scenario, then every perturbed run. Raises SimulationError only if the
    nominal scenario cannot fly; a perturbed run that cannot fly is reported in its Run."""
    nominal_factors = Factors(
        1.0, 1.0, request.scenario.environment.wind_mps.e, request.scenario.environment.wind_mps.n
    )
    nominal = simulate(request.scenario)
    runs = [
        _fly(i, perturbed(request.scenario, f), f, request.path_points)
        for i, f in enumerate(draw_factors(request))
    ]
    flown = [r.summary for r in runs if r.summary is not None]
    return EnsembleResult(
        nominal=Run(
            -1, nominal_factors, nominal.summary, path_of(nominal.rows, request.path_points)
        ),
        runs=runs,
        spread={q: spread_of([getattr(s, q) for s in flown]) for q in SPREAD_QUANTITIES},
    )
