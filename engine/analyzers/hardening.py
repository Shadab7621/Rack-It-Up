"""Deterministic hardening rules: admin IAM policies, unencrypted RDS, IMDSv1 instances."""

from __future__ import annotations

from typing import Any

from engine.graph import _is_wildcard, _parse_policy_doc
from engine.schema import Finding, ParsedResource


def _first_block(value: Any) -> dict[str, Any]:
    """Nested blocks arrive as a dict (plan JSON/HCL) or a one-item list; normalize to a dict."""
    if isinstance(value, list):
        value = value[0] if value else {}
    return value if isinstance(value, dict) else {}


def _is_admin_policy(res: ParsedResource) -> bool:
    if res.type == "aws_iam_role_policy_attachment":
        return "AdministratorAccess" in str(res.attributes.get("policy_arn", ""))
    if res.type in ("aws_iam_role_policy", "aws_iam_policy"):
        return any(
            s.get("Effect", "Allow") == "Allow"
            and _is_wildcard(s.get("Action"))
            and _is_wildcard(s.get("Resource"))
            for s in _parse_policy_doc(res.attributes.get("policy"))
        )
    return False


def analyze_hardening(resources: list[ParsedResource]) -> list[Finding]:
    """Flag admin-equivalent IAM, unencrypted databases, and IMDSv1-enabled instances."""
    findings: list[Finding] = []
    for res in resources:
        if _is_admin_policy(res):
            findings.append(
                Finding(
                    id="",
                    rule="iam-admin-policy",
                    severity="high",
                    resources=[res.address],
                    path=[res.address],
                    why=f"{res.address} grants administrator access (Action '*' on Resource '*'); use least privilege.",
                )
            )
        elif res.type == "aws_db_instance" and res.attributes.get("storage_encrypted") is not True:
            findings.append(
                Finding(
                    id="",
                    rule="unencrypted-rds",
                    severity="medium",
                    resources=[res.address],
                    path=[res.address],
                    why=f"Database {res.address} does not have storage_encrypted = true.",
                )
            )
        elif res.type == "aws_instance":
            tokens = _first_block(res.attributes.get("metadata_options")).get("http_tokens")
            if tokens != "required":
                findings.append(
                    Finding(
                        id="",
                        rule="imdsv1-enabled",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"Instance {res.address} allows IMDSv1; a server-side request forgery bug can "
                            "steal its IAM role credentials. Set metadata_options.http_tokens = \"required\"."
                        ),
                    )
                )
    return findings
