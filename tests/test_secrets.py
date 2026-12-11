"""Unit tests for the secrets analyzer."""

from engine.analyzers.secrets import analyze_secrets
from engine.schema import ParsedResource


def test_detects_hardcoded_db_password_and_api_key():
    resources = [
        ParsedResource(
            address="aws_db_instance.users",
            type="aws_db_instance",
            name="users",
            attributes={"password": "SuperSecretPassword123"},
        ),
        ParsedResource(
            address="aws_instance.app",
            type="aws_instance",
            name="app",
            attributes={"user_data": "export AWS_KEY=AKIAIOSFODNN7EXAMPLE"},
        ),
        ParsedResource(
            address="aws_db_instance.safe",
            type="aws_db_instance",
            name="safe",
            attributes={"password": "${var.db_password}"},
        ),
    ]
    findings = analyze_secrets(resources)
    assert len(findings) == 2
    assert {f.rule for f in findings} == {"hardcoded-secret-attr", "hardcoded-aws-access-key"}
