"""Compare Infracost's monthly price with Obex's cost estimate on the three demo configs.

Infracost is a separate binary and needs a (free) API key: run `infracost auth login` once.
Run:  python scripts/benchmark_infracost.py path/to/infracost[.exe]
Infracost reads the demo .tf files; Obex reads the matching real plans. Both are converted at Obex's USD->INR rate.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from engine.pipeline import analyze_plan  # noqa: E402
from engine.pricing import USD_TO_INR  # noqa: E402

DEMOS = ["demo1_attack_path", "demo2_cost_trap", "demo3_ai_generated"]


def infracost_usd(binary: str, tf_file: Path) -> float:
    with tempfile.TemporaryDirectory() as tmp:
        shutil.copy(tf_file, Path(tmp) / "main.tf")
        env = {**os.environ, "INFRACOST_SKIP_UPDATE_CHECK": "true"}
        proc = subprocess.run([binary, "breakdown", "--path", tmp, "--format", "json", "--no-color"],
                              capture_output=True, text=True, check=False, env=env)
    out = proc.stdout or proc.stderr
    return float(json.loads(out[out.index("{"):])["totalMonthlyCost"])


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    print(f"{'demo':<22}{'infracost INR/mo':>18}{'obex low':>10}{'expected':>10}{'high':>10}")
    for name in DEMOS:
        usd = infracost_usd(sys.argv[1], ROOT / "tests" / "fixtures" / "demos" / f"{name}.tf")
        plan = json.loads((ROOT / "tests" / "fixtures" / "real_plans" / f"{name}.plan.json").read_text(encoding="utf-8"))
        c = analyze_plan(plan).cost
        print(f"{name:<22}{usd * USD_TO_INR:>18.0f}{c.monthly_low:>10.0f}{c.monthly_expected:>10.0f}{c.monthly_high:>10.0f}")


if __name__ == "__main__":
    main()
