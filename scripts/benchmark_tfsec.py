"""Run tfsec on the three demo .tf files and print Obex's numbers next to it.

tfsec is a single binary (https://github.com/aquasecurity/tfsec/releases), not a Python dependency.
Run:  python scripts/benchmark_tfsec.py path/to/tfsec[.exe]
tfsec reads Terraform source, so it gets tests/fixtures/demos/*.tf; Obex gets the matching real plans.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from engine.pipeline import analyze_plan  # noqa: E402

DEMOS = ["demo1_attack_path", "demo2_cost_trap", "demo3_ai_generated"]


def tfsec_results(binary: str, tf_file: Path) -> list[dict]:
    with tempfile.TemporaryDirectory() as tmp:
        shutil.copy(tf_file, Path(tmp) / "main.tf")
        proc = subprocess.run([binary, tmp, "--format", "json", "--no-colour", "--soft-fail"],
                              capture_output=True, text=True, check=False)
    return json.loads(proc.stdout).get("results") or []


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    print(f"{'demo':<22}{'tfsec findings':>15}{'obex findings':>15}  tfsec severities / obex verdict")
    for name in DEMOS:
        found = tfsec_results(sys.argv[1], ROOT / "tests" / "fixtures" / "demos" / f"{name}.tf")
        plan = json.loads((ROOT / "tests" / "fixtures" / "real_plans" / f"{name}.plan.json").read_text(encoding="utf-8"))
        result = analyze_plan(plan)
        sev = dict(Counter(f["severity"] for f in found))
        print(f"{name:<22}{len(found):>15}{len(result.findings):>15}  {sev} / {result.verdict.decision} {result.verdict.risk_score}")


if __name__ == "__main__":
    main()
