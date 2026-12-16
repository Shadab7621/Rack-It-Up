"""Exposure rules for services outside the core attack-path graph.

public-resource-policy (high): S3/SQS/SNS/KMS policy that allows Principal "*" with no Condition
lambda-url-no-auth (high):     Lambda function URL with authorization_type NONE (open to the internet)
eks-public-endpoint (medium):  EKS API server reachable from 0.0.0.0/0
rds-no-backups (low):          RDS backup_retention_period = 0
kms-rotation-disabled (low):   symmetric KMS key without automatic rotation
"""

from __future__ import annotations

from typing import Any

from engine.analyzers.hardening import _first_block
from engine.graph import _parse_policy_doc
from engine.schema import Finding, ParsedResource

POLICY_TYPES = {
    "aws_s3_bucket_policy": "S3 bucket policy",
    "aws_sqs_queue_policy": "SQS queue policy",
    "aws_sns_topic_policy": "SNS topic policy",
    "aws_kms_key": "KMS key policy",
}


def _principal_is_everyone(principal: Any) -> bool:
    if principal == "*":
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
