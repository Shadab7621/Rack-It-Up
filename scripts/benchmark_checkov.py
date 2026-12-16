"""Reproduce docs/BENCHMARK.md: run Checkov and Obex on the three demo plans.

Setup (Checkov is not an Obex dependency). Use a separate virtualenv: Checkov installs its own
fork of the HCL parser (bc-python-hcl2) that overwrites python-hcl2 and breaks Obex's .tf parsing.
    python -m venv .bench-venv && .bench-venv/bin/pip install checkov -r requirements.txt
Run:                                        python scripts/benchmark_checkov.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from engine.pipeline import analyze_plan  # noqa: E402

PLANS = ROOT / "tests" / "fixtures" / "real_plans"
DEMOS = ["demo1_attack_path", "demo2_cost_trap", "demo3_ai_generated"]
RUNNER = "import sys;from checkov.main import Checkov;sys.exit(Checkov().run())"


def checkov_failed(plan_path: Path) -> list[dict]:
    proc = subprocess.run(
        [sys.executable, "-c", RUNNER, "-f", str(plan_path), "--framework", "terraform_plan",
         "--compact", "--quiet", "-o", "json"],
        capture_output=True, text=True, check=False,
    )
    data = json.loads(proc.stdout)
    data = data[0] if isinstance(data, list) else data
    return data["results"]["failed_checks"]


def main() -> None:
    print(f"{'demo':<22}{'checkov failed':>15}{'obex findings':>15}  obex verdict / risk / cost INR/mo")
    for name in DEMOS:
        plan_path = PLANS / f"{name}.plan.json"
        failed = checkov_failed(plan_path)
        result = analyze_plan(json.loads(plan_path.read_text(encoding="utf-8")))
        print(
            f"{name:<22}{len(failed):>15}{len(result.findings):>15}  "
            f"{result.verdict.decision} / {result.verdict.risk_score} / {result.cost.monthly_expected:.0f}"
        )
        for check_id in sorted({f['check_id'] for f in failed}):
            print(f"    checkov {check_id}")


if __name__ == "__main__":
    main()
