"""Record real API responses for the web app's mocked-network (MSW) tests.

    .venv/bin/python scripts/record_api_fixtures.py

writes ../test-vectors/api/*.json. tests/test_api_fixtures.py fails when the API's output no
longer matches these files, so the web app's mocks cannot silently drift from the service.
"""

import json
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from flightsim.api import app

OUT = Path(__file__).resolve().parents[2] / "test-vectors" / "api"
# Coarse output keeps the files small; everything else is the default scenario.
SCENARIO: dict[str, Any] = {"numerics": {"output_interval_s": 5}}
STREAM_REQUEST: dict[str, Any] = {"scenario": SCENARIO, "batch_size": 10}


def record() -> dict[str, Any]:
    client = TestClient(app)
    messages: list[Any] = []
    with client.websocket_connect("/stream") as ws:
        ws.send_json(STREAM_REQUEST)
        while True:
            message = ws.receive_json()
            messages.append(message)
            if message["type"] in ("done", "error"):
                break
    return {
        "health.json": client.get("/health").json(),
        "simulate-request.json": SCENARIO,
        "simulate-response.json": client.post("/simulate", json=SCENARIO).json(),
        "simulate-422-field.json": client.post(
            "/simulate", json={"launch": {"elevation_deg": 120}}
        ).json(),
        "simulate-422-cannot-fly.json": client.post(
            "/simulate", json={"vehicle": {"thrust_n": 100}}
        ).json(),
        "stream-request.json": STREAM_REQUEST,
        "stream-messages.json": messages,
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, value in record().items():
        (OUT / name).write_text(json.dumps(value, indent=1) + "\n")
        print(f"wrote {OUT / name}")


if __name__ == "__main__":
    main()
