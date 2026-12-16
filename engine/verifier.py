"""Re-run the deterministic engine on a proposed fix to prove findings drop."""

from __future__ import annotations

from typing import Any

from engine.pipeline import analyze_hcl, analyze_plan
from engine.schema import ADVISORY_RULES, PreflightResult, VerificationResult


# Deleting an unused resource is a legitimate fix for these rules only.
REMOVABLE_RULES = {"unattached-eip"}


def _resource_ids(result: PreflightResult) -> set[str]:
    return {n.id for n in result.graph.nodes if n.id != "internet"}


def _scaled_to_zero(before: PreflightResult, after: PreflightResult) -> list[str]:
    """Addresses whose capacity was above zero and a patch set to zero (a fix must not switch a service off)."""
    out: list[str] = []
    for addr, old in before._capacity.items():
        new = after._capacity.get(addr)
        if new is None:
            continue
        for key, value in old.items():
            try:
                if float(value or 0) > 0 and key in new and float(new[key] or 0) == 0:
                    out.append(addr)
                    break
            except (TypeError, ValueError):
                continue
    return sorted(set(out))


def _build_verification(before: PreflightResult, after: PreflightResult) -> VerificationResult:
    """Compare before/after results; a patch that deletes resources to hide findings fails."""
    ids_before, ids_after = _resource_ids(before), _resource_ids(after)
    removable = {r for f in before.findings if f.rule in REMOVABLE_RULES for r in f.resources}
    removed = sorted(ids_before - ids_after - removable)
    removed = sorted(set(removed) | set(_scaled_to_zero(before, after)))
    # Advisory findings (app code, plan actions) are not something a Terraform patch can fix.
    findings_before = sum(1 for f in before.findings if f.rule not in ADVISORY_RULES)
    findings_after = sum(1 for f in after.findings if f.rule not in ADVISORY_RULES)
    cost_delta = round(after.cost.monthly_expected - before.cost.monthly_expected, 2)
    return VerificationResult(
        findings_before=findings_before,
        findings_after=findings_after,
        cost_delta_monthly=cost_delta,
        passed=(findings_after == 0 and not removed),
        resources_before=len(ids_before),
        resources_after=len(ids_after),
        resources_removed=removed,
    )


def verify_tf_patch(
    before: PreflightResult,
    patched_tf: str,
    config_yaml: str | None = None,
) -> tuple[VerificationResult, PreflightResult]:
    """Re-analyze patched Terraform HCL text and return (verification, after_result)."""
    after = analyze_hcl(patched_tf, pr=before.pr, config_yaml=config_yaml)
    return _build_verification(before, after), after


def verify_plan_patch(
    before: PreflightResult,
    patched_plan: dict[str, Any],
    config_yaml: str | None = None,
) -> tuple[VerificationResult, PreflightResult]:
    """Re-analyze a patched `plan.json` dict and return (verification, after_result)."""
    after = analyze_plan(patched_plan, pr=before.pr, config_yaml=config_yaml)
    return _build_verification(before, after), after
