"""End-to-end deterministic analysis pipeline: plan.json -> PreflightResult."""

from __future__ import annotations

from typing import Any

from engine.analyzers.attack_paths import analyze_attack_paths
from engine.analyzers.cost_traps import analyze_cost_traps
from engine.analyzers.secrets import analyze_secrets
from engine.graph import build_graph, to_graph_data
from engine.parser import parse_hcl, parse_plan
from engine.schema import Finding, PRMetadata, ParsedResource, PreflightResult, RiskLevel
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
) -> PreflightResult:
    """Run graph builder, all deterministic analyzers, and scoring on parsed resources."""
    g = build_graph(resources)

    raw_findings: list[Finding] = []
    raw_findings.extend(analyze_attack_paths(g, resources))
    raw_findings.extend(analyze_secrets(resources))
    cost_findings, cost = analyze_cost_traps(resources)
    raw_findings.extend(cost_findings)

    findings = _assign_finding_ids(raw_findings)
    cfg = PreflightConfig.from_yaml(config_yaml)
    verdict, updated_cost = score_and_verdict(findings, cost, cfg)

    node_risks = _compute_node_risks(findings)
    graph_data = to_graph_data(g, node_risks=node_risks)

    return PreflightResult(
        pr=pr or PRMetadata(),
        graph=graph_data,
        findings=findings,
        cost=updated_cost,
        verdict=verdict,
    )


def analyze_plan(
    plan_data: dict[str, Any],
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
) -> PreflightResult:
    """Run the full deterministic pipeline on a `terraform show -json` plan dict."""
    return analyze_resources(parse_plan(plan_data), pr=pr, config_yaml=config_yaml)


def analyze_hcl(
    tf_text: str,
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
) -> PreflightResult:
    """Run the full deterministic pipeline on raw Terraform HCL (.tf) text."""
    return analyze_resources(parse_hcl(tf_text), pr=pr, config_yaml=config_yaml)


def run_preflight(
    plan_data: dict[str, Any] | None = None,
    tf_text: str = "",
    pr: PRMetadata | None = None,
    config_yaml: str | None = None,
    with_ai: bool = False,
) -> PreflightResult:
    """Single entrypoint for FastAPI: analyze plan/HCL, optionally explain + verify patch."""
    if plan_data is not None:
        result = analyze_plan(plan_data, pr=pr, config_yaml=config_yaml)
    elif tf_text:
        result = analyze_hcl(tf_text, pr=pr, config_yaml=config_yaml)
    else:
        raise ValueError("Either plan_data or tf_text must be provided.")

    if not with_ai or not result.findings:
        return result

    from engine.explain import explain_findings
    from engine.verifier import verify_tf_patch

    ai_out = explain_findings(result.findings, tf_text=tf_text)
    verification = None
    if ai_out.patch_tf.strip():
        try:
            verification, _ = verify_tf_patch(result, ai_out.patch_tf, config_yaml=config_yaml)
        except Exception:
            verification = None

    return result.model_copy(update={"ai": ai_out, "verification": verification})
