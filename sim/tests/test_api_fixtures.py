"""The web app's MSW mocks replay recorded responses; they must match what the API sends now."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from json_compare import same
from record_api_fixtures import OUT, record

RECORDED = record()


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
