"""Blind spots found by an external review (tests/fixtures/evasive/evasive_blindspots.tf)."""
from pathlib import Path

from engine.pipeline import analyze_hcl

FIX = Path("tests/fixtures/evasive/evasive_blindspots.tf")


def _rules(tf: str) -> list[tuple[str, tuple]]:
    return [(f.rule, tuple(f.resources)) for f in analyze_hcl(tf).findings]


def test_v5_ingress_rule_open_ssh_and_rdp():
    r = _rules(FIX.read_text())
    assert ("open-sensitive-port", ("aws_vpc_security_group_ingress_rule.open_ssh",)) in r
    assert ("open-sensitive-port", ("aws_vpc_security_group_ingress_rule.open_rdp",)) in r


def test_legacy_rule_and_all_traffic():
    tf = '''
resource "aws_security_group" "s" { name = "s" }
resource "aws_security_group_rule" "ssh" {
  type = "ingress"
  security_group_id = aws_security_group.s.id
  cidr_blocks = ["0.0.0.0/0"]
  from_port = 22
  to_port = 22
  protocol = "tcp"
}
resource "aws_vpc_security_group_ingress_rule" "all" {
  security_group_id = aws_security_group.s.id
  cidr_ipv4 = "0.0.0.0/0"
  ip_protocol = "-1"
}
'''
    r = _rules(tf)
    assert ("open-sensitive-port", ("aws_security_group_rule.ssh",)) in r
    assert ("open-all-ports", ("aws_vpc_security_group_ingress_rule.all",)) in r


def test_private_rule_not_flagged():
    tf = '''
resource "aws_security_group" "s" { name = "s" }
resource "aws_vpc_security_group_ingress_rule" "ok" {
  security_group_id = aws_security_group.s.id
  cidr_ipv4 = "10.0.0.0/8"
  from_port = 22
  to_port = 22
  ip_protocol = "tcp"
}
resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.s.id
  cidr_ipv4 = "0.0.0.0/0"
  from_port = 443
  to_port = 443
  ip_protocol = "tcp"
}
'''
    assert _rules(tf) == []


def test_public_trust_and_service_wildcards():
    r = _rules(FIX.read_text())
    assert ("iam-public-trust", ("aws_iam_role.cross_account_admin",)) in r
    assert ("iam-service-wildcard", ("aws_iam_role_policy.service_wildcards",)) in r


def test_scoped_trust_and_policy_not_flagged():
    tf = '''
resource "aws_iam_role" "r" {
  name = "r"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { AWS = "arn:aws:iam::123456789012:root" }, Action = "sts:AssumeRole" }]
  })
}
resource "aws_iam_role_policy" "p" {
  name = "p"
  role = aws_iam_role.r.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["s3:*"], Resource = "arn:aws:s3:::my-bucket/*" }]
  })
}
'''
    assert _rules(tf) == []
