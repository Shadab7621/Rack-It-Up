"""Parse Terraform `show -json` plan output (and HCL fallback) into normalized resources."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import hcl2

from engine.schema import ParsedResource

_TF_REF_RE = re.compile(r"aws_[a-z0-9_]+\.[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*")


def _extract_refs(node: Any) -> list[str]:
    """Recursively collect Terraform reference strings from an expressions subtree."""
    refs: list[str] = []
    if isinstance(node, dict):
        if "references" in node and isinstance(node["references"], list):
            refs.extend(r for r in node["references"] if isinstance(r, str))
        for key, value in node.items():
            if key != "references":
                refs.extend(_extract_refs(value))
    elif isinstance(node, list):
        for item in node:
            refs.extend(_extract_refs(item))
    return refs


def _build_config_references(plan: dict[str, Any]) -> dict[str, dict[str, list[str]]]:
    """Map resource address -> {field_name: [referenced_addresses]} from configuration."""
    root_resources = (
        plan.get("configuration", {})
        .get("root_module", {})
        .get("resources", [])
    )
    by_address: dict[str, dict[str, list[str]]] = {}
    for res in root_resources:
        address = res.get("address")
        if not address:
            continue
        exprs = res.get("expressions", {}) or {}
        field_refs: dict[str, list[str]] = {}
        for field, expr in exprs.items():
            refs = _extract_refs(expr)
            if refs:
                field_refs[field] = list(dict.fromkeys(refs))
        by_address[address] = field_refs
    return by_address


def parse_plan(plan_data: dict[str, Any]) -> list[ParsedResource]:
    """Convert a parsed `terraform show -json` dict into a list of ParsedResource."""
    config_refs = _build_config_references(plan_data)
    resources: list[ParsedResource] = []

    for rc in plan_data.get("resource_changes", []):
        change = rc.get("change") or {}
        actions = change.get("actions") or []
        if actions == ["delete"]:
            continue

        address = rc.get("address", "")
        after = change.get("after") or {}
        if not isinstance(after, dict):
            after = {}

        resources.append(
            ParsedResource(
                address=address,
                type=rc.get("type", ""),
                name=rc.get("name", ""),
                actions=actions,
                attributes=after,
                references=config_refs.get(address, {}),
            )
        )

    return resources


def parse_plan_file(path: str | Path) -> list[ParsedResource]:
    """Load a `plan.json` file from disk and parse it."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return parse_plan(data)


def _extract_hcl_refs(value: Any) -> list[str]:
    """Recursively find Terraform `aws_type.name` references in HCL attribute values."""
    refs: list[str] = []
    if isinstance(value, str):
        refs.extend(_TF_REF_RE.findall(value))
    elif isinstance(value, list):
        for item in value:
            refs.extend(_extract_hcl_refs(item))
    elif isinstance(value, dict):
        for v in value.values():
            refs.extend(_extract_hcl_refs(v))
    return refs


def parse_hcl(tf_text: str) -> list[ParsedResource]:
    """Parse raw Terraform HCL (.tf) text into normalized ParsedResource objects."""
    parsed = hcl2.loads(tf_text)
    resources: list[ParsedResource] = []

    for block in parsed.get("resource", []) or []:
        if not isinstance(block, dict):
            continue
        for rtype, instances in block.items():
            if not isinstance(instances, dict):
                continue
            for rname, attrs in instances.items():
                if not isinstance(attrs, dict):
                    continue
                field_refs: dict[str, list[str]] = {}
                for field, val in attrs.items():
                    found = _extract_hcl_refs(val)
                    if found:
                        field_refs[field] = list(dict.fromkeys(found))
                resources.append(
                    ParsedResource(
                        address=f"{rtype}.{rname}",
                        type=rtype,
                        name=rname,
                        actions=["create"],
                        attributes=attrs,
                        references=field_refs,
                    )
                )

    return resources
