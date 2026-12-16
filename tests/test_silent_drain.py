"""Second wave of blind spots: external trust, privilege escalation, fleets, data services, hidden secrets."""

from pathlib import Path

from engine.pipeline import analyze_hcl

FIX = Path(__file__).parent / "fixtures" / "evasive" / "silent_drain_blindspots.tf"


def _rules(tf: str) -> set[tuple[str, tuple[str, ...]]]:
    return {(f.rule, tuple(f.resources)) for f in analyze_hcl(tf).findings}


def _names(tf: str) -> set[str]:
    return {f.rule for f in analyze_hcl(tf).findings}


def test_silent_drain_file_is_blocked():
    r = analyze_hcl(FIX.read_text())
    assert r.verdict.decision == "block"
    assert r.verdict.risk_score >= 90
    found = {(f.rule, tuple(f.resources)) for f in r.findings}
    assert ("iam-external-trust", ("aws_iam_role.vendor_sync",)) in found
    assert ("iam-privilege-escalation", ("aws_iam_role_policy.silent_privesc",)) in found
    assert ("broad-secrets-access", ("aws_iam_role_policy.silent_privesc",)) in found
    assert ("imdsv1-enabled", ("aws_launch_template.worker_lt",)) in found
    assert ("unencrypted-ebs", ("aws_launch_template.worker_lt",)) in found
    assert ("oversized-fleet", ("aws_autoscaling_group.worker_fleet",)) in found
    assert ("public-redshift", ("aws_redshift_cluster.warehouse",)) in found
    assert ("unencrypted-data-service", ("aws_redshift_cluster.warehouse",)) in found
    assert ("unencrypted-data-service", ("aws_elasticache_replication_group.cache",)) in found
    assert ("idle-provisioned-concurrency", ("aws_lambda_provisioned_concurrency_config.always_warm",)) in found
    assert ("hardcoded-credential-url", ("aws_ecs_task_definition.worker_task",)) in found


def test_silent_drain_cost_is_priced():
    # 12 x m5.4xlarge + 4 x ra3.4xlarge + 3 x cache.r5.2xlarge + 500 warm Lambda GB: roughly INR 20 lakh a month
    cost = analyze_hcl(FIX.read_text()).cost
    assert 1_800_000 < cost.monthly_expected < 2_200_000
    assert cost.monthly_low < cost.monthly_expected < cost.monthly_high


def test_wildcard_account_trust_is_public():
    tf = '''
resource "aws_iam_role" "r" {
  name = "r"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { AWS = "arn:aws:iam::*:root" }, Action = "sts:AssumeRole" }]
  })
}
'''
    assert ("iam-public-trust", ("aws_iam_role.r",)) in _rules(tf)


def test_trust_with_condition_or_service_not_flagged():
    tf = '''
resource "aws_iam_role" "r" {
  name = "r"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" },
      { Effect = "Allow", Principal = { AWS = "arn:aws:iam::999988887777:root" }, Action = "sts:AssumeRole",
        Condition = { StringEquals = { "sts:ExternalId" = "x" } } }
    ]
  })
}
'''
    assert not {n for n in _names(tf) if n.startswith("iam-")}


def test_scoped_passrole_not_flagged():
    tf = '''
resource "aws_iam_role_policy" "p" {
  name = "p"
  role = "r"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["iam:PassRole"], Resource = "arn:aws:iam::123456789012:role/app" },
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:app-*" }
    ]
  })
}
'''
    assert _names(tf) == set()


def test_broad_managed_policies():
    tf = '''
resource "aws_iam_role_policy_attachment" "a" {
  role = "r"
  policy_arn = "arn:aws:iam::aws:policy/PowerUserAccess"
}
resource "aws_iam_role_policy_attachment" "b" {
  role = "r"
  policy_arn = "arn:aws:iam::aws:policy/AmazonS3FullAccess"
}
resource "aws_iam_role_policy_attachment" "ok" {
  role = "r"
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
'''
    r = {(f.severity, tuple(f.resources)) for f in analyze_hcl(tf).findings if f.rule == "iam-broad-managed-policy"}
    assert r == {("high", ("aws_iam_role_policy_attachment.a",)), ("medium", ("aws_iam_role_policy_attachment.b",))}


def test_eks_small_desired_but_huge_max_and_metal_priced():
    tf = '''
resource "aws_eks_node_group" "ng" {
  cluster_name = "c"
  node_group_name = "ng"
  node_role_arn = "arn:aws:iam::123456789012:role/n"
  subnet_ids = ["s"]
  instance_types = ["m6i.metal"]
  scaling_config {
    desired_size = 2
    min_size = 2
    max_size = 40
  }
}
'''
    r = analyze_hcl(tf)
    assert "oversized-node-group" in {f.rule for f in r.findings}
    assert "unpriced-resource" not in {f.rule for f in r.findings}
    assert r.cost.monthly_high > 10 * r.cost.monthly_expected


def test_redshift_backups_and_search_domain():
    tf = '''
resource "aws_redshift_cluster" "r" {
  cluster_identifier = "r"
  node_type = "dc2.large"
  number_of_nodes = 1
  encrypted = true
  publicly_accessible = false
  automated_snapshot_retention_period = 0
}
resource "aws_opensearch_domain" "o" {
  domain_name = "o"
  cluster_config {
    instance_type = "r5.2xlarge.search"
    instance_count = 3
  }
  domain_endpoint_options {
    enforce_https = false
  }
}
'''
    r = _rules(tf)
    assert ("rds-no-backups", ("aws_redshift_cluster.r",)) in r
    assert ("unencrypted-data-service", ("aws_opensearch_domain.o",)) in r
    assert ("oversized-data-cluster", ("aws_opensearch_domain.o",)) in r
    assert ("public-redshift", ("aws_redshift_cluster.r",)) not in r


def test_hardened_cache_and_launch_template_clean():
    tf = '''
resource "aws_elasticache_replication_group" "c" {
  replication_group_id = "c"
  description = "c"
  node_type = "cache.t3.small"
  num_cache_clusters = 2
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
}
resource "aws_launch_template" "lt" {
  name_prefix = "x"
  instance_type = "t3.small"
  metadata_options {
    http_tokens = "required"
  }
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size = 20
      encrypted = true
    }
  }
}
'''
    assert _names(tf) == set()


def test_secrets_next_to_interpolation_and_tokens():
    tf = '''
resource "aws_lambda_function" "f" {
  function_name = "f"
  role = "arn:aws:iam::123456789012:role/x"
  handler = "h"
  runtime = "python3.12"
  filename = "f.zip"
  environment {
    variables = {
      DB = "postgresql://app:Hunter2pass@${aws_db_instance.d.address}:5432/app"
      GH = "ghp_abcdefghijklmnopqrstuvwxyz0123456789"
      OK = "postgresql://app:${var.pw}@${aws_db_instance.d.address}:5432/app"
    }
  }
}
'''
    rules = _names(tf)
    assert "hardcoded-credential-url" in rules
    assert "hardcoded-github-token" in rules
    r = analyze_hcl(tf)
    assert sum(f.rule == "hardcoded-credential-url" for f in r.findings) == 1


def test_interface_endpoint_does_not_silence_nat():
    nat = '''
resource "aws_eip" "e" {
  domain = "vpc"
}
resource "aws_nat_gateway" "n" {
  allocation_id = aws_eip.e.id
  subnet_id = "s"
}
'''
    interface = nat + '''
resource "aws_vpc_endpoint" "v" {
  vpc_id = "v"
  service_name = "com.amazonaws.ap-south-1.ssm"
  vpc_endpoint_type = "Interface"
}
'''
    gateway = nat + '''
resource "aws_vpc_endpoint" "v" {
  vpc_id = "v"
  service_name = "com.amazonaws.ap-south-1.s3"
  vpc_endpoint_type = "Gateway"
}
'''
    assert "nat-gateway-cost-trap" in _names(interface)
    assert "nat-gateway-cost-trap" not in _names(gateway)


def test_fargate_service_priced():
    tf = '''
resource "aws_ecs_task_definition" "t" {
  family = "t"
  cpu = "4096"
  memory = "16384"
  requires_compatibilities = ["FARGATE"]
  container_definitions = "[]"
}
resource "aws_ecs_service" "s" {
  name = "s"
  cluster = "c"
  launch_type = "FARGATE"
  desired_count = 10
  task_definition = aws_ecs_task_definition.t.arn
}
'''
    r = analyze_hcl(tf)
    assert "oversized-fargate-service" in {f.rule for f in r.findings}
    assert r.cost.monthly_expected > 100_000


def test_placeholder_secret_is_medium_not_high():
    tf = '''
resource "aws_db_instance" "d" {
  identifier = "d"
  engine = "postgres"
  instance_class = "db.t3.micro"
  storage_encrypted = true
  backup_retention_period = 7
  password = "changeme"
}
'''
    rules = {(f.rule, f.severity) for f in analyze_hcl(tf).findings}
    assert ("hardcoded-placeholder-secret", "medium") in rules
    assert not any(r == "hardcoded-secret-attr" for r, _ in rules)


def test_audit_logging_policy_and_weak_cloudtrail():
    vpc = '''
resource "aws_vpc" "v" {
  cidr_block = "10.0.0.0/16"
}
'''
    assert "flow-logs-required" not in {f.rule for f in analyze_hcl(vpc).findings}
    cfg = "require_flow_logs: true\nrequire_audit_trail: true\n"
    rules = {f.rule for f in analyze_hcl(vpc, config_yaml=cfg).findings}
    assert {"flow-logs-required", "audit-trail-required"} <= rules
    logged = vpc + '''
resource "aws_flow_log" "f" {
  vpc_id = aws_vpc.v.id
  traffic_type = "ALL"
  log_destination = "arn:aws:s3:::logs"
  log_destination_type = "s3"
}
resource "aws_cloudtrail" "t" {
  name = "t"
  s3_bucket_name = "logs"
  is_multi_region_trail = true
  enable_log_file_validation = true
}
'''
    assert not {f.rule for f in analyze_hcl(logged, config_yaml=cfg).findings} & {"flow-logs-required", "audit-trail-required", "cloudtrail-weak"}
    weak = logged.replace("is_multi_region_trail = true", "enable_logging = false")
    assert "cloudtrail-weak" in {f.rule for f in analyze_hcl(weak).findings}
