"""Exposure rules for services outside the core attack-path graph.

public-resource-policy (high): S3/SQS/SNS/KMS policy that allows Principal "*" with no Condition
lambda-url-no-auth (high):     Lambda function URL with authorization_type NONE (open to the internet)
eks-public-endpoint (medium):  EKS API server reachable from 0.0.0.0/0
rds-no-backups (low):          RDS backup_retention_period = 0
kms-rotation-disabled (low):   symmetric KMS key without automatic rotation
"""

from __future__ import annotations

import re
from typing import Any

from engine.analyzers.hardening import _first_block
from engine.graph import _parse_policy_doc
from engine.schema import Finding, ParsedResource

POLICY_TYPES = {
    "aws_s3_bucket_policy": "S3 bucket policy",
    "aws_sqs_queue_policy": "SQS queue policy",
    "aws_sns_topic_policy": "SNS topic policy",
    "aws_kms_key": "KMS key policy",
    "aws_secretsmanager_secret_policy": "Secrets Manager policy",
}

_ACCOUNT_IN_ARN = re.compile(r":(\d{12}):")


def _own_accounts(resources: list[ParsedResource]) -> set[str]:
    """Account ids that appear in the config outside trust policies, which is almost always the account itself."""
    seen: set[str] = set()
    for res in resources:
        for key, value in res.attributes.items():
            if key != "assume_role_policy":
                seen.update(_ACCOUNT_IN_ARN.findall(str(value)))
    return seen


_WILDCARD_ACCOUNT = re.compile(r"^arn:aws[\w-]*:iam::\*:")
_ACCOUNT_PRINCIPAL = re.compile(r"^(?:arn:aws[\w-]*:iam::\d{12}:|\d{12}$)")


def _external_accounts(principal: Any) -> list[str]:
    """Literal AWS account principals (not '*', not interpolated) in a trust statement."""
    if isinstance(principal, dict):
        found: list[str] = []
        for key, v in principal.items():
            if key == "AWS":
                found.extend(_external_accounts(v))
        return found
    if isinstance(principal, list):
        return [a for v in principal for a in _external_accounts(v)]
    if isinstance(principal, str) and "${" not in principal and _ACCOUNT_PRINCIPAL.match(principal):
        return [principal]
    return []


def _principal_is_everyone(principal: Any) -> bool:
    if principal == "*":
        return True
    if isinstance(principal, str) and _WILDCARD_ACCOUNT.match(principal):
        return True
    if isinstance(principal, list):
        return "*" in principal
    if isinstance(principal, dict):
        return any(_principal_is_everyone(v) for v in principal.values())
    return False


def _open_statements(raw_policy: Any) -> bool:
    return any(
        s.get("Effect", "Allow") == "Allow"
        and _principal_is_everyone(s.get("Principal"))
        and not s.get("Condition")
        for s in _parse_policy_doc(raw_policy)
    )


def _finding(rule: str, severity: str, res: ParsedResource, why: str) -> Finding:
    return Finding(
        id="",
        rule=rule,
        severity=severity,  # type: ignore[arg-type]
        resources=[res.address],
        path=[res.address],
        why=why,
    )


def analyze_exposure(resources: list[ParsedResource]) -> list[Finding]:
    findings: list[Finding] = []
    own = _own_accounts(resources)
    for res in resources:
        attrs = res.attributes
        if res.type in POLICY_TYPES and _open_statements(attrs.get("policy")):
            findings.append(
                _finding(
                    "public-resource-policy",
                    "high",
                    res,
                    f"{POLICY_TYPES[res.type]} {res.address} allows Principal \"*\" with no Condition, "
                    "so anyone on the internet can use it. Name the principals or add a Condition.",
                )
            )
        elif res.type == "aws_iam_role" and any(
            s.get("Effect", "Allow") == "Allow"
            and _principal_is_everyone(s.get("Principal"))
            and not s.get("Condition")
            for s in _parse_policy_doc(attrs.get("assume_role_policy"))
        ):
            findings.append(
                _finding(
                    "iam-public-trust",
                    "high",
                    res,
                    f"IAM role {res.address} can be assumed by any AWS account (Principal \"*\" with no Condition). "
                    "Name the trusted account or add an sts:ExternalId or aws:PrincipalOrgID condition.",
                )
            )
        elif res.type == "aws_lambda_function_url" and attrs.get("authorization_type") == "NONE":
            findings.append(
                _finding(
                    "lambda-url-no-auth",
                    "high",
                    res,
                    f"Lambda URL {res.address} uses authorization_type NONE, so the function can be "
                    "invoked by anyone. Use AWS_IAM or put it behind an authorizer.",
                )
            )
        elif res.type == "aws_eks_cluster":
            vpc = _first_block(attrs.get("vpc_config"))
            public = vpc.get("endpoint_public_access") is not False
            cidrs = vpc.get("public_access_cidrs")
            if public and (not cidrs or "0.0.0.0/0" in cidrs):
                findings.append(
                    _finding(
                        "eks-public-endpoint",
                        "medium",
                        res,
                        f"EKS cluster {res.address} exposes its API server to 0.0.0.0/0. Restrict "
                        "public_access_cidrs or set endpoint_public_access = false.",
                    )
                )
        elif res.type == "aws_dynamodb_table" and _first_block(attrs.get("point_in_time_recovery")).get("enabled") is not True:
            findings.append(
                _finding(
                    "dynamodb-no-pitr",
                    "low",
                    res,
                    f"DynamoDB table {res.address} has no point-in-time recovery, so an accidental delete or "
                    "bad write cannot be rolled back. Set point_in_time_recovery { enabled = true }.",
                )
            )
        elif res.type in ("aws_db_instance", "aws_rds_cluster") and attrs.get("backup_retention_period") == 0:
            findings.append(
                _finding(
                    "rds-no-backups",
                    "low",
                    res,
                    f"Database {res.address} has backup_retention_period = 0, so it cannot be restored. "
                    "Keep at least 7 days.",
                )
            )
        elif res.type == "aws_kms_key" and attrs.get("enable_key_rotation") is not True:
            spec = str(attrs.get("customer_master_key_spec") or "SYMMETRIC_DEFAULT")
            if spec.startswith("SYMMETRIC"):
                findings.append(
                    _finding(
                        "kms-rotation-disabled",
                        "low",
                        res,
                        f"KMS key {res.address} does not rotate automatically. Set enable_key_rotation = true.",
                    )
                )
        if res.type == "aws_iam_role" and not any(f.rule == "iam-public-trust" and f.resources == [res.address] for f in findings):
            external = sorted(
                {
                    a
                    for st in _parse_policy_doc(attrs.get("assume_role_policy"))
                    if st.get("Effect", "Allow") == "Allow" and not st.get("Condition")
                    for a in _external_accounts(st.get("Principal"))
                    if not (set(_ACCOUNT_IN_ARN.findall(a + ":")) & own) and a not in own
                }
            )
            if external:
                findings.append(
                    _finding(
                        "iam-external-trust",
                        "medium",
                        res,
                        f"IAM role {res.address} trusts {', '.join(external)} with no Condition. If that is not your own account, "
                        "add an sts:ExternalId or aws:PrincipalOrgID condition so a confused-deputy call cannot assume it.",
                    )
                )
        if res.type == "aws_redshift_cluster":
            if attrs.get("publicly_accessible") is True:
                findings.append(
                    _finding(
                        "public-redshift",
                        "high",
                        res,
                        f"Redshift cluster {res.address} is publicly_accessible, so its endpoint is reachable from the internet. "
                        "Put it in private subnets.",
                    )
                )
            if attrs.get("encrypted") is not True:
                findings.append(
                    _finding("unencrypted-data-service", "medium", res, f"Redshift cluster {res.address} is not encrypted at rest. Set encrypted = true.")
                )
            if attrs.get("automated_snapshot_retention_period") == 0:
                findings.append(
                    _finding("rds-no-backups", "low", res, f"Redshift cluster {res.address} keeps no automated snapshots, so it cannot be restored.")
                )
        elif res.type == "aws_elasticache_replication_group":
            missing = [
                label
                for label, key in (("at-rest", "at_rest_encryption_enabled"), ("in-transit", "transit_encryption_enabled"))
                if attrs.get(key) is not True
            ]
            if missing:
                findings.append(
                    _finding(
                        "unencrypted-data-service",
                        "medium",
                        res,
                        f"ElastiCache group {res.address} has no {' or '.join(missing)} encryption. Enable it.",
                    )
                )
        elif res.type in ("aws_opensearch_domain", "aws_elasticsearch_domain"):
            missing = []
            if _first_block(attrs.get("encrypt_at_rest")).get("enabled") is not True:
                missing.append("encryption at rest")
            if _first_block(attrs.get("node_to_node_encryption")).get("enabled") is not True:
                missing.append("node-to-node encryption")
            if _first_block(attrs.get("domain_endpoint_options")).get("enforce_https") is False:
                missing.append("enforced HTTPS")
            if missing:
                findings.append(
                    _finding(
                        "unencrypted-data-service",
                        "medium",
                        res,
                        f"Search domain {res.address} is missing {', '.join(missing)}. Turn them on.",
                    )
                )
        if res.type == "aws_api_gateway_method" and str(attrs.get("authorization", "")).upper() == "NONE":
            findings.append(
                _finding(
                    "api-gw-no-auth",
                    "medium",
                    res,
                    f"API Gateway method {res.address} has authorization = NONE, so anyone can call it. "
                    "Use IAM, a Cognito or Lambda authorizer, or an API key if it is meant to be public.",
                )
            )
        elif res.type == "aws_apigatewayv2_route" and str(attrs.get("authorization_type", "NONE")).upper() == "NONE":
            findings.append(
                _finding(
                    "api-gw-no-auth",
                    "medium",
                    res,
                    f"API Gateway route {res.address} has no authorizer, so anyone can call it.",
                )
            )
        elif res.type == "aws_lambda_permission" and attrs.get("principal") == "*" and not (
            attrs.get("source_arn") or attrs.get("source_account")
        ):
            findings.append(
                _finding(
                    "lambda-public-permission",
                    "high",
                    res,
                    f"{res.address} lets any principal invoke the function (principal \"*\" with no source_arn). "
                    "Name the calling service and add source_arn.",
                )
            )
        elif res.type == "aws_iam_access_key":
            findings.append(
                _finding(
                    "iam-static-access-key",
                    "medium",
                    res,
                    f"{res.address} creates a long-lived access key in Terraform, which ends up in state. "
                    "Use a role or short-lived credentials.",
                )
            )
        elif (
            (res.type == "aws_snapshot_create_volume_permission" and attrs.get("account_id") == "all")
            or (res.type == "aws_ami_launch_permission" and attrs.get("group") == "all")
            or (res.type == "aws_db_snapshot_attribute" and "all" in (attrs.get("values_to_add") or []))
        ):
            findings.append(
                _finding(
                    "public-snapshot",
                    "high",
                    res,
                    f"{res.address} shares a snapshot or image with every AWS account. "
                    "Anyone can copy its data. Share with named account ids only.",
                )
            )
        if res.type == "aws_cloudtrail":
            gaps = []
            if attrs.get("enable_logging") is False:
                gaps.append("logging is switched off")
            if attrs.get("is_multi_region_trail") is not True:
                gaps.append("it covers one region only")
            if attrs.get("enable_log_file_validation") is not True:
                gaps.append("log file validation is off")
            if gaps:
                findings.append(
                    _finding(
                        "cloudtrail-weak",
                        "medium" if attrs.get("enable_logging") is False else "low",
                        res,
                        f"CloudTrail {res.address}: {', '.join(gaps)}. A trail that is off, partial or unverifiable "
                        "cannot be trusted after an incident.",
                    )
                )
        if attrs.get("_unexpanded_dynamic"):
            findings.append(
                _finding(
                    "unexpanded-dynamic-block",
                    "low",
                    res,
                    f"{res.address} builds {', '.join(attrs['_unexpanded_dynamic'])} blocks with a dynamic for_each that "
                    "cannot be resolved from raw .tf, so Obex checked the block as written. The Action uses the plan "
                    "JSON, which is fully expanded.",
                )
            )
        # A KMS key policy can also be open; the elif chain above would skip it, so check it here.
        if res.type == "aws_kms_key" and _open_statements(attrs.get("policy")) and not any(
            f.rule == "public-resource-policy" and f.resources == [res.address] for f in findings
        ):
            findings.append(
                _finding(
                    "public-resource-policy",
                    "high",
                    res,
                    f"KMS key policy {res.address} allows Principal \"*\" with no Condition.",
                )
            )
    return findings
