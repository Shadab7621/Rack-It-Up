"""Real `terraform show -json` output (Terraform 1.17, AWS provider 5.x, dummy creds) must match the HCL path."""

import json
from pathlib import Path

import pytest

from engine.pipeline import analyze_hcl, analyze_plan

FIX = Path(__file__).parent / "fixtures"
DEMOS = ["demo1_attack_path", "demo2_cost_trap", "demo3_ai_generated"]


@pytest.mark.parametrize("name", DEMOS)
def test_real_plan_json_matches_hcl_analysis(name):
    cfg = (FIX / "demos" / "preflight.yml").read_text(encoding="utf-8")
    plan = json.loads((FIX / "real_plans" / f"{name}.plan.json").read_text(encoding="utf-8"))
    from_plan = analyze_plan(plan, config_yaml=cfg)
    from_hcl = analyze_hcl((FIX / "demos" / f"{name}.tf").read_text(encoding="utf-8"), config_yaml=cfg)
    key = lambda r: sorted((f.rule, tuple(f.resources)) for f in r.findings)
    assert key(from_plan) == key(from_hcl)
    assert from_plan.verdict.decision == from_hcl.verdict.decision == "block"
    assert from_plan.verdict.risk_score == from_hcl.verdict.risk_score
    assert from_plan.cost.monthly_expected == from_hcl.cost.monthly_expected
