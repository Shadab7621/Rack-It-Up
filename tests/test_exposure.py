"""Exposure rules: open resource policies, Lambda URLs, EKS endpoint, RDS backups, KMS rotation."""

from engine.analyzers.exposure import analyze_exposure
from engine.parser import parse_hcl
from engine.pipeline import analyze_hcl


def _rules(tf: str) -> list[str]:
    return [f.rule for f in analyze_exposure(parse_hcl(tf))]


def _policy(principal: str, extra: str = "") -> str:
    return (
        'resource "aws_sqs_queue_policy" "q" {\n  queue_url = "u"\n'
        f"  policy = jsonencode({{ Statement = [{{ Effect = \"Allow\", Principal = {principal}, Action = \"sqs:SendMessage\", Resource = \"*\"{extra} }}] }})\n}}"
    )


def test_open_principal_without_condition_is_flagged():
    assert _rules(_policy('"*"')) == ["public-resource-policy"]
    assert _rules(_policy('{ AWS = "*" }')) == ["public-resource-policy"]


def test_named_principal_or_condition_is_not_flagged():
    assert _rules(_policy('{ AWS = "arn:aws:iam::123456789012:root" }')) == []
    assert _rules(_policy('"*"', ', Condition = { StringEquals = { "aws:SourceAccount" = "123456789012" } }')) == []


def test_lambda_url_auth():
    assert _rules('resource "aws_lambda_function_url" "u" {\n  function_name = "f"\n  authorization_type = "NONE"\n}') == ["lambda-url-no-auth"]
    assert _rules('resource "aws_lambda_function_url" "u" {\n  function_name = "f"\n  authorization_type = "AWS_IAM"\n}') == []


def test_eks_public_endpoint():
    default = 'resource "aws_eks_cluster" "c" {\n  name = "c"\n  role_arn = "r"\n  vpc_config {\n    subnet_ids = ["a"]\n  }\n}'
    private = default.replace('subnet_ids = ["a"]', 'subnet_ids = ["a"]\n    endpoint_public_access = false')
    locked = default.replace('subnet_ids = ["a"]', 'subnet_ids = ["a"]\n    public_access_cidrs = ["10.0.0.0/8"]')
    assert _rules(default) == ["eks-public-endpoint"]
    assert _rules(private) == [] and _rules(locked) == []


def test_rds_backups_only_flag_explicit_zero():
    assert _rules('resource "aws_db_instance" "d" {\n  backup_retention_period = 0\n}') == ["rds-no-backups"]
    assert _rules('resource "aws_db_instance" "d" {\n  backup_retention_period = 7\n}') == []
    assert _rules('resource "aws_db_instance" "d" {\n  engine = "postgres"\n}') == []


def test_kms_rotation_and_open_key_policy():
    assert _rules('resource "aws_kms_key" "k" {\n  description = "k"\n}') == ["kms-rotation-disabled"]
    assert _rules('resource "aws_kms_key" "k" {\n  enable_key_rotation = true\n}') == []
    assert _rules('resource "aws_kms_key" "k" {\n  customer_master_key_spec = "RSA_2048"\n}') == []
    open_key = 'resource "aws_kms_key" "k" {\n  enable_key_rotation = true\n  policy = jsonencode({ Statement = [{ Effect = "Allow", Principal = "*", Action = "kms:*", Resource = "*" }] })\n}'
    assert _rules(open_key) == ["public-resource-policy"]


def test_open_policy_blocks_a_pull_request():
    result = analyze_hcl(_policy('"*"'))
    assert result.verdict.decision == "block"
