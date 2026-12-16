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
