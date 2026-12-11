"""Integration tests for the FastAPI backend and SQLAlchemy persistence."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api import db
from api.main import app
from engine.schema import PreflightResult

FIXTURES = Path(__file__).parent / "fixtures"
DEMOS = FIXTURES / "demos"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """Create a FastAPI TestClient backed by an isolated temporary SQLite database."""
    db_file = tmp_path / "test_preflight.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    db.configure_engine(f"sqlite:///{db_file.as_posix()}")
    db.init_db()
    with TestClient(app) as test_client:
        yield test_client
    db.configure_engine("sqlite:///./preflight.db")


def test_health_endpoint(client: TestClient):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_normalize_database_url():
    assert db.normalize_database_url(None) == db.DEFAULT_SQLITE_URL
    assert db.normalize_database_url("postgres://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"
    assert db.normalize_database_url("postgresql://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"
    assert db.normalize_database_url("postgresql+psycopg://u:p@host/db") == "postgresql+psycopg://u:p@host/db"


def test_analyze_plan_persists_and_matches_action_contract(client: TestClient):
    plan_data = json.loads((FIXTURES / "attack_path.plan.json").read_text(encoding="utf-8"))
    resp = client.post(
        "/analyze",
        json={
            "plan": plan_data,
            "pr": {"repo": "org/preflight-demo", "number": 42, "sha": "abc1234"},
            "with_ai": False,
        },
    )
    assert resp.status_code == 200
    body = resp.json()

    # Must validate cleanly against PreflightResult (as action/post_pr_comment.py does)
    parsed = PreflightResult.model_validate(body)
    assert parsed.verdict.decision == "block"
    assert body["markdown_report"]
    assert "BLOCKED" in body["markdown_report"]

    # Edges must serialize with `"from"` alias per Section 6 contract
    assert any("from" in edge for edge in body["graph"]["edges"])

    # Verify persistence via GET /runs and GET /runs/{run_id}
    runs_resp = client.get("/runs")
    assert runs_resp.status_code == 200
    runs_body = runs_resp.json()
    assert runs_body["count"] == 1
    assert runs_body["runs"][0]["run_id"] == parsed.run_id
    assert runs_body["runs"][0]["pr"]["number"] == 42

    detail_resp = client.get(f"/runs/{parsed.run_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["run_id"] == parsed.run_id
    assert detail["verdict"]["decision"] == "block"
    assert "markdown_report" not in detail  # Pure Section 6 contract

    report_resp = client.get(f"/runs/{parsed.run_id}/report")
    assert report_resp.status_code == 200
    assert "BLOCKED" in report_resp.json()["markdown_report"]


def test_analyze_demo1_with_cached_ai_and_verified_graph(client: TestClient):
    tf_text = (DEMOS / "demo1_attack_path.tf").read_text(encoding="utf-8")
    cfg_yaml = (DEMOS / "preflight.yml").read_text(encoding="utf-8")

    resp = client.post(
        "/analyze",
        json={
            "tf_text": tf_text,
            "config_yaml": cfg_yaml,
            "pr": {"repo": "org/preflight-demo", "number": 101, "sha": "demo1"},
            "with_ai": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["verdict"]["decision"] == "block"
    assert body["ai"]["patch_tf"]
    assert body["verification"] is not None
    assert body["verification"]["findings_before"] >= 1

    verified_resp = client.get(f"/runs/{body['run_id']}/verified")
    assert verified_resp.status_code == 200
    verified = verified_resp.json()
    assert verified["run_id"] == body["run_id"]
    assert verified["verdict"]["risk_score"] <= body["verdict"]["risk_score"]


def test_analyze_with_verified_zero_risk_fix(client: TestClient, monkeypatch):
    from engine.schema import AIExplanation

    risky_tf = """
resource "aws_security_group" "web" {
  name = "web-sg"
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "aws_db_instance" "users" {
  identifier          = "users-db"
  instance_class      = "db.t3.micro"
  publicly_accessible = true
  storage_encrypted   = false
}
"""
    fixed_tf = """
resource "aws_security_group" "web" {
  name = "web-sg"
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/16"]
  }
}
resource "aws_db_instance" "users" {
  identifier          = "users-db"
  instance_class      = "db.t3.micro"
  publicly_accessible = false
  storage_encrypted   = true
}
"""
    monkeypatch.setattr(
        "engine.explain.explain_findings",
        lambda findings, tf_text="", model="": AIExplanation(
            explanation="Closed public SSH and disabled public DB access.",
            patch_tf=fixed_tf,
        ),
    )

    resp = client.post("/analyze", json={"tf_text": risky_tf, "with_ai": True})
    assert resp.status_code == 200
    body = resp.json()
    assert body["verdict"]["decision"] == "block"
    assert body["verification"]["passed"] is True
    assert body["verification"]["findings_after"] == 0

    verified_resp = client.get(f"/runs/{body['run_id']}/verified")
    assert verified_resp.status_code == 200
    verified = verified_resp.json()
    assert verified["verdict"]["decision"] == "allow"
    assert verified["findings"] == []


def test_analyze_safe_plan_allows(client: TestClient):
    plan_data = json.loads((FIXTURES / "safe_app.plan.json").read_text(encoding="utf-8"))
    resp = client.post("/analyze", json={"plan": plan_data, "with_ai": False})
    assert resp.status_code == 200
    body = resp.json()
    assert body["verdict"]["decision"] == "allow"
    assert body["findings"] == []

    verified_resp = client.get(f"/runs/{body['run_id']}/verified")
    assert verified_resp.status_code == 200
    assert verified_resp.json()["verdict"]["decision"] == "allow"


def test_analyze_requires_plan_or_tf_text(client: TestClient):
    resp = client.post("/analyze", json={"tf_text": "   "})
    assert resp.status_code == 422


def test_missing_run_returns_404(client: TestClient):
    assert client.get("/runs/does-not-exist").status_code == 404
    assert client.get("/runs/does-not-exist/verified").status_code == 404
    assert client.get("/runs/does-not-exist/report").status_code == 404


def test_demos_endpoint_lists_three_demos(client: TestClient):
    resp = client.get("/demos")
    assert resp.status_code == 200
    demos = resp.json()["demos"]
    assert len(demos) == 3
    assert [d["id"] for d in demos] == [
        "demo1-attack-path",
        "demo2-cost-trap",
        "demo3-ai-generated",
    ]
