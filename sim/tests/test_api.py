"""HTTP and WebSocket API, through FastAPI's TestClient (no network)."""

import time
from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from flightsim import __version__
from flightsim.api import app
from flightsim.simulate import COLUMNS

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}


def test_simulate_returns_a_trajectory_file_the_web_app_can_load() -> None:
    response = client.post("/simulate", json={})
    assert response.status_code == 200
    body = response.json()
    trajectory = body["trajectory"]
    assert trajectory["format"] == "flight-trajectory/v1"
    assert trajectory["height_reference"] == "WGS84_ELLIPSOID"
    assert trajectory["epoch"] == "2026-06-01T15:00:00Z"
    assert trajectory["columns"] == list(COLUMNS)
    assert len(trajectory["rows"]) > 100
    assert [e["name"] for e in body["events"]][-1] == "impact"
    assert body["summary"]["termination"] == "impact"


def test_simulate_rejects_invalid_parameters() -> None:
    response = client.post("/simulate", json={"launch": {"elevation_deg": 120}})
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "launch", "elevation_deg"]


def test_simulate_rejects_unknown_fields() -> None:
    response = client.post("/simulate", json={"vehicle": {"warhead_kg": 1}})
    assert response.status_code == 422


def test_simulate_reports_vehicles_that_cannot_fly() -> None:
    response = client.post("/simulate", json={"vehicle": {"thrust_n": 100}})
    assert response.status_code == 422
    assert "never left the launch rail" in response.json()["detail"]


def test_cors_allows_the_dev_server_and_the_demo_site_only() -> None:
    for origin in ("http://localhost:5173", "https://renoldthomas.github.io", "app://bundle"):
        preflight = client.options(
            "/simulate",
            headers={"Origin": origin, "Access-Control-Request-Method": "POST"},
        )
        assert preflight.headers["access-control-allow-origin"] == origin
    blocked = client.get("/health", headers={"Origin": "https://example.com"})
    assert "access-control-allow-origin" not in blocked.headers


def collect(messages: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [m for m in messages if m["type"] == kind]


def stream(request: dict[str, Any]) -> list[dict[str, Any]]:
    messages: list[dict[str, Any]] = []
    with client.websocket_connect("/stream") as ws:
        ws.send_json(request)
        while True:
            message = ws.receive_json()
            messages.append(message)
            if message["type"] in ("done", "error"):
                break
    return messages


def test_stream_sends_header_samples_events_and_summary() -> None:
    messages = stream({"batch_size": 50})
    assert messages[0]["type"] == "header"
    assert messages[0]["trajectory"]["columns"] == list(COLUMNS)
    assert messages[-1]["type"] == "done"

    rows = [row for m in collect(messages, "samples") for row in m["rows"]]
    full = client.post("/simulate", json={}).json()
    assert rows == full["trajectory"]["rows"]
    streamed_events = [m["event"]["name"] for m in collect(messages, "event")]
    assert streamed_events == ["rail_exit", "burnout", "apogee", "impact"]
    assert all(len(m["rows"]) <= 50 for m in collect(messages, "samples"))


def test_stream_paces_output_in_real_time_when_asked() -> None:
    started = time.monotonic()
    messages = stream({"realtime_factor": 1000})
    elapsed = time.monotonic() - started
    flight_time = messages[-1]["summary"]["flight_time_s"]
    assert elapsed >= flight_time / 1000 * 0.9


def test_stream_rejects_invalid_requests() -> None:
    with client.websocket_connect("/stream") as ws:
        ws.send_json({"scenario": {"launch": {"lat_deg": 100}}})
        message = ws.receive_json()
        assert message["type"] == "error"
        assert message["errors"][0]["loc"] == ["scenario", "launch", "lat_deg"]
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 1008
