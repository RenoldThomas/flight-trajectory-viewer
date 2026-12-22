"""HTTP and WebSocket API.

GET  /health     liveness and version
POST /simulate   run a scenario, return the whole trajectory
POST /ensemble   run a scenario many times with perturbed drag, thrust and wind; return the spread
WS   /stream     run a scenario, stream samples and events as they are computed
"""

import asyncio
import math
import os
from typing import Annotated, Any, Literal

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from . import __version__
from .ensemble import EnsembleRequest, Run, Spread, run_ensemble
from .scenario import Scenario
from .simulate import (
    COLUMNS,
    Event,
    SampleRow,
    SimulationError,
    Summary,
    iter_simulation,
    simulate,
)

# Vite dev server, Vite preview, the GitHub Pages demo, and the desktop app (app://bundle).
DEFAULT_ORIGINS = (
    "http://localhost:5173,http://localhost:4173,https://renoldthomas.github.io,app://bundle"
)
ALLOWED_ORIGINS = [
    o.strip() for o in os.environ.get("FLIGHTSIM_ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",")
]

app = FastAPI(
    title="Flight trajectory simulator",
    version=__version__,
    description="3-DOF point-mass simulation of generic vehicles. See docs/simulation.md.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class TrajectoryOut(BaseModel):
    """Same shape as the web app's flight-trajectory/v1 JSON files."""

    format: Literal["flight-trajectory/v1"] = "flight-trajectory/v1"
    name: str
    vehicle: str
    epoch: str
    height_reference: Literal["WGS84_ELLIPSOID"] = "WGS84_ELLIPSOID"
    columns: list[str]
    rows: list[list[float]]


class EventOut(BaseModel):
    name: str
    t_s: float
    alt_m: float


class SummaryOut(BaseModel):
    termination: Literal["impact", "max_time"]
    flight_time_s: float
    apogee_m: float | None
    apogee_time_s: float | None
    ground_range_m: float
    max_q_pa: float
    max_q_time_s: float
    max_mach: float
    burnout_time_s: float
    rail_exit_time_s: float | None
    rail_exit_speed_mps: float | None


class SimulationResponse(BaseModel):
    trajectory: TrajectoryOut
    events: list[EventOut]
    summary: SummaryOut


class FactorsOut(BaseModel):
    drag_scale: float
    thrust_scale: float
    wind_e_mps: float
    wind_n_mps: float


class EnsembleRunOut(BaseModel):
    index: int
    factors: FactorsOut
    summary: SummaryOut | None
    path: list[list[float]] = Field(description="[t_s, lat_deg, lon_deg, alt_m] rows")
    error: str | None


class SpreadOut(BaseModel):
    mean: float
    sd: float
    min: float
    p5: float
    p50: float
    p95: float
    max: float


class EnsembleResponse(BaseModel):
    name: str
    vehicle: str
    epoch: str
    nominal: EnsembleRunOut
    runs: list[EnsembleRunOut]
    spread: dict[str, SpreadOut | None]


class StreamRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scenario: Scenario = Scenario()
    realtime_factor: Annotated[
        float | None,
        Field(gt=0, le=1000, description="Pace output at this multiple of real time; null = ASAP"),
    ] = None
    batch_size: Annotated[int, Field(ge=1, le=1000)] = 20


def _epoch_iso(scenario: Scenario) -> str:
    return scenario.epoch.isoformat().replace("+00:00", "Z")


def _trajectory_header(scenario: Scenario) -> dict[str, Any]:
    return {
        "format": "flight-trajectory/v1",
        "name": scenario.vehicle.name,
        "vehicle": scenario.vehicle.kind,
        "epoch": _epoch_iso(scenario),
        "height_reference": "WGS84_ELLIPSOID",
        "columns": list(COLUMNS),
    }


def _summary_out(summary: Summary) -> SummaryOut:
    def finite(value: float) -> float | None:
        return None if math.isnan(value) else value

    return SummaryOut(
        termination=summary.termination,
        flight_time_s=summary.flight_time_s,
        apogee_m=finite(summary.apogee_m),
        apogee_time_s=finite(summary.apogee_time_s),
        ground_range_m=summary.ground_range_m,
        max_q_pa=summary.max_q_pa,
        max_q_time_s=summary.max_q_time_s,
        max_mach=summary.max_mach,
        burnout_time_s=summary.burnout_time_s,
        rail_exit_time_s=summary.rail_exit_time_s,
        rail_exit_speed_mps=summary.rail_exit_speed_mps,
    )


def _event_out(event: Event) -> EventOut:
    return EventOut(name=event.name, t_s=event.t_s, alt_m=event.alt_m)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.post("/simulate")
def simulate_endpoint(scenario: Scenario) -> SimulationResponse:
    """Run synchronously (FastAPI runs plain `def` endpoints in a worker thread)."""
    try:
        result = simulate(scenario)
    except SimulationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if result.summary is None:  # pragma: no cover - iter_simulation always ends with one
        raise HTTPException(status_code=500, detail="Simulation produced no summary")
    return SimulationResponse(
        trajectory=TrajectoryOut(
            **_trajectory_header(scenario), rows=[list(row) for row in result.rows]
        ),
        events=[_event_out(e) for e in result.events],
        summary=_summary_out(result.summary),
    )


def _run_out(run: Run) -> EnsembleRunOut:
    f = run.factors
    return EnsembleRunOut(
        index=run.index,
        factors=FactorsOut(
            drag_scale=f.drag_scale,
            thrust_scale=f.thrust_scale,
            wind_e_mps=f.wind_e_mps,
            wind_n_mps=f.wind_n_mps,
        ),
        summary=_summary_out(run.summary) if run.summary else None,
        path=run.path,
        error=run.error,
    )


def _spread_out(spread: Spread | None) -> SpreadOut | None:
    return SpreadOut(**vars(spread)) if spread else None


@app.post("/ensemble")
def ensemble_endpoint(request: EnsembleRequest) -> EnsembleResponse:
    """Run the nominal scenario and every perturbed run, synchronously, in a worker thread."""
    try:
        result = run_ensemble(request)
    except SimulationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    scenario = request.scenario
    return EnsembleResponse(
        name=scenario.vehicle.name,
        vehicle=scenario.vehicle.kind,
        epoch=_epoch_iso(scenario),
        nominal=_run_out(result.nominal),
        runs=[_run_out(r) for r in result.runs],
        spread={name: _spread_out(s) for name, s in result.spread.items()},
    )


@app.websocket("/stream")
async def stream(websocket: WebSocket) -> None:
    """Protocol (JSON messages):

    client -> {"scenario": {...}, "realtime_factor": 10, "batch_size": 20}
    server -> {"type": "header", "trajectory": {...without rows}}
              {"type": "samples", "rows": [[...], ...]}      (repeated)
              {"type": "event", "event": {...}}               (as they happen)
              {"type": "done", "summary": {...}}
           or {"type": "error", "errors": [...]} and the socket closes with code 1008.
    """
    await websocket.accept()
    try:
        request = StreamRequest.model_validate(await websocket.receive_json())
    except (ValidationError, ValueError) as error:
        errors = error.errors() if isinstance(error, ValidationError) else [{"msg": str(error)}]
        await websocket.send_json({"type": "error", "errors": _jsonable(errors)})
        await websocket.close(code=1008)
        return
    except WebSocketDisconnect:
        return

    scenario = request.scenario
    loop = asyncio.get_running_loop()
    started = loop.time()
    batch: list[list[float]] = []

    async def flush() -> None:
        if batch:
            await websocket.send_json({"type": "samples", "rows": list(batch)})
            batch.clear()

    try:
        await websocket.send_json({"type": "header", "trajectory": _trajectory_header(scenario)})
        for item in iter_simulation(scenario):
            if isinstance(item, SampleRow):
                batch.append(list(item.values))
                if request.realtime_factor is not None:
                    due = started + item.values[0] / request.realtime_factor
                    delay = due - loop.time()
                    if delay > 0:
                        await flush()
                        await asyncio.sleep(delay)
                if len(batch) >= request.batch_size:
                    await flush()
                    await asyncio.sleep(0)  # let other connections run
            elif isinstance(item, Event):
                await flush()
                await websocket.send_json({"type": "event", "event": _event_out(item).model_dump()})
            else:
                await flush()
                await websocket.send_json(
                    {"type": "done", "summary": _summary_out(item).model_dump()}
                )
        await websocket.close()
    except SimulationError as error:
        await websocket.send_json({"type": "error", "errors": [{"msg": str(error)}]})
        await websocket.close(code=1008)
    except WebSocketDisconnect:
        return


def _jsonable(errors: list[Any]) -> list[dict[str, Any]]:
    """Pydantic error dicts can hold exceptions in 'ctx'; keep only JSON-safe fields."""
    return [
        {"loc": list(e.get("loc", [])), "msg": str(e.get("msg", "")), "type": e.get("type", "")}
        for e in errors
    ]
