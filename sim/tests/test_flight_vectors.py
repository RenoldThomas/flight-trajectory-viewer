"""test-vectors/flight.json must match what the simulator computes now."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from json_compare import same
from record_flight_vectors import OUT, record


def test_flight_vectors_are_current() -> None:
    assert OUT.exists(), f"missing {OUT}; run scripts/record_flight_vectors.py"
    difference = same(json.loads(OUT.read_text()), record())
    assert difference is None, f"flight.json differs at {difference}; rerun the script"
