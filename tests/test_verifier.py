"""Unit tests for HCL parsing fallback and before/after verification proof."""

from engine.pipeline import analyze_hcl
from engine.verifier import verify_tf_patch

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

FIXED_TF = """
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


def test_verify_tf_patch_proves_findings_drop_to_zero():
    before = analyze_hcl(RISKY_TF)
    assert len(before.findings) >= 2
    assert before.verdict.decision == "block"

    verification, after = verify_tf_patch(before, FIXED_TF)
    assert verification.findings_before == len(before.findings)
    assert verification.findings_after == 0
    assert verification.passed is True
    assert after.verdict.decision == "allow"


def test_verify_tf_patch_reports_partial_fix_honestly():
    before = analyze_hcl(RISKY_TF)
    partial_tf = RISKY_TF.replace("publicly_accessible = true", "publicly_accessible = false")
    verification, after = verify_tf_patch(before, partial_tf)
    assert verification.findings_after > 0
    assert verification.passed is False
    assert after.verdict.decision == "block"
