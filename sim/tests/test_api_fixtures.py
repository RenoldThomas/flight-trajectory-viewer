"""The web app's MSW mocks replay recorded responses; they must match what the API sends now."""

import json
import math
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from record_api_fixtures import OUT, record

RECORDED = record()

# Floats are compared, not matched bit for bit: libm differs between macOS and Linux in the
# last digit (e.g. flight time 356.78550205201805 vs 356.78550205201486), and the fixtures
# are recorded on a developer machine but checked in CI.
REL_TOL = 1e-12


def same(a: object, b: object, where: str = "$") -> str | None:
    """Return where a and b first differ, or None when they match."""
    if isinstance(a, float) or isinstance(b, float):
        ok = isinstance(a, int | float) and isinstance(b, int | float)
        if ok and math.isclose(a, b, rel_tol=REL_TOL, abs_tol=1e-9):
            return None
        return f"{where}: {a!r} != {b!r}"
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            return f"{where}: keys {sorted(a)} != {sorted(b)}"
        return next((d for k in a if (d := same(a[k], b[k], f"{where}.{k}"))), None)
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return f"{where}: length {len(a)} != {len(b)}"
        return next(
            (
                d
                for i, (x, y) in enumerate(zip(a, b, strict=True))
                if (d := same(x, y, f"{where}[{i}]"))
            ),
            None,
        )
    return None if a == b and type(a) is type(b) else f"{where}: {a!r} != {b!r}"


def test_same_allows_last_digit_float_noise_only() -> None:
    assert same({"t": [356.78550205201805]}, {"t": [356.78550205201486]}) is None
    assert same({"t": [356.785]}, {"t": [356.786]}) == "$.t[0]: 356.785 != 356.786"
    assert same({"n": "impact"}, {"n": "apogee"}) is not None
    assert same([1, 2], [1, 2, 3]) == "$: length 2 != 3"
    assert same(True, 1) is not None


@pytest.mark.parametrize("name", sorted(RECORDED))
def test_recorded_fixture_is_current(name: str) -> None:
    path = OUT / name
    assert path.exists(), f"missing {path}; run scripts/record_api_fixtures.py"
    difference = same(json.loads(path.read_text()), RECORDED[name])
    assert difference is None, (
        f"{name} differs at {difference}; rerun scripts/record_api_fixtures.py, review the diff"
    )
