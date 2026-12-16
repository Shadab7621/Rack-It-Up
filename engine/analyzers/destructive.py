"""Destructive-change guard: stateful resources the plan deletes or replaces.

stateful-replacement (high): action is delete+create (or create+delete), so data is destroyed and recreated
stateful-deletion (high):    action is delete, so the resource and its data go away

Reads `resource_changes[].change.actions`, which the normal parser drops for pure deletes.
These are advisory: a human decides, a Terraform patch cannot fix them. Set `approved: true` in
preflight.yml, or add the rule to `ignore_rules`, once the data loss is intended.
"""

from __future__ import annotations

from typing import Any

from engine.schema import Finding

STATEFUL_TYPES = {
    "aws_db_instance",
    "aws_rds_cluster",
    "aws_s3_bucket",
    "aws_ebs_volume",
    "aws_dynamodb_table",
    "aws_efs_file_system",
    "aws_kms_key",
    "aws_elasticache_cluster",
    "aws_elasticache_replication_group",
    "aws_opensearch_domain",
    "aws_redshift_cluster",
    "aws_docdb_cluster",
    "aws_neptune_cluster",
    "aws_secretsmanager_secret",
}


def analyze_destructive(plan_data: dict[str, Any]) -> list[Finding]:
    findings: list[Finding] = []
    for rc in plan_data.get("resource_changes", []) or []:
        if rc.get("type") not in STATEFUL_TYPES:
            continue
        change = rc.get("change") or {}
        actions = list(change.get("actions") or [])
        if "delete" not in actions:
            continue
        address = rc.get("address", "")
        replace = "create" in actions
        reasons = [
            ".".join(str(p) for p in path)
            for path in (change.get("replace_paths") or [])
            if isinstance(path, list)
        ]
        trigger = f" (forced by a change to {', '.join(reasons)})" if reasons else ""
        findings.append(
            Finding(
                id="",
                rule="stateful-replacement" if replace else "stateful-deletion",
                severity="high",
                resources=[address],
                path=[address],
                why=(
                    f"{address} will be destroyed and recreated{trigger}; its data is lost unless it is backed up."
                    if replace
                    else f"{address} will be deleted with its data."
                ),
            )
        )
    return findings
