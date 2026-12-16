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
    Statement = [{
      Effect = "Allow"
      Principal = { AWS = "arn:aws:iam::123456789012:root" }
      Action = "sts:AssumeRole"
      Condition = { StringEquals = { "sts:ExternalId" = "abc123" } }
    }]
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


def test_aurora_cluster_and_instance():
    r = _rules(FIX.read_text())
    assert ("unencrypted-rds", ("aws_rds_cluster.ledger_aurora",)) in r
    assert ("rds-no-backups", ("aws_rds_cluster.ledger_aurora",)) in r
    assert ("public-db", ("aws_rds_cluster_instance.ledger_nodes",)) in r


def test_dynamodb_pitr_not_encryption():
    tf = 'resource "aws_dynamodb_table" "t" {\n  name = "t"\n  hash_key = "id"\n}\n'
    assert _rules(tf) == [("dynamodb-no-pitr", ("aws_dynamodb_table.t",))]
    ok = tf.replace('hash_key = "id"', 'hash_key = "id"\n  point_in_time_recovery {\n    enabled = true\n  }')
    assert _rules(ok) == []


def test_private_encrypted_aurora_clean():
    tf = '''
resource "aws_rds_cluster" "c" {
  cluster_identifier = "c"
  engine = "aurora-postgresql"
  storage_encrypted = true
  backup_retention_period = 7
}
resource "aws_rds_cluster_instance" "i" {
  cluster_identifier = aws_rds_cluster.c.id
  instance_class = "db.t3.medium"
  engine = "aurora-postgresql"
}
'''
    assert _rules(tf) == []


def test_secret_in_locals_and_connection_url():
    r = _rules(FIX.read_text())
    assert ("hardcoded-secret-attr", ("aws_rds_cluster.ledger_aurora",)) in r
    assert ("hardcoded-credential-url", ("aws_lambda_function.checkout",)) in r


def test_references_and_plain_urls_not_flagged():
    tf = '''
locals {
  name = "app"
}
variable "pw" {}
resource "aws_rds_cluster" "c" {
  cluster_identifier = local.name
  master_password = var.pw
  storage_encrypted = true
  backup_retention_period = 7
}
resource "aws_lambda_function" "f" {
  function_name = "f"
  role = "arn:aws:iam::123456789012:role/x"
  handler = "h"
  runtime = "python3.12"
  filename = "f.zip"
  environment {
    variables = {
      DB_HOST = "postgresql://db.internal:5432/app"
      DB_SECRET_ARN = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:db"
      DATABASE_URI = "postgresql://app:${var.pw}@db.internal:5432/app"
    }
  }
}
'''
    assert _rules(tf) == []


def test_node_group_and_aurora_cost():
    r = analyze_hcl(FIX.read_text())
    rules = {f.rule for f in r.findings}
    assert {"oversized-node-group", "oversized-rds"} <= rules
    # 10 x m5.4xlarge (~INR 4.8L) + 2 x db.r5.4xlarge (~INR 2.9L) at expected size
    assert 700_000 < r.cost.monthly_expected < 850_000
    assert r.cost.monthly_high > r.cost.monthly_expected > r.cost.monthly_low


def test_whole_fixture_blocks_with_all_six_areas():
    r = analyze_hcl(FIX.read_text())
    assert r.verdict.decision == "block" and r.verdict.risk_score >= 90
    rules = {f.rule for f in r.findings}
    assert {"open-sensitive-port", "iam-public-trust", "iam-service-wildcard", "unencrypted-rds",
            "public-db", "hardcoded-secret-attr", "hardcoded-credential-url", "dynamodb-no-pitr",
            "oversized-node-group"} <= rules
