"""Unit tests for scoring, runway impact, and full pipeline."""

import json
from pathlib import Path

from engine.pipeline import analyze_plan
from engine.schema import CostEstimate, Finding
from engine.scoring import PreflightConfig, score_and_verdict

FIXTURES = Path(__file__).parent / "fixtures"


def test_scoring_blocks_high_finding_and_computes_runway():
    findings = [
        Finding(id="F1", rule="attack-path", severity="high", resources=["aws_db_instance.users"], why="bad")
    ]
    cost = CostEstimate(monthly_low=3000, monthly_expected=5000, monthly_high=10000)
    cfg = PreflightConfig.from_yaml(
        "monthly_budget: 20000\ncash_balance: 100000\nmonthly_burn: 20000\nblock_on: high\n"
    )
    verdict, updated_cost = score_and_verdict(findings, cost, cfg)
    assert verdict.decision == "block"
    assert verdict.risk_score == 35
    assert verdict.reasons == ["F1"]
    assert updated_cost.runway_months_before == 5.0
    assert updated_cost.runway_months_after == 4.0


def test_full_pipeline_on_attack_path_and_safe_fixtures():
    bad_plan = json.loads((FIXTURES / "attack_path.plan.json").read_text(encoding="utf-8"))
    bad_res = analyze_plan(bad_plan)
    assert bad_res.verdict.decision == "block"
    assert bad_res.findings[0].id == "F1"

    safe_plan = json.loads((FIXTURES / "safe_app.plan.json").read_text(encoding="utf-8"))
    safe_res = analyze_plan(safe_plan)
    assert safe_res.verdict.decision == "allow"
    assert safe_res.findings == []
