"""Command-line interface for running Preflight locally or in CI."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from engine.pipeline import run_preflight
from engine.report import render_pr_comment
from engine.schema import PreflightResult


def _load_dotenv(dotenv_path: Path) -> None:
    """Load key=value pairs from .env into os.environ if not already set."""
    if not dotenv_path.exists():
        return
    for line in dotenv_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


def _format_summary(res: PreflightResult) -> str:
    lines = [
        f"Preflight Verdict: {res.verdict.decision.upper()} (risk score: {res.verdict.risk_score}/100)",
        f"Monthly Cost ({res.cost.currency}): low={res.cost.monthly_low:.0f}, "
        f"expected={res.cost.monthly_expected:.0f}, high={res.cost.monthly_high:.0f}",
    ]
    if res.cost.runway_months_before is not None and res.cost.runway_months_after is not None:
        lines.append(
            f"Runway Impact: {res.cost.runway_months_before} mo -> {res.cost.runway_months_after} mo"
        )
    if res.findings:
        lines.append(f"Findings ({len(res.findings)}):")
        for f in res.findings:
            lines.append(f"  - [{f.id}] ({f.severity.upper()}) {f.rule}: {f.why}")
    else:
        lines.append("Findings: 0")
    if res.ai:
        lines.append(f"AI Explanation: {res.ai.explanation}")
    if res.verification:
        v = res.verification
        status = "PASSED" if v.passed else "PARTIAL"
        lines.append(
            f"Verification ({status}): {v.findings_before} -> {v.findings_after} findings "
            f"(cost delta: {v.cost_delta_monthly:+.0f} {res.cost.currency}/mo)"
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Preflight Terraform PR gatekeeper CLI")
    parser.add_argument("target", help="Path to a .tf file or terraform show -json .json file")
    parser.add_argument("--config", help="Optional path to preflight.yml", default=None)
    parser.add_argument("--ai", action="store_true", help="Run Gemini explanation + verifier")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Print Section 6 JSON")
    parser.add_argument("--markdown", action="store_true", help="Print GitHub PR Markdown report")
    parser.add_argument("--no-fail", action="store_true", help="Always exit 0 even when blocked")
    args = parser.parse_args(argv)

    _load_dotenv(Path.cwd() / ".env")

    target_path = Path(args.target)
    if not target_path.exists():
        print(f"Error: file not found: {target_path}", file=sys.stderr)
        return 2

    config_yaml = Path(args.config).read_text(encoding="utf-8") if args.config else None
    raw = target_path.read_text(encoding="utf-8")

    if target_path.suffix.lower() == ".json":
        result = run_preflight(plan_data=json.loads(raw), config_yaml=config_yaml, with_ai=args.ai)
    else:
        result = run_preflight(tf_text=raw, config_yaml=config_yaml, with_ai=args.ai)

    if args.as_json:
        print(result.model_dump_json(indent=2, by_alias=True))
    elif args.markdown:
        print(render_pr_comment(result))
    else:
        print(_format_summary(result))

    if result.verdict.decision == "block" and not args.no_fail:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
