"""Gaps found by an independent audit: scoped wildcards, S3 ACL resource, dynamic blocks, SG chains, pricing."""

from engine.pipeline import analyze_hcl
from engine.schema import PRMetadata
from engine.verifier import verify_tf_patch


def _rules(tf: str) -> set[str]:
    return {f.rule for f in analyze_hcl(tf).findings}


def _has(tf: str, rule: str, addr: str) -> bool:
    return any(f.rule == rule and addr in f.resources for f in analyze_hcl(tf).findings)


def test_wildcard_action_on_named_resource():
    tf = '''
resource "aws_iam_role_policy" "p" {
  name = "p"
  role = "r"
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = "*", Resource = "arn:aws:s3:::prod-data/*" }] })
}
'''
    assert _has(tf, "iam-service-wildcard", "aws_iam_role_policy.p")


def test_s3_acl_resource_public_unless_blocked():
    base = '''
resource "aws_s3_bucket" "b" { bucket = "b" }
resource "aws_s3_bucket_acl" "b" {
  bucket = aws_s3_bucket.b.id
  acl = "public-read"
}
'''
    blocked = base + '''
resource "aws_s3_bucket_public_access_block" "b" {
  bucket = aws_s3_bucket.b.id
  block_public_acls = true
  block_public_policy = true
  ignore_public_acls = true
  restrict_public_buckets = true
}
'''
    assert _has(base, "public-s3-bucket", "aws_s3_bucket.b")
    assert "public-s3-bucket" not in _rules(blocked)


def test_dynamic_ingress_expanded_from_variable_default():
    tf = '''
variable "cidrs" { default = ["0.0.0.0/0"] }
resource "aws_security_group" "dyn" {
  name = "dyn"
  dynamic "ingress" {
    for_each = var.cidrs
    content {
      from_port = 22
      to_port = 22
      protocol = "tcp"
      cidr_blocks = [ingress.value]
    }
  }
}
'''
    assert _has(tf, "open-sensitive-port", "aws_security_group.dyn")


def test_dynamic_block_with_unknown_for_each_is_reported():
    tf = '''
resource "aws_security_group" "dyn" {
  name = "dyn"
  dynamic "ingress" {
    for_each = var.rules_from_somewhere
    content {
      from_port = 22
      to_port = 22
      protocol = "tcp"
      cidr_blocks = ["0.0.0.0/0"]
    }
  }
}
'''
    names = _rules(tf)
    assert "open-sensitive-port" in names and "unexpanded-dynamic-block" in names


def test_sg_to_sg_chain_reaches_data():
    tf = '''
resource "aws_security_group" "alb" {
  name = "alb"
  ingress {
    from_port = 443
    to_port = 443
    protocol = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "aws_security_group" "app" {
  name = "app"
  ingress {
    from_port = 8080
    to_port = 8080
    protocol = "tcp"
    security_groups = [aws_security_group.alb.id]
  }
}
resource "aws_iam_role" "app" {
  name = "app"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }] })
}
resource "aws_iam_instance_profile" "app" {
  name = "app"
  role = aws_iam_role.app.name
}
resource "aws_iam_role_policy" "app" {
  name = "app"
  role = aws_iam_role.app.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = ["s3:GetObject"], Resource = "*" }] })
}
resource "aws_instance" "app" {
  ami = "ami-1"
  instance_type = "t3.micro"
  vpc_security_group_ids = [aws_security_group.app.id]
  iam_instance_profile = aws_iam_instance_profile.app.name
  metadata_options {
    http_tokens = "required"
  }
}
resource "aws_s3_bucket" "b" { bucket = "b" }
'''
    assert "attack-path" in _rules(tf)


def test_apigw_lambda_secret_policy_and_snapshots():
    tf = '''
resource "aws_api_gateway_method" "m" {
  rest_api_id = "a"
  resource_id = "b"
  http_method = "POST"
  authorization = "NONE"
}
resource "aws_lambda_permission" "p" {
  statement_id = "All"
  action = "lambda:InvokeFunction"
  function_name = "f"
  principal = "*"
}
resource "aws_secretsmanager_secret_policy" "s" {
  secret_arn = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:x"
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = "*", Action = "secretsmanager:GetSecretValue", Resource = "*" }] })
}
resource "aws_iam_access_key" "k" { user = "deploy" }
resource "aws_snapshot_create_volume_permission" "snap" {
  snapshot_id = "snap-1"
  account_id = "all"
}
'''
    assert {"api-gw-no-auth", "lambda-public-permission", "public-resource-policy", "iam-static-access-key", "public-snapshot"} <= _rules(tf)


def test_lambda_permission_scoped_not_flagged():
    tf = '''
resource "aws_lambda_permission" "p" {
  statement_id = "x"
  action = "lambda:InvokeFunction"
  function_name = "f"
  principal = "apigateway.amazonaws.com"
  source_arn = "arn:aws:execute-api:ap-south-1:123456789012:abc/*"
}
'''
    assert _rules(tf) == set()


def test_imdsv1_not_flagged_when_endpoint_disabled():
    tf = '''
resource "aws_instance" "i" {
  ami = "ami-1"
  instance_type = "t3.micro"
  metadata_options {
    http_endpoint = "disabled"
  }
}
'''
    assert "imdsv1-enabled" not in _rules(tf)


def test_own_account_trust_not_flagged():
    tf = '''
resource "aws_iam_role" "r" {
  name = "r"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { AWS = "arn:aws:iam::123456789012:root" }, Action = "sts:AssumeRole" }] })
}
resource "aws_sqs_queue" "q" {
  name = "q"
  redrive_policy = "arn:aws:sqs:ap-south-1:123456789012:dlq"
}
'''
    assert "iam-external-trust" not in _rules(tf)


def test_verifier_rejects_scaling_to_zero():
    before_tf = '''
resource "aws_ecs_task_definition" "t" {
  family = "web"
  cpu = "4096"
  memory = "8192"
}
resource "aws_ecs_service" "s" {
  name = "web"
  launch_type = "FARGATE"
  desired_count = 40
  task_definition = aws_ecs_task_definition.t.arn
}
'''
    before = analyze_hcl(before_tf, pr=PRMetadata())
    v, _ = verify_tf_patch(before, before_tf.replace("desired_count = 40", "desired_count = 0"))
    assert not v.passed and "aws_ecs_service.s" in v.resources_removed
    v2, _ = verify_tf_patch(before, before_tf.replace("desired_count = 40", "desired_count = 4"))
    assert v2.resources_removed == []


def test_gpu_io2_and_count_pricing():
    tf = '''
resource "aws_instance" "gpu" {
  ami = "ami-1"
  instance_type = "p5.48xlarge"
  metadata_options {
    http_tokens = "required"
  }
}
resource "aws_ebs_volume" "io" {
  availability_zone = "ap-south-1a"
  size = 100
  type = "io2"
  iops = 64000
}
'''
    r = analyze_hcl(tf)
    assert r.cost.monthly_expected > 4_000_000
    assert "unpriced-resource" not in {f.rule for f in r.findings}
    nat = '''
resource "aws_nat_gateway" "n" {
  count = 3
  allocation_id = "e"
  subnet_id = "s"
}
'''
    one = analyze_hcl(nat.replace("count = 3", "count = 1")).cost.monthly_expected
    assert analyze_hcl(nat).cost.monthly_expected == round(one * 3, 2) or abs(analyze_hcl(nat).cost.monthly_expected - one * 3) < 5


def test_msk_sagemaker_kinesis_priced():
    tf = '''
resource "aws_msk_cluster" "k" {
  cluster_name = "k"
  number_of_broker_nodes = 3
}
resource "aws_sagemaker_endpoint_configuration" "c" {
  name = "c"
  production_variants {
    variant_name = "v"
    model_name = "m"
    instance_type = "ml.g5.xlarge"
    initial_instance_count = 2
  }
}
resource "aws_kinesis_stream" "s" {
  name = "s"
  shard_count = 10
}
'''
    assert analyze_hcl(tf).cost.monthly_expected > 200_000
