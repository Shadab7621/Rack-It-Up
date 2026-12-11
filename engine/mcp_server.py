"""Preflight MCP server exposing Terraform analysis and fix verification to AI agents."""

from __future__ import annotations

from typing import Any

from mcp.server.mcpserver import MCPServer

from engine.pipeline import analyze_hcl, run_preflight
from engine.verifier import verify_tf_patch

mcp = MCPServer("preflight")


@mcp.tool()
def analyze_terraform(
    tf_text: str,
    config_yaml: str = "",
    with_ai: bool = False,
) -> dict[str, Any]:
    """Analyze Terraform HCL for attack paths, cost traps, secrets, and choke points."""
    result = run_preflight(
        tf_text=tf_text,
        config_yaml=config_yaml or None,
        with_ai=with_ai,
    )
    return result.model_dump(by_alias=True)


@mcp.tool()
def verify_fix(
    original_tf: str,
    patched_tf: str,
    config_yaml: str = "",
) -> dict[str, Any]:
    """Verify that a patched Terraform config eliminates deterministic findings."""
    cfg = config_yaml or None
    before = analyze_hcl(original_tf, config_yaml=cfg)
    verification, after = verify_tf_patch(before, patched_tf, config_yaml=cfg)
    return {
        **verification.model_dump(),
        "decision_after": after.verdict.decision,
        "remaining_findings": [f.model_dump() for f in after.findings],
    }


if __name__ == "__main__":
    mcp.run()
