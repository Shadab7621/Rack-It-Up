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


_INDEX_RE = re.compile(r"\[[^\]]*\]")
_RESOURCE_REF_RE = re.compile(
    r"^((?:module\.[A-Za-z0-9_-]+(?:\[[^\]]*\])?\.)*[a-z][a-z0-9_]*\.[A-Za-z0-9_-]+(?:\[[^\]]*\])?)"
)
_NON_RESOURCE_PREFIXES = ("local.", "data.", "path.", "each.", "count.", "self.", "terraform.")
_MAX_MODULE_DEPTH = 8


def strip_index(address: str) -> str:
    """`module.vpc[0].aws_subnet.p["a"]` -> `module.vpc.aws_subnet.p` (config-level address)."""
    return _INDEX_RE.sub("", address)


def ref_to_address(ref: str) -> str:
    """Normalize a reference such as `module.net.aws_sg.web["a"].id` to its resource address.

    Keeps the module path and any instance index; drops trailing attribute names.
    """
    match = _RESOURCE_REF_RE.match(ref)
    if match:
        return match.group(1)
    parts = ref.split(".")
    if len(parts) >= 2:
        return f"{parts[0]}.{parts[1]}"
    return ref


def _resolve_ref(
    ref: str,
    module: dict[str, Any],
    prefix: str,
    var_map: dict[str, list[str]],
    depth: int,
) -> list[str]:
    """Turn one config reference into fully qualified (module-prefixed) resource references."""
    if depth > _MAX_MODULE_DEPTH:
        return []
    if ref.startswith("var."):
        return list(var_map.get(ref.split(".")[1], []))
    if ref.startswith("module."):
        parts = ref.split(".")
        if len(parts) < 3:
            return []
        name, output = parts[1], parts[2]
        call = (module.get("module_calls") or {}).get(name)
        if not call:
            return []
        child = call.get("module") or {}
        child_prefix = f"{prefix}module.{name}."
        child_vars = _module_call_vars(module, name, prefix, var_map, depth)
        expr = ((child.get("outputs") or {}).get(output) or {}).get("expression") or {}
        out: list[str] = []
        for inner in _extract_refs(expr):
            out.extend(_resolve_ref(inner, child, child_prefix, child_vars, depth + 1))
        return out
    if ref.startswith(_NON_RESOURCE_PREFIXES):
        return []
    return [prefix + ref]


def _module_call_vars(
    module: dict[str, Any],
    name: str,
    prefix: str,
    var_map: dict[str, list[str]],
    depth: int,
) -> dict[str, list[str]]:
    """Map a child module's input variables to the references the caller passes in."""
    call = (module.get("module_calls") or {}).get(name) or {}
    child_vars: dict[str, list[str]] = {}
    for vname, expr in (call.get("expressions") or {}).items():
        refs: list[str] = []
        for r in _extract_refs(expr):
            refs.extend(_resolve_ref(r, module, prefix, var_map, depth + 1))
        if refs:
            child_vars[vname] = list(dict.fromkeys(refs))
    return child_vars


def _walk_module(
    module: dict[str, Any],
    prefix: str,
    var_map: dict[str, list[str]],
    out: dict[str, dict[str, list[str]]],
    depth: int = 0,
) -> None:
    if depth > _MAX_MODULE_DEPTH:
        return
    for res in module.get("resources", []) or []:
        address = res.get("address")
        if not address:
            continue
        field_refs: dict[str, list[str]] = {}
        for field, expr in (res.get("expressions") or {}).items():
            resolved: list[str] = []
            for r in _extract_refs(expr):
                resolved.extend(_resolve_ref(r, module, prefix, var_map, depth))
            if resolved:
                field_refs[field] = list(dict.fromkeys(resolved))
        out[prefix + address] = field_refs
    for name, call in (module.get("module_calls") or {}).items():
        child = (call or {}).get("module") or {}
        child_vars = _module_call_vars(module, name, prefix, var_map, depth)
        _walk_module(child, f"{prefix}module.{name}.", child_vars, out, depth + 1)


def _build_config_references(plan: dict[str, Any]) -> dict[str, dict[str, list[str]]]:
    """Map config-level resource address -> {field_name: [referenced addresses]}.

    Walks the root module and every child module. Child-module addresses carry their
    `module.<name>.` prefix, and references to module inputs/outputs are followed so edges
    that cross a module boundary survive.
    """
    root = plan.get("configuration", {}).get("root_module", {}) or {}
    by_address: dict[str, dict[str, list[str]]] = {}
    _walk_module(root, "", {}, by_address)
    return by_address


def parse_plan(plan_data: dict[str, Any]) -> list[ParsedResource]:
    """Convert a parsed `terraform show -json` dict into a list of ParsedResource."""
    config_refs = _build_config_references(plan_data)
    resources: list[ParsedResource] = []
    instances_by_base: dict[str, list[str]] = {}

    for rc in plan_data.get("resource_changes", []):
        change = rc.get("change") or {}
        actions = change.get("actions") or []
        if actions == ["delete"]:
            continue

        address = rc.get("address", "")
        after = change.get("after") or {}
        if not isinstance(after, dict):
            after = {}

        base = strip_index(address)
        instances_by_base.setdefault(base, []).append(address)
        resources.append(
            ParsedResource(
                address=address,
                type=rc.get("type", ""),
                name=rc.get("name", ""),
                actions=actions,
                attributes=after,
                references=config_refs.get(base, {}),
            )
        )

    for res in resources:
        res.references = {
            field: _expand_instances(refs, instances_by_base)
            for field, refs in res.references.items()
        }

    return resources


def _expand_instances(refs: list[str], instances_by_base: dict[str, list[str]]) -> list[str]:
    """Replace config-level references with the concrete instance addresses in the plan.

    `aws_sg.web` becomes `aws_sg.web["a"]` and `aws_sg.web["b"]` when the plan uses for_each;
    a reference to one instance is kept as that instance.
    """
    out: list[str] = []
    # Terraform lists both `aws_instance.app["a"]` and the bare `aws_instance.app` for one use;
    # when a specific instance is named, the bare form must not widen it to every instance.
    named = {strip_index(ref_to_address(r)) for r in refs if ref_to_address(r) != strip_index(ref_to_address(r))}
    for ref in refs:
        full = ref_to_address(ref)
        base = strip_index(full)
        if full == base and base in named:
            continue
        if full != base and full in instances_by_base.get(base, []):
            out.append(full)
        elif base in instances_by_base:
            out.extend(instances_by_base[base])
        else:
            out.append(full)
    return list(dict.fromkeys(out))


_REGION_RE = re.compile(r"^[a-z]{2}(?:-[a-z]+)+-\d$")


def _region_or_none(value: Any) -> str | None:
    return value if isinstance(value, str) and _REGION_RE.match(value) else None


def plan_regions(plan_data: dict[str, Any]) -> list[str]:
    """Regions the plan's providers are configured for (literal values only)."""
    found: list[str] = []
    configs = (plan_data.get("configuration", {}) or {}).get("provider_config", {}) or {}
    for conf in configs.values():
        region = _region_or_none((((conf or {}).get("expressions") or {}).get("region") or {}).get("constant_value"))
        if region:
            found.append(region)
    return list(dict.fromkeys(found))


def hcl_regions(tf_text: str) -> list[str]:
    """Regions set on `provider "aws"` blocks in raw HCL (literal values only)."""
    found: list[str] = []
    try:
        parsed = hcl2.loads(tf_text)
    except Exception:  # noqa: BLE001 - policy checks must never break analysis
        return found
    for block in parsed.get("provider", []) or []:
        if isinstance(block, dict):
            for attrs in block.values():
                if isinstance(attrs, dict):
                    region = _region_or_none(attrs.get("region"))
                    if region:
                        found.append(region)
    return list(dict.fromkeys(found))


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


_LOCAL_REF_RE = re.compile(r"^\$\{local\.([A-Za-z0-9_-]+)\}$")


def _literal_locals(parsed: dict[str, Any]) -> dict[str, str]:
    """`locals { name = "literal" }` entries whose value is a plain string (no interpolation)."""
    out: dict[str, str] = {}
    for block in parsed.get("locals", []) or []:
        if isinstance(block, dict):
            for name, val in block.items():
                if isinstance(val, str) and "${" not in val:
                    out[name] = val
    return out


def _inline_locals(value: Any, known: dict[str, str]) -> Any:
    """Replace a whole-value `${local.x}` with its literal so secrets kept in locals are still seen."""
    if isinstance(value, str):
        m = _LOCAL_REF_RE.match(value)
        return known[m.group(1)] if m and m.group(1) in known else value
    if isinstance(value, list):
        return [_inline_locals(v, known) for v in value]
    if isinstance(value, dict):
        return {k: _inline_locals(v, known) for k, v in value.items()}
    return value


_WHOLE_REF = re.compile(r"^\$\{\s*([A-Za-z0-9_.\[\]-]+)\s*\}$")


def _variable_defaults(parsed: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for block in parsed.get("variable", []) or []:
        if isinstance(block, dict):
            for name, spec in block.items():
                if isinstance(spec, dict) and "default" in spec:
                    out["var." + name] = spec["default"]
    for block in parsed.get("locals", []) or []:
        if isinstance(block, dict):
            for name, val in block.items():
                if not (isinstance(val, str) and "${" in val):
                    out["local." + name] = val
    return out


def _subst_iter(value: Any, it: str, key: Any, item: Any) -> Any:
    if isinstance(value, str):
        m = _WHOLE_REF.match(value)
        if m and m.group(1) == f"{it}.value":
            return item
        if m and m.group(1) == f"{it}.key":
            return key
        return value
    if isinstance(value, list):
        return [_subst_iter(v, it, key, item) for v in value]
    if isinstance(value, dict):
        return {k: _subst_iter(v, it, key, item) for k, v in value.items()}
    return value


def _expand_dynamic(attrs: dict[str, Any], defaults: dict[str, Any]) -> dict[str, Any]:
    """Turn `dynamic "x" { for_each = ...  content {...} }` into ordinary `x` blocks.

    A for_each that is a literal or a variable/local with a default is expanded per item. One that cannot be
    resolved is expanded once with its content as written, and the resource is marked so a finding is raised.
    """
    blocks = attrs.get("dynamic")
    if not isinstance(blocks, list):
        return attrs
    attrs = {k: v for k, v in attrs.items() if k != "dynamic"}
    unresolved: list[str] = []
    for entry in blocks:
        if not isinstance(entry, dict):
            continue
        for name, spec in entry.items():
            if not isinstance(spec, dict):
                continue
            content = spec.get("content")
            content = content[0] if isinstance(content, list) and content else content
            if not isinstance(content, dict):
                continue
            it = name
            if isinstance(spec.get("iterator"), str):
                m = _WHOLE_REF.match(spec["iterator"])
                it = m.group(1) if m else spec["iterator"]
            source = spec.get("for_each")
            if isinstance(source, str):
                m = _WHOLE_REF.match(source)
                source = defaults.get(m.group(1)) if m else None
            if isinstance(source, dict):
                pairs = list(source.items())
            elif isinstance(source, list):
                pairs = list(enumerate(source))
            else:
                pairs = []
            new = attrs.setdefault(name, [])
            if not isinstance(new, list):
                new = attrs[name] = [new]
            if pairs:
                for key, item in pairs:
                    new.append(_subst_iter(content, it, key, item))
            else:
                new.append(content)
                unresolved.append(name)
    if unresolved:
        attrs["_unexpanded_dynamic"] = unresolved
    return attrs


def parse_hcl(tf_text: str) -> list[ParsedResource]:
    """Parse raw Terraform HCL (.tf) text into normalized ParsedResource objects."""
    parsed = hcl2.loads(tf_text)
    resources: list[ParsedResource] = []
    known_locals = _literal_locals(parsed)
    defaults = _variable_defaults(parsed)

    for block in parsed.get("resource", []) or []:
        if not isinstance(block, dict):
            continue
        for rtype, instances in block.items():
            if not isinstance(instances, dict):
                continue
            for rname, attrs in instances.items():
                if not isinstance(attrs, dict):
                    continue
                attrs = _expand_dynamic(attrs, defaults)
                if known_locals:
                    attrs = _inline_locals(attrs, known_locals)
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
