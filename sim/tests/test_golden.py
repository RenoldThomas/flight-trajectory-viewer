"""Golden-file regression: the default scenario must keep producing the same trajectory.

If a change is intentional, regenerate with:  python tests/test_golden.py --update
and explain the difference in the commit message.
"""

import json
import sys
from pathlib import Path
from typing import Any

import pytest

from flightsim.scenario import Scenario
from flightsim.simulate import simulate

GOLDEN = Path(__file__).parent / "golden" / "default_scenario.json"
EVERY_NTH_ROW = 10


def snapshot() -> dict[str, Any]:
    result = simulate(Scenario())
    assert result.summary is not None
    return {
        "rows": [list(r) for r in result.rows[::EVERY_NTH_ROW]] + [list(result.rows[-1])],
        "events": [[e.name, e.t_s, e.alt_m] for e in result.events],
        "summary": vars(result.summary),
    }


def test_default_scenario_matches_golden_file() -> None:
    expected = json.loads(GOLDEN.read_text())
    actual = json.loads(json.dumps(snapshot()))
    assert len(actual["rows"]) == len(expected["rows"])
    for got, want in zip(actual["rows"], expected["rows"], strict=True):
        assert got == pytest.approx(want, rel=1e-9, abs=1e-6)
    for got, want in zip(actual["events"], expected["events"], strict=True):
        assert got[0] == want[0]
        assert got[1:] == pytest.approx(want[1:], rel=1e-9, abs=1e-6)
    for key, want in expected["summary"].items():
        got = actual["summary"][key]
        assert got == (pytest.approx(want, rel=1e-9, abs=1e-6) if isinstance(want, float) else want)


if __name__ == "__main__" and "--update" in sys.argv:
    GOLDEN.parent.mkdir(exist_ok=True)
    GOLDEN.write_text(json.dumps(snapshot(), indent=1) + "\n")
    print(f"Wrote {GOLDEN}")
