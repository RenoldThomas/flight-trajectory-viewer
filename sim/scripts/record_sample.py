"""Write the web app's bundled sounding-rocket sample from the simulator.

    .venv/bin/python scripts/record_sample.py

writes ../src/trajectory/samples/sounding-rocket.json: the default scenario with 1 s output,
in the app's flight-trajectory/v1 format. Only position and velocity are kept: the app derives
Mach, dynamic pressure and acceleration itself (docs/dashboard.md). tests/test_sample.py fails
when the file no longer matches the simulator.
"""

import json
from pathlib import Path

from flightsim.scenario import Numerics, Scenario
from flightsim.simulate import COLUMNS, simulate

SAMPLES = Path(__file__).resolve().parents[2] / "src" / "trajectory" / "samples"
OUT = SAMPLES / "sounding-rocket.json"
SCENARIO = Scenario(numerics=Numerics(output_interval_s=1.0))
DIGITS = {"t_s": 3, "lat_deg": 7, "lon_deg": 7, "alt_m": 2, "ve_mps": 3, "vn_mps": 3, "vu_mps": 3}
KEPT = len(DIGITS)
assert tuple(DIGITS) == COLUMNS[:KEPT]


def render() -> str:
    result = simulate(SCENARIO)
    header = {
        "format": "flight-trajectory/v1",
        "name": SCENARIO.vehicle.name,
        "vehicle": SCENARIO.vehicle.kind,
        "epoch": SCENARIO.epoch.isoformat().replace("+00:00", "Z"),
        "height_reference": "WGS84_ELLIPSOID",
        "columns": list(DIGITS),
    }
    rows = [
        [round(v, digits) + 0.0 for digits, v in zip(DIGITS.values(), row[:KEPT], strict=True)]
        for row in result.rows
    ]
    head = json.dumps(header, indent=2).removesuffix("\n}").removesuffix("}")
    body = ",\n".join(f"    {json.dumps(row)}" for row in rows)
    return f'{head.rstrip()},\n  "rows": [\n{body}\n  ]\n}}\n'


def main() -> None:
    OUT.write_text(render())
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
