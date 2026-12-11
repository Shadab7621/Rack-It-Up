"""Integration tests for the 3 scripted demo scenarios and run_preflight."""

from pathlib import Path

from engine.pipeline import analyze_hcl, run_preflight

DEMOS = Path(__file__).parent / "fixtures" / "demos"


def test_demo1_attack_path_blocks():
    cfg = (DEMOS / "preflight.yml").read_text(encoding="utf-8")
    tf = (DEMOS / "demo1_attack_path.tf").read_text(encoding="utf-8")
    res = analyze_hcl(tf, config_yaml=cfg)
    assert res.verdict.decision == "block"
    assert any(f.rule == "attack-path" for f in res.findings)


def test_demo2_cost_trap_exceeds_budget_and_hits_runway():
    cfg = (DEMOS / "preflight.yml").read_text(encoding="utf-8")
    tf = (DEMOS / "demo2_cost_trap.tf").read_text(encoding="utf-8")
    res = run_preflight(tf_text=tf, config_yaml=cfg, with_ai=False)
    assert res.verdict.decision == "block"
    assert "budget-exceeded" in res.verdict.reasons
    assert res.cost.runway_months_before is not None
    assert res.cost.runway_months_after < res.cost.runway_months_before
    rules = {f.rule for f in res.findings}
    assert {"nat-gateway-cost-trap", "oversized-instance", "gp2-instead-of-gp3", "unattached-eip"} <= rules


def test_demo3_ai_generated_catches_secrets_ssh_and_public_s3_db():
    cfg = (DEMOS / "preflight.yml").read_text(encoding="utf-8")
    tf = (DEMOS / "demo3_ai_generated.tf").read_text(encoding="utf-8")
    res = analyze_hcl(tf, config_yaml=cfg)
    assert res.verdict.decision == "block"
    rules = {f.rule for f in res.findings}
    assert {"open-sensitive-port", "public-db", "hardcoded-secret-attr", "public-s3-bucket"} <= rules
