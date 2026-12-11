"""Unit tests for minimum_edge_cut choke-point analysis and Preflight MCP tools."""

import json
from pathlib import Path

from engine.mcp_server import analyze_terraform, verify_fix
from engine.pipeline import analyze_plan

FIXTURES = Path(__file__).parent / "fixtures"

RISKY_TF = """
resource "aws_db_instance" "users" {
  identifier          = "users-db"
  instance_class      = "db.t3.micro"
  publicly_accessible = true
  storage_encrypted   = false
}
"""

SAFE_TF = """
resource "aws_db_instance" "users" {
  identifier          = "users-db"
  instance_class      = "db.t3.micro"
  publicly_accessible = false
  storage_encrypted   = true
}
"""


def test_choke_points_and_blast_radius_computed_for_attack_path():
    bad_plan = json.loads((FIXTURES / "attack_path.plan.json").read_text(encoding="utf-8"))
    res = analyze_plan(bad_plan)
    assert res.graph.blast_radius >= 4
    assert len(res.graph.choke_points) >= 1

    safe_plan = json.loads((FIXTURES / "safe_app.plan.json").read_text(encoding="utf-8"))
    safe_res = analyze_plan(safe_plan)
    assert safe_res.graph.blast_radius == 0
    assert safe_res.graph.choke_points == []


def test_mcp_analyze_terraform_and_verify_fix():
    analysis = analyze_terraform(RISKY_TF)
    assert analysis["verdict"]["decision"] == "block"
    assert analysis["graph"]["choke_points"] == ["internet -> aws_db_instance.users"]
    assert analysis["graph"]["blast_radius"] == 1

    verified = verify_fix(RISKY_TF, SAFE_TF)
    assert verified["passed"] is True
    assert verified["findings_after"] == 0
    assert verified["decision_after"] == "allow"
