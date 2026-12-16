"""Team policy rules from `preflight.yml`: allowed regions, required tags, mandatory encryption."""

from __future__ import annotations

import re
from typing import Any

from engine.parser import ref_to_address
from engine.scoring import PreflightConfig
from engine.schema import Finding, ParsedResource

# Resource types that accept tags and are worth requiring them on.
TAGGABLE_TYPES = {
    "aws_instance",
    "aws_db_instance",
    "aws_s3_bucket",
    "aws_lb",
    "aws_ebs_volume",
    "aws_nat_gateway",
    "aws_eip",
    "aws_security_group",
    "aws_iam_role",
    "aws_cloudwatch_log_group",
    "aws_lb_target_group",
}
_AZ_RE = re.compile(r"^([a-z]{2}(?:-[a-z]+)+-\d)[a-z]$")


def _tag_keys(attrs: dict[str, Any]) -> set[str] | None:
    """Tag keys set on a resource, or None when tags are an expression we cannot read."""
    keys: set[str] = set()
    for field in ("tags", "tags_all"):
        value = attrs.get(field)
        if isinstance(value, list):
            value = value[0] if value else {}
        if value is None:
            continue
        if not isinstance(value, dict):
            return None
        keys.update(str(k) for k in value)
    return keys


def _resource_region(attrs: dict[str, Any]) -> str | None:
    region = attrs.get("region")
    if isinstance(region, str) and region:
        return region
    az = attrs.get("availability_zone")
    if isinstance(az, str):
        match = _AZ_RE.match(az)
        if match:
            return match.group(1)
    return None


def _region_findings(resources: list[ParsedResource], cfg: PreflightConfig, regions: list[str]) -> list[Finding]:
    allowed = set(cfg.allowed_regions)
    findings: list[Finding] = []
    bad_provider = [r for r in regions if r not in allowed]
    if bad_provider:
        findings.append(
            Finding(
                id="",
                rule="region-not-allowed",
                severity="high",
                resources=[],
                path=[],
                why=(
                    f"Provider region {', '.join(bad_provider)} is outside the allowed regions "
                    f"({', '.join(sorted(allowed))}). Move the workload or update allowed_regions."
                ),
            )
        )
    stray = [(r.address, _resource_region(r.attributes)) for r in resources]
    stray = [(a, reg) for a, reg in stray if reg and reg not in allowed and reg not in bad_provider]
    if stray:
        findings.append(
            Finding(
                id="",
                rule="region-not-allowed",
                severity="high",
                resources=[a for a, _ in stray],
                path=[],
                why=(
                    f"{len(stray)} resource(s) are placed in {', '.join(sorted({g for _, g in stray}))}, "
                    f"outside the allowed regions ({', '.join(sorted(allowed))})."
                ),
            )
        )
    return findings


def _tag_findings(resources: list[ParsedResource], cfg: PreflightConfig) -> list[Finding]:
    required = cfg.required_tags
    missing: dict[str, list[str]] = {}
    for res in resources:
        if res.type not in TAGGABLE_TYPES:
            continue
        keys = _tag_keys(res.attributes)
        if keys is None:
            continue
        gap = [t for t in required if t not in keys]
        if gap:
            missing[res.address] = gap
    if not missing:
        return []
    tags = sorted({t for gap in missing.values() for t in gap})
    return [
        Finding(
            id="",
            rule="missing-required-tags",
            severity="medium",
            resources=sorted(missing),
            path=[],
            why=f"{len(missing)} resource(s) are missing required tag(s): {', '.join(tags)}.",
        )
    ]


def _encryption_findings(resources: list[ParsedResource]) -> list[Finding]:
    findings: list[Finding] = []
    for res in resources:
        if res.type == "aws_db_instance" and res.attributes.get("storage_encrypted") is not True:
            findings.append(_enc(res, "Database", "storage_encrypted = true"))
        elif res.type == "aws_ebs_volume" and res.attributes.get("encrypted") is not True:
            findings.append(_enc(res, "EBS volume", "encrypted = true"))
    return findings


def _enc(res: ParsedResource, kind: str, fix: str) -> Finding:
    return Finding(
        id="",
        rule="encryption-required",
        severity="high",
        resources=[res.address],
        path=[res.address],
        why=f"{kind} {res.address} is not encrypted and policy requires encryption at rest. Set {fix}.",
    )


def _logging_findings(resources: list[ParsedResource], cfg: PreflightConfig) -> list[Finding]:
    """Account-level logging is only knowable from your own policy, so these stay off until configured."""
    findings: list[Finding] = []
    if cfg.require_flow_logs:
        logged = {
            ref_to_address(r)
            for res in resources
            if res.type == "aws_flow_log"
            for refs in res.references.values()
            for r in refs
        }
        for res in resources:
            if res.type == "aws_vpc" and res.address not in logged:
                findings.append(
                    Finding(
                        id="",
                        rule="flow-logs-required",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=f"VPC {res.address} has no aws_flow_log and policy requires flow logs. Add an aws_flow_log with vpc_id = {res.address}.id.",
                    )
                )
    if cfg.require_audit_trail and not any(r.type == "aws_cloudtrail" for r in resources) and resources:
        findings.append(
            Finding(
                id="",
                rule="audit-trail-required",
                severity="medium",
                resources=[],
                path=[],
                why="Policy requires an audit trail but this configuration defines no aws_cloudtrail.",
            )
        )
    return findings


def analyze_policy(
    resources: list[ParsedResource],
    cfg: PreflightConfig,
    regions: list[str] | None = None,
) -> list[Finding]:
    """Return findings for the team policy in `cfg`. Empty when no policy is configured."""
    findings: list[Finding] = []
    if cfg.allowed_regions:
        findings.extend(_region_findings(resources, cfg, regions or []))
    if cfg.required_tags:
        findings.extend(_tag_findings(resources, cfg))
    if cfg.require_encryption:
        findings.extend(_encryption_findings(resources))
    findings.extend(_logging_findings(resources, cfg))
    return findings
