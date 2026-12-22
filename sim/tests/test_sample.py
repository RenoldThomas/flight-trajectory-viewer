"""The web app's bundled sounding-rocket sample must match what the simulator computes now."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from record_sample import OUT, render


def test_sounding_rocket_sample_is_current() -> None:
    assert OUT.exists(), f"missing {OUT}; run scripts/record_sample.py"
    assert OUT.read_text() == render(), "sounding-rocket.json is stale; rerun the script"
