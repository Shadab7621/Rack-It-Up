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
        if s.get("Effect", "Allow") != "Allow":
            continue
        broad = _is_broad_resource(s.get("Resource"))
        action = s.get("Action")
        for a in action if isinstance(action, list) else [action]:
            if not isinstance(a, str):
                continue
            if a == "*" and not broad:
                out.append("*")  # every action, even if on a named resource
            elif broad and a.endswith(":*") and a != "*":
                out.append(a)
    return out


# Single actions that let the holder raise its own privileges or take over another identity.
PRIVESC_ACTIONS = {
    "iam:createaccesskey", "iam:createloginprofile", "iam:updateloginprofile",
    "iam:attachrolepolicy", "iam:attachuserpolicy", "iam:attachgrouppolicy",
    "iam:putrolepolicy", "iam:putuserpolicy", "iam:putgrouppolicy",
    "iam:createpolicyversion", "iam:setdefaultpolicyversion",
    "iam:updateassumerolepolicy", "iam:addusertogroup", "iam:passrole", "sts:assumerole",
}
SECRET_READ_ACTIONS = {
    "secretsmanager:getsecretvalue", "ssm:getparameter", "ssm:getparameters",
    "ssm:getparametersbypath", "kms:decrypt",
}
POLICY_RESOURCE_TYPES = ("aws_iam_role_policy", "aws_iam_policy", "aws_iam_user_policy", "aws_iam_group_policy")
ATTACHMENT_TYPES = (
    "aws_iam_role_policy_attachment", "aws_iam_user_policy_attachment",
    "aws_iam_group_policy_attachment", "aws_iam_policy_attachment",
)
BROAD_MANAGED_HIGH = {"PowerUserAccess", "IAMFullAccess"}


def _explicit_actions(res: ParsedResource, wanted: set[str]) -> list[str]:
    """Named actions (not wildcards) allowed on every resource with no Condition."""
    if res.type not in POLICY_RESOURCE_TYPES:
        return []
    out: list[str] = []
    for s in _parse_policy_doc(res.attributes.get("policy")):
        if s.get("Effect", "Allow") != "Allow" or s.get("Condition") or not _is_broad_resource(s.get("Resource")):
            continue
        action = s.get("Action")
        for a in action if isinstance(action, list) else [action]:
            if isinstance(a, str) and a.lower() in wanted:
                out.append(a)
    return sorted(set(out))


def _managed_policy_names(res: ParsedResource) -> list[str]:
    arns: list[Any] = []
    if res.type in ATTACHMENT_TYPES:
        arns = [res.attributes.get("policy_arn")]
    elif res.type == "aws_iam_role":
        value = res.attributes.get("managed_policy_arns")
        arns = value if isinstance(value, list) else [value]
    names = []
    for arn in arns:
        if isinstance(arn, str) and "/" in arn:
            name = arn.rsplit("/", 1)[-1]
            if name != "AdministratorAccess" and (name.endswith("FullAccess") or name in BROAD_MANAGED_HIGH or name == "SecretsManagerReadWrite"):
                names.append(name)
    return names


def _launch_volumes(res: ParsedResource) -> list[dict[str, Any]]:
    """EBS blocks of a launch template or launch configuration."""
    out: list[dict[str, Any]] = []
    for key in ("block_device_mappings", "ebs_block_device", "root_block_device"):
        value = res.attributes.get(key)
        for item in value if isinstance(value, list) else [value]:
            if isinstance(item, dict):
                ebs = _first_block(item.get("ebs")) if "ebs" in item else item
                out.append(ebs)
    return out


def analyze_hardening(resources: list[ParsedResource]) -> list[Finding]:
    """Flag admin-equivalent IAM, unencrypted databases, and IMDSv1-enabled instances."""
    findings: list[Finding] = []
    for res in resources:
        escalation = _explicit_actions(res, PRIVESC_ACTIONS)
        if escalation:
            findings.append(
                Finding(
                    id="",
                    rule="iam-privilege-escalation",
                    severity="high",
                    resources=[res.address],
                    path=[res.address],
                    why=(
                        f"{res.address} allows {', '.join(escalation)} on every resource with no Condition. "
                        "Each of these lets the holder mint credentials, attach policies or take over another role; "
                        "scope the Resource to named ARNs or add a Condition."
                    ),
                )
            )
        secret_reads = _explicit_actions(res, SECRET_READ_ACTIONS)
        if secret_reads:
            findings.append(
                Finding(
                    id="",
                    rule="broad-secrets-access",
                    severity="medium",
                    resources=[res.address],
                    path=[res.address],
                    why=f"{res.address} allows {', '.join(secret_reads)} on every resource, so it can read every secret in the account. Name the secrets it needs.",
                )
            )
        for name in _managed_policy_names(res):
            high = name in BROAD_MANAGED_HIGH
            findings.append(
                Finding(
                    id="",
                    rule="iam-broad-managed-policy",
                    severity="high" if high else "medium",
                    resources=[res.address],
                    path=[res.address],
                    why=(
                        f"{res.address} attaches the AWS managed policy {name}, which is far broader than a workload needs"
                        + ("; it can create keys and attach policies, or reach every service except IAM." if high else ".")
                        + " Write a scoped policy instead."
                    ),
                )
            )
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
                        (
                            f"{res.address} grants every action ('*') on the resources it names. "
                            if wild == ["*"]
                            else f"{res.address} grants {', '.join(wild)} on every resource. "
                        )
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
        elif res.type in ("aws_launch_template", "aws_launch_configuration"):
            meta = _first_block(res.attributes.get("metadata_options"))
            tokens = meta.get("http_tokens")
            if tokens != "required" and meta.get("http_endpoint") != "disabled":
                findings.append(
                    Finding(
                        id="",
                        rule="imdsv1-enabled",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"Every instance launched from {res.address} allows IMDSv1; a server-side request forgery "
                            "bug can steal its IAM role credentials. Set metadata_options.http_tokens = \"required\"."
                        ),
                    )
                )
            if any(v.get("encrypted") is not True for v in _launch_volumes(res)):
                findings.append(
                    Finding(
                        id="",
                        rule="unencrypted-ebs",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=f"{res.address} launches instances with an EBS volume that is not encrypted. Set encrypted = true.",
                    )
                )
        elif res.type == "aws_instance":
            meta = _first_block(res.attributes.get("metadata_options"))
            tokens = meta.get("http_tokens")
            if tokens != "required" and meta.get("http_endpoint") != "disabled":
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
