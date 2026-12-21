# flightsim

3-DOF point-mass simulator for generic flight vehicles, served over HTTP and WebSocket.
Model, verification, and API: [docs/simulation.md](../docs/simulation.md).

```bash
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/uvicorn flightsim.api:app --reload --port 8000
.venv/bin/pytest
```
