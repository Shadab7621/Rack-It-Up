"""Tests for AI-patch normalization (valid + readable Terraform)."""

import hcl2

from engine.patch import declare_missing_variables, normalize_patch, reformat_hcl

ONE_LINE = (
    'resource "aws_eip" "nat" { domain = "vpc" } resource "aws_instance" "worker" { ami = "ami-0123456789abcdef0" '
    'instance_type = "t3.medium" metadata_options { http_tokens = "required" } } '
    'resource "aws_cloudwatch_log_group" "app" { name = "/aws/app/prod" retention_in_days = 30 } '
    'resource "aws_iam_role" "r" { name = "r" assume_role_policy = jsonencode({ Version = "2012-10-17" }) }'
)


def test_one_line_hcl_is_reflowed_without_changing_meaning():
    out = reformat_hcl(ONE_LINE)
    assert out.count("\n") > 10
    assert hcl2.loads(out) == hcl2.loads(ONE_LINE)
    assert '  instance_type = "t3.medium"' in out


def test_short_or_multiline_hcl_is_left_alone():
    tf = 'resource "aws_eip" "a" {\n  domain = "vpc"\n}\n'
    assert reformat_hcl(tf) == tf


def test_undeclared_variables_get_declared_once():
    tf = 'resource "aws_db_instance" "d" {\n  password = var.db_password\n  name = var.db_name\n}\n'
    out = declare_missing_variables(tf)
    assert out.count('variable "db_password"') == 1 and "sensitive = true" in out
    assert 'variable "db_name"' in out
    assert declare_missing_variables(out) == out
    assert hcl2.loads(out)["variable"]


def test_normalize_is_idempotent():
    once = normalize_patch(ONE_LINE + ' resource "aws_db_instance" "d" { password = var.pw }')
    assert normalize_patch(once) == once
