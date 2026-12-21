"""Coordinate conversions, checked against the shared CesiumJS-generated test vectors."""

import json
import random
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from flightsim.constants import MEAN_EARTH_RADIUS
from flightsim.frames import (
    ecef_to_enu,
    ecef_to_geodetic,
    enu_basis,
    geodetic_to_ecef,
    great_circle_distance,
)

VECTORS: dict[str, Any] = json.loads(
    (Path(__file__).parents[2] / "test-vectors" / "coordinates.json").read_text()
)


@pytest.mark.parametrize("case", VECTORS["geodetic_ecef"], ids=lambda c: c["name"])
def test_geodetic_to_ecef_matches_shared_vectors(case: dict[str, Any]) -> None:
    ecef = geodetic_to_ecef(case["lat"], case["lon"], case["height"])
    assert np.linalg.norm(ecef - np.array(case["ecef"])) < 1e-6


@pytest.mark.parametrize("case", VECTORS["geodetic_ecef"], ids=lambda c: c["name"])
def test_ecef_to_geodetic_matches_shared_vectors(case: dict[str, Any]) -> None:
    lat, lon, height = ecef_to_geodetic(*case["ecef"])
    assert lat == pytest.approx(case["lat"], abs=1e-9)
    assert height == pytest.approx(case["height"], abs=1e-6)
    if abs(case["lat"]) < 90:  # longitude is undefined at the poles
        assert lon == pytest.approx(case["lon"], abs=1e-9) or abs(abs(lon) - 180) < 1e-9


@pytest.mark.parametrize("case", VECTORS["enu"], ids=lambda c: str(c["reference"]))
def test_ecef_to_enu_matches_shared_vectors(case: dict[str, Any]) -> None:
    ref, point = case["reference"], case["point"]
    enu = ecef_to_enu(
        geodetic_to_ecef(point["lat"], point["lon"], point["height"]),
        ref["lat"],
        ref["lon"],
        ref["height"],
    )
    assert np.linalg.norm(enu - np.array(case["enu"])) < 1e-6


def test_round_trip_is_sub_millimetre() -> None:
    rng = random.Random(42)
    worst = 0.0
    for _ in range(5_000):
        lat = np.degrees(np.arcsin(rng.uniform(-1, 1)))
        lon = rng.uniform(-180, 180)
        height = rng.uniform(-1_000, 2_000_000)
        ecef = geodetic_to_ecef(lat, lon, height)
        back = geodetic_to_ecef(*ecef_to_geodetic(*ecef))
        worst = max(worst, float(np.linalg.norm(back - ecef)))
    assert worst < 1e-3


def test_enu_basis_is_orthonormal() -> None:
    basis = enu_basis(37.84, -75.48)
    assert np.allclose(basis @ basis.T, np.eye(3), atol=1e-15)
    assert np.allclose(np.cross(basis[0], basis[1]), basis[2], atol=1e-15)


def test_great_circle_quarter_meridian() -> None:
    assert great_circle_distance(0, 0, 90, 0) == pytest.approx(MEAN_EARTH_RADIUS * np.pi / 2)
