"""Scenario inputs, validated with pydantic. Units are in every field name."""

from datetime import UTC, datetime
from itertools import pairwise
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Launch(_Strict):
    lat_deg: Annotated[float, Field(ge=-90, le=90)] = 37.8402
    lon_deg: Annotated[float, Field(ge=-180, le=180)] = -75.4788
    alt_m: Annotated[float, Field(ge=-500, le=9_000, description="Height above WGS84")] = 0.0
    elevation_deg: Annotated[float, Field(gt=0, le=90)] = 85.0
    azimuth_deg: Annotated[float, Field(ge=0, lt=360, description="Clockwise from north")] = 110.0
    rail_length_m: Annotated[float, Field(ge=0, le=100)] = 6.0


class ConstantDrag(_Strict):
    model: Literal["constant"] = "constant"
    cd: Annotated[float, Field(ge=0, le=5)] = 0.5


class MachTableDrag(_Strict):
    model: Literal["mach_table"] = "mach_table"
    table: Annotated[
        list[tuple[Annotated[float, Field(ge=0, le=30)], Annotated[float, Field(ge=0, le=5)]]],
        Field(min_length=2, max_length=100, description="[mach, cd] pairs, mach increasing"),
    ]

    @model_validator(mode="after")
    def _mach_increasing(self) -> "MachTableDrag":
        machs = [m for m, _ in self.table]
        if any(b <= a for a, b in pairwise(machs)):
            raise ValueError("Mach values in the drag table must be strictly increasing")
        return self


DEFAULT_MACH_TABLE: list[tuple[float, float]] = [
    (0.0, 0.45),
    (0.8, 0.45),
    (1.0, 0.70),
    (1.2, 0.75),
    (2.0, 0.55),
    (4.0, 0.40),
    (8.0, 0.35),
]


class Vehicle(_Strict):
    name: Annotated[str, Field(min_length=1, max_length=200)] = "Sounding rocket (simulated)"
    kind: Literal["sounding-rocket", "glider", "drone", "other"] = "sounding-rocket"
    dry_mass_kg: Annotated[float, Field(gt=0, le=10_000)] = 20.0
    propellant_mass_kg: Annotated[float, Field(gt=0, le=10_000)] = 35.0
    thrust_n: Annotated[float, Field(gt=0, le=500_000)] = 3_500.0
    burn_time_s: Annotated[float, Field(gt=0, le=300)] = 28.0
    reference_area_m2: Annotated[float, Field(gt=0, le=10)] = 0.0177
    drag: ConstantDrag | MachTableDrag = Field(
        default_factory=lambda: MachTableDrag(table=DEFAULT_MACH_TABLE), discriminator="model"
    )


class WindEnu(_Strict):
    """Constant wind, East/North/Up components in the launch-site frame (m/s)."""

    e: Annotated[float, Field(ge=-100, le=100)] = 0.0
    n: Annotated[float, Field(ge=-100, le=100)] = 0.0
    u: Annotated[float, Field(ge=-20, le=20)] = 0.0


class Environment(_Strict):
    atmosphere: Literal["isa", "vacuum"] = "isa"
    wind_mps: WindEnu = WindEnu()


class Numerics(_Strict):
    dt_s: Annotated[float, Field(ge=0.001, le=1.0)] = 0.02
    output_interval_s: Annotated[float, Field(ge=0.01, le=60)] = 0.5
    max_time_s: Annotated[float, Field(gt=0, le=3_600)] = 1_800.0

    @model_validator(mode="after")
    def _limits(self) -> "Numerics":
        if self.output_interval_s < self.dt_s:
            raise ValueError("output_interval_s must be at least dt_s")
        if self.max_time_s / self.dt_s > 2_000_000:
            raise ValueError("max_time_s / dt_s must be at most 2,000,000 steps")
        return self


class Scenario(_Strict):
    epoch: Annotated[datetime, Field(description="UTC time of launch (t = 0)")] = datetime(
        2026, 6, 1, 15, 0, tzinfo=UTC
    )
    launch: Launch = Launch()
    vehicle: Vehicle = Vehicle()
    environment: Environment = Environment()
    numerics: Numerics = Numerics()

    @field_validator("epoch")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        """Times without a zone are taken as UTC; others are converted to UTC."""
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
