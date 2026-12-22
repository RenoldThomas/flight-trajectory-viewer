"""Record reference values for the web app's derived flight quantities (dashboard, M7).

    .venv/bin/python scripts/record_flight_vectors.py

writes ../test-vectors/flight.json: the atmosphere model at a range of altitudes, and one
default-scenario run (0.5 s output, still air) with the simulator's own Mach, dynamic
pressure and specific force. The web app ports the atmosphere and derives the rest from
position and velocity; its tests compare against this file. tests/test_flight_vectors.py
fails when the file no longer matches the simulator.
"""

import json
from pathlib import Path
from typing import Any

from flightsim.atmosphere import isa
from flightsim.scenario import Scenario
from flightsim.simulate import COLUMNS, simulate

OUT = Path(__file__).resolve().parents[2] / "test-vectors" / "flight.json"
ALTITUDES_M = [
    -1_000, 0, 1_000, 5_000, 11_000, 11_019, 15_000, 20_000, 25_000, 32_000, 40_000,
    47_000, 51_000, 60_000, 71_000, 80_000, 84_852, 86_000, 90_000, 100_000, 120_000,
    150_000, 200_000,
]  # fmt: skip


def record() -> dict[str, Any]:
    result = simulate(Scenario())
    assert result.summary is not None
    return {
        "atmosphere": [
            {
                "alt_m": alt,
                "temperature_k": s.temperature_k,
                "pressure_pa": s.pressure_pa,
                "density_kg_m3": s.density_kg_m3,
                "speed_of_sound_mps": s.speed_of_sound_mps,
            }
            for alt in ALTITUDES_M
            for s in [isa(alt)]
        ],
        "run": {
            "columns": list(COLUMNS),
            "rows": [list(row) for row in result.rows],
            "events": [{"name": e.name, "t_s": e.t_s, "alt_m": e.alt_m} for e in result.events],
        },
    }


def main() -> None:
    OUT.write_text(json.dumps(record(), separators=(",", ":")) + "\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
