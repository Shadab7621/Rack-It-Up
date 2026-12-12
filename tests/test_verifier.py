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


def test_verifier_rejects_patch_that_deletes_the_database():
    before = analyze_hcl(RISKY_TF)
    sg_only = RISKY_TF.split('resource "aws_db_instance"')[0].replace("22", "443").replace("0.0.0.0/0", "10.0.0.0/16")
    verification, after = verify_tf_patch(before, sg_only)
    assert verification.findings_after == 0  # looks clean...
    assert verification.resources_removed == ["aws_db_instance.users"]
    assert verification.passed is False  # ...but the DB was deleted, so it is not a fix
    assert verification.resources_before == 2 and verification.resources_after == 1


def test_verifier_allows_deleting_an_unattached_eip():
    tf = 'resource "aws_eip" "unused" {\n  domain = "vpc"\n}\n'
    before = analyze_hcl(tf)
    assert [f.rule for f in before.findings] == ["unattached-eip"]
    verification, _ = verify_tf_patch(before, 'resource "aws_s3_bucket_public_access_block" "x" {\n}\n')
    assert verification.resources_removed == []
    assert verification.passed is True
