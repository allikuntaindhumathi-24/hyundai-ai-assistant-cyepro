"""Tests for the /health endpoint."""

from fastapi.testclient import TestClient


def test_health_check_returns_ok(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"] == "ok"
    assert payload["service"] == "Hyundai Copilot API"
    assert payload["version"] == "1.0.0"
    assert "timestamp" in payload
