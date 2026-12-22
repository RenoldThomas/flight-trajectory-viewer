"""The web app's MSW mocks replay recorded responses; they must match what the API sends now."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from record_api_fixtures import OUT, record

RECORDED = record()


@pytest.mark.parametrize("name", sorted(RECORDED))
def test_recorded_fixture_is_current(name: str) -> None:
    path = OUT / name
    assert path.exists(), f"missing {path}; run scripts/record_api_fixtures.py"
    assert json.loads(path.read_text()) == RECORDED[name], (
        f"{name} is out of date; run scripts/record_api_fixtures.py and review the diff"
    )
