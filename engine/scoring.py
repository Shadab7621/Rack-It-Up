"""Deterministic risk scoring, runway impact, and block/allow verdict engine."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import yaml

from engine.schema import CostEstimate, Finding, Severity, Verdict

SEVERITY_WEIGHTS: dict[Severity, int] = {
    "high": 35,
    "medium": 15,
    "low": 5,
}
SEVERITY_RANK: dict[Severity, int] = {"low": 1, "medium": 2, "high": 3}
# Attack paths ranking above this exploitability score weigh more than a flat "high".
EXPLOIT_BASELINE = 5
EXPLOIT_WEIGHT = 4
MAX_FINDING_WEIGHT = 95


def finding_weight(f: Finding) -> int:
    """Severity weight, boosted for highly exploitable attack paths (public entry + admin role...)."""
    bonus = max(0, f.exploitability - EXPLOIT_BASELINE) * EXPLOIT_WEIGHT
    return min(MAX_FINDING_WEIGHT, SEVERITY_WEIGHTS[f.severity] + bonus)


def combine_risk(weights: list[int]) -> int:
    """Noisy-OR: independent risks compound but never exceed 100 (no flat saturation)."""
    safe = 1.0
    for w in weights:
        safe *= 1 - w / 100
    return round((1 - safe) * 100)


def _str_list(value: Any) -> list[str]:
    """Accept a YAML list or a single string and return clean strings."""
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if str(v).strip()]


@dataclass
class PreflightConfig:
    """Team policy loaded from `preflight.yml` in the target repo."""

    monthly_budget: float | None = None
    cash_balance: float | None = None
    monthly_burn: float | None = None
    block_on: Severity = "high"
    approved: bool = False
    allowed_regions: list[str] = field(default_factory=list)
    required_tags: list[str] = field(default_factory=list)
    require_encryption: bool = False
    require_flow_logs: bool = False
    require_audit_trail: bool = False
    ignore_rules: list[str] = field(default_factory=list)

    @classmethod
    def from_yaml(cls, raw_yaml: str | None) -> "PreflightConfig":
        if not raw_yaml:
            return cls()
        data: dict[str, Any] = yaml.safe_load(raw_yaml) or {}
        block_on = str(data.get("block_on", "high")).lower()
        if block_on not in SEVERITY_RANK:
            block_on = "high"
        return cls(
            monthly_budget=data.get("monthly_budget"),
            cash_balance=data.get("cash_balance"),
            monthly_burn=data.get("monthly_burn"),
            block_on=block_on,  # type: ignore[arg-type]
            approved=bool(data.get("approved", False)),
            allowed_regions=_str_list(data.get("allowed_regions")),
            required_tags=_str_list(data.get("required_tags")),
            require_encryption=bool(data.get("require_encryption", False)),
            require_flow_logs=bool(data.get("require_flow_logs", False)),
            require_audit_trail=bool(data.get("require_audit_trail", False)),
            ignore_rules=_str_list(data.get("ignore_rules")),
        )


def compute_runway(cost: CostEstimate, cfg: PreflightConfig) -> CostEstimate:
    """Populate `runway_months_before` and `runway_months_after` when burn & cash are set."""
    if not cfg.cash_balance or not cfg.monthly_burn or cfg.monthly_burn <= 0:
        return cost

    before = round(cfg.cash_balance / cfg.monthly_burn, 2)
    after = round(cfg.cash_balance / (cfg.monthly_burn + cost.monthly_expected), 2)
    return cost.model_copy(
        update={
            "runway_months_before": before,
            "runway_months_after": after,
        }
    )


def score_and_verdict(
    findings: list[Finding],
    cost: CostEstimate,
    cfg: PreflightConfig | None = None,
) -> tuple[Verdict, CostEstimate]:
    """Compute risk score, runway impact, and deterministic block/allow verdict."""
    cfg = cfg or PreflightConfig()
    updated_cost = compute_runway(cost, cfg)

    risk_score = combine_risk([finding_weight(f) for f in findings])

    threshold = SEVERITY_RANK[cfg.block_on]
    blocking_reasons = [f.id for f in findings if SEVERITY_RANK[f.severity] >= threshold]

    over_budget = (
        cfg.monthly_budget is not None and updated_cost.monthly_expected > cfg.monthly_budget
    )
    if over_budget:
        blocking_reasons.append("budget-exceeded")

    decision = "block" if (blocking_reasons and not cfg.approved) else "allow"
    verdict = Verdict(decision=decision, risk_score=risk_score, reasons=blocking_reasons)
    return verdict, updated_cost
