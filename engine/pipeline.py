"""End-to-end deterministic analysis pipeline: plan.json -> PreflightResult."""

from __future__ import annotations

from typing import Any

from engine.analyzers.attack_paths import analyze_attack_paths
from engine.analyzers.cost_traps import analyze_cost_traps
from engine.analyzers.destructive import analyze_destructive
from engine.analyzers.exposure import analyze_exposure
from engine.analyzers.hardening import analyze_hardening
from engine.analyzers.policy import analyze_policy
from engine.analyzers.secrets import analyze_secrets
from engine.analyzers.spend_guard import analyze_python_sources
from engine.graph import build_graph, compute_choke_points, to_graph_data
from engine.verifier_keys import CAPACITY_KEYS
from engine.parser import hcl_regions, parse_hcl, parse_plan, plan_regions
from engine.schema import ADVISORY_RULES, Finding, PRMetadata, ParsedResource, PreflightResult, RiskLevel
from engine.scoring import PreflightConfig, SEVERITY_RANK, score_and_verdict


def _assign_finding_ids(findings: list[Finding]) -> list[Finding]:
    """Sort findings by severity (high -> low) and assign F1, F2, ..."""
    ordered = sorted(findings, key=lambda f: (-SEVERITY_RANK[f.severity], f.rule))
    return [f.model_copy(update={"id": f"F{idx}"}) for idx, f in enumerate(ordered, start=1)]


def _compute_node_risks(findings: list[Finding]) -> dict[str, RiskLevel]:
    """Map each resource node to the highest severity finding touching it."""
    risks: dict[str, RiskLevel] = {}
    for f in findings:
        for res in f.resources:
            current = risks.get(res, "none")
            if current == "none" or SEVERITY_RANK[f.severity] > SEVERITY_RANK[current]:  # type: ignore[index]
                risks[res] = f.severity
    return risks


def analyze_resources(
    resources: list[ParsedResource],
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
    regions: list[str] | None = None,
    extra_findings: list[Finding] | None = None,
) -> PreflightResult:
    """Run graph builder, all deterministic analyzers, and scoring on parsed resources."""
    g = build_graph(resources)
    cfg = PreflightConfig.from_yaml(config_yaml)

    raw_findings: list[Finding] = []
    raw_findings.extend(analyze_attack_paths(g, resources))
    raw_findings.extend(analyze_secrets(resources))
    raw_findings.extend(analyze_hardening(resources))
    raw_findings.extend(analyze_exposure(resources))
    raw_findings.extend(extra_findings or [])
    cost_findings, cost = analyze_cost_traps(resources)
    raw_findings.extend(cost_findings)

    policy_findings = analyze_policy(resources, cfg, regions)
    if any(f.rule == "encryption-required" for f in policy_findings):
        # The policy rule is the stricter version of the built-in check; do not report both.
        covered = {a for f in policy_findings if f.rule == "encryption-required" for a in f.resources}
        raw_findings = [
            f for f in raw_findings if not (f.rule == "unencrypted-rds" and set(f.resources) & covered)
        ]
    raw_findings.extend(policy_findings)
    if cfg.ignore_rules:
        raw_findings = [f for f in raw_findings if f.rule not in cfg.ignore_rules]

    findings = _assign_finding_ids(raw_findings)
    verdict, updated_cost = score_and_verdict(findings, cost, cfg)

    node_risks = _compute_node_risks(findings)
    choke_points, blast_radius = compute_choke_points(g, resources)
    graph_data = to_graph_data(
        g, node_risks=node_risks, choke_points=choke_points, blast_radius=blast_radius
    )

    result = PreflightResult(
        pr=pr or PRMetadata(),
        graph=graph_data,
        findings=findings,
        cost=updated_cost,
        verdict=verdict,
    )
    result._capacity = {
        r.address: {k: r.attributes[k] for k in CAPACITY_KEYS if k in r.attributes} for r in resources
    }
    return result


def analyze_plan(
    plan_data: dict[str, Any],
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
    py_sources: dict[str, str] | None = None,
) -> PreflightResult:
    """Run the full deterministic pipeline on a `terraform show -json` plan dict."""
    return analyze_resources(
        parse_plan(plan_data),
        pr=pr,
        config_yaml=config_yaml,
        regions=plan_regions(plan_data),
        extra_findings=analyze_destructive(plan_data) + analyze_python_sources(py_sources),
    )


def analyze_hcl(
    tf_text: str,
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
    py_sources: dict[str, str] | None = None,
) -> PreflightResult:
    """Run the full deterministic pipeline on raw Terraform HCL (.tf) text."""
    return analyze_resources(
        parse_hcl(tf_text),
        pr=pr,
        config_yaml=config_yaml,
        regions=hcl_regions(tf_text),
        extra_findings=analyze_python_sources(py_sources),
    )


def run_preflight(
    plan_data: dict[str, Any] | None = None,
    tf_text: str = "",
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
    with_ai: bool = False,
    max_fix_rounds: int = 2,
    py_sources: dict[str, str] | None = None,
) -> PreflightResult:
    """Single entrypoint for FastAPI: analyze plan/HCL, optionally explain + self-heal."""
    if plan_data is not None:
        result = analyze_plan(plan_data, pr=pr, config_yaml=config_yaml, py_sources=py_sources)
    elif tf_text:
        result = analyze_hcl(tf_text, pr=pr, config_yaml=config_yaml, py_sources=py_sources)
    else:
        raise ValueError("Either plan_data or tf_text must be provided.")

    fixable = [f for f in result.findings if f.rule not in ADVISORY_RULES]
    if not with_ai or not fixable:
        return result

    from engine.explain import explain_findings
    from engine.verifier import verify_tf_patch

    current_tf = tf_text
    current_findings = fixable
    ai_out = explain_findings(current_findings, tf_text=current_tf)
    first_explanation = ai_out.explanation
    verification = None

    for round_idx in range(1 + max(0, max_fix_rounds)):
        if not ai_out.patch_tf.strip():
            break
        try:
            verification, after_res = verify_tf_patch(
                result, ai_out.patch_tf, config_yaml=config_yaml
            )
        except Exception:
            break

        if verification.passed or round_idx >= max_fix_rounds:
            break

        # Self-heal: feed remaining findings and latest patch back into Gemini.
        current_tf = ai_out.patch_tf
        current_findings = after_res.findings
        next_ai = explain_findings(current_findings, tf_text=current_tf)
        if not next_ai.patch_tf.strip() or next_ai.patch_tf == current_tf:
            break
        ai_out = next_ai.model_copy(
            update={"explanation": first_explanation or next_ai.explanation}
        )

    return result.model_copy(update={"ai": ai_out, "verification": verification})
