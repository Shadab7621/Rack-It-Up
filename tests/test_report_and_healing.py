"""Unit tests for PR Markdown/Mermaid report and multi-round self-healing fix loop."""

from unittest.mock import patch

from engine.pipeline import run_preflight
from engine.report import render_pr_comment
from engine.schema import AIExplanation

RISKY_TF = """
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

PARTIAL_TF = RISKY_TF.replace("publicly_accessible = true", "publicly_accessible = false")

FIXED_TF = PARTIAL_TF.replace("22", "443").replace('["0.0.0.0/0"]', '["10.0.0.0/16"]').replace(
    "storage_encrypted   = false", "storage_encrypted   = true"
)


def test_self_healing_loop_converges_to_zero_findings():
    responses = [
        AIExplanation(explanation="Initial fix.", patch_tf=PARTIAL_TF),
        AIExplanation(explanation="Second pass.", patch_tf=FIXED_TF),
    ]

    with patch("engine.explain.explain_findings", side_effect=responses) as mock_explain:
        res = run_preflight(tf_text=RISKY_TF, with_ai=True, max_fix_rounds=2)

    assert mock_explain.call_count == 2
    assert res.verification is not None
    assert res.verification.findings_before >= 2
    assert res.verification.findings_after == 0
    assert res.verification.passed is True
    assert res.ai is not None
    assert res.ai.explanation == "Initial fix."
    assert res.ai.patch_tf == FIXED_TF

    md = render_pr_comment(res, dashboard_url="https://preflight.onrender.com/runs/123")
    assert "```mermaid" in md
    assert "VERIFIED FIX (0 remaining risks)" in md
    assert "<details>" in md
    assert "https://preflight.onrender.com/runs/123" in md
