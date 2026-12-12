"""Generate a GitHub PR Markdown comment with Mermaid attack-path diagram and verified patch."""

from __future__ import annotations

from engine.schema import PreflightResult


def _mermaid_id(node_id: str) -> str:
    return node_id.replace(".", "_").replace("-", "_")


def _render_mermaid(result: PreflightResult) -> str:
    if not result.graph.edges:
        return ""
    lines = ["```mermaid", "flowchart LR"]
    risk_map = {n.id: n.risk for n in result.graph.nodes}
    seen_nodes: set[str] = set()

    for edge in result.graph.edges:
        src_id = _mermaid_id(edge.from_node)
        dst_id = _mermaid_id(edge.to)
        if edge.from_node not in seen_nodes:
            lines.append(f'  {src_id}["{edge.from_node}"]')
            seen_nodes.add(edge.from_node)
        if edge.to not in seen_nodes:
            lines.append(f'  {dst_id}["{edge.to}"]')
            seen_nodes.add(edge.to)
        label = f"|{edge.label}|" if edge.label else ""
        lines.append(f"  {src_id} -->{label} {dst_id}")

    high_nodes = [_mermaid_id(nid) for nid, risk in risk_map.items() if risk == "high"]
    if high_nodes:
        lines.append("  classDef highRisk fill:#fde8e8,stroke:#c81e1e,color:#7f1d1d;")
        lines.append(f"  class {','.join(high_nodes)} highRisk;")
    lines.append("```")
    return "\n".join(lines)


def render_pr_comment(result: PreflightResult, dashboard_url: str = "") -> str:
    """Render a complete GitHub PR comment from a PreflightResult."""
    badge = "BLOCKED" if result.verdict.decision == "block" else "ALLOWED"
    icon = "🔴" if result.verdict.decision == "block" else "🟢"
    lines: list[str] = [
        f"## {icon} Obex Gatekeeper: **{badge}** (Risk Score: `{result.verdict.risk_score}/100`)",
        "",
    ]

    if dashboard_url:
        lines.append(f"[View Interactive Attack-Path Graph]({dashboard_url})")
        lines.append("")

    mermaid = _render_mermaid(result)
    if mermaid:
        lines.append("### Infrastructure & Attack-Path Graph")
        lines.append(mermaid)
        if result.graph.choke_points or result.graph.blast_radius:
            lines.append(
                f"- **Blast Radius:** `{result.graph.blast_radius}` reachable resource(s) from internet"
            )
            if result.graph.choke_points:
                cuts = ", ".join(f"`{c}`" for c in result.graph.choke_points)
                lines.append(f"- **Minimum Cut-Edge Fix:** severing {cuts} breaks all attack paths")
        lines.append("")

    lines.append("### Cost & Runway Impact")
    lines.append(
        f"| Low ({result.cost.currency}/mo) | Expected ({result.cost.currency}/mo) | "
        f"High ({result.cost.currency}/mo) | Runway |"
    )
    lines.append("|---:|---:|---:|---|")
    runway = (
        f"{result.cost.runway_months_before} mo -> **{result.cost.runway_months_after} mo**"
        if result.cost.runway_months_before is not None and result.cost.runway_months_after is not None
        else "N/A"
    )
    lines.append(
        f"| {result.cost.monthly_low:,.0f} | **{result.cost.monthly_expected:,.0f}** | "
        f"{result.cost.monthly_high:,.0f} | {runway} |"
    )
    lines.append("")

    if result.findings:
        lines.append(f"### Findings ({len(result.findings)})")
        lines.append("| ID | Severity | Rule | Details |")
        lines.append("|---|---|---|---|")
        for f in result.findings:
            lines.append(f"| `{f.id}` | **{f.severity.upper()}** | `{f.rule}` | {f.why} |")
        lines.append("")
    else:
        lines.append("### Findings\nNo security, secret, or cost findings detected.")
        lines.append("")

    if result.ai and result.ai.explanation:
        lines.append("### AI Explanation & Verified Fix")
        lines.append(result.ai.explanation)
        lines.append("")

    if result.verification:
        v = result.verification
        status = "VERIFIED FIX (0 remaining risks)" if v.passed else "PARTIALLY FIXED"
        lines.append(
            f"**Verification:** `{status}` — **{v.findings_before} -> {v.findings_after} findings** "
            f"(Cost delta: `{v.cost_delta_monthly:+,.0f} {result.cost.currency}/mo`)"
        )
        if v.resources_removed:
            lines.append(f"**Rejected:** the patch deleted resources instead of fixing them: `{', '.join(v.resources_removed)}`")
        elif v.resources_before:
            added = max(0, v.resources_after - v.resources_before)
            kept = v.resources_before
            lines.append(f"**Resources preserved:** `{kept}/{kept}`" + (f" (+{added} added by the fix)" if added else ""))
        lines.append("")

    if result.ai and result.ai.patch_tf.strip():
        lines.append("<details>")
        lines.append("<summary>Proposed Verified Terraform Patch (.tf)</summary>")
        lines.append("")
        lines.append("```hcl")
        lines.append(result.ai.patch_tf.strip())
        lines.append("```")
        lines.append("</details>")

    return "\n".join(lines)
