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


def _is_broad_resource(val: Any) -> bool:
    """'*', 'arn:aws:*', 'arn:aws:*:*:*:*' and similar: every resource in the account or partition."""
    items = val if isinstance(val, list) else [val]
    for item in items:
        if not isinstance(item, str):
            continue
        if item == "*":
            return True
        if item.startswith("arn:aws") and set(item.split(":", 2)[2] if item.count(":") >= 2 else "x") <= set("*:"):
            return True
    return False


def _service_wildcards(res: ParsedResource) -> list[str]:
    """Services granted as `svc:*` on every resource by an inline or managed policy."""
    if res.type not in ("aws_iam_role_policy", "aws_iam_policy", "aws_iam_user_policy", "aws_iam_group_policy"):
        return []
    out: list[str] = []
    for s in _parse_policy_doc(res.attributes.get("policy")):
        if s.get("Effect", "Allow") != "Allow" or not _is_broad_resource(s.get("Resource")):
            continue
        action = s.get("Action")
        for a in action if isinstance(action, list) else [action]:
            if isinstance(a, str) and a.endswith(":*") and a != "*":
                out.append(a)
    return out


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
        elif _service_wildcards(res):
            wild = sorted(set(_service_wildcards(res)))
            escalates = any(w.lower().startswith(("iam:", "sts:", "organizations:")) for w in wild)
            findings.append(
                Finding(
                    id="",
                    rule="iam-service-wildcard",
                    severity="high" if escalates else "medium",
                    resources=[res.address],
                    path=[res.address],
                    why=(
                        f"{res.address} grants {', '.join(wild)} on every resource. "
                        + ("iam:* lets the holder give itself any permission. " if escalates else "")
                        + "Scope the actions and resources to what the workload needs."
                    ),
                )
            )
        elif res.type in ("aws_db_instance", "aws_rds_cluster") and res.attributes.get("storage_encrypted") is not True:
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
