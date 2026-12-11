"""Unit tests for the Preflight CLI."""

import json
from pathlib import Path

from engine.cli import main

DEMOS = Path(__file__).parent / "fixtures" / "demos"
SAFE_PLAN = Path(__file__).parent / "fixtures" / "safe_app.plan.json"


def test_cli_blocks_demo_tf_and_outputs_valid_json(capsys):
    exit_code = main(
        [
            str(DEMOS / "demo3_ai_generated.tf"),
            "--config",
            str(DEMOS / "preflight.yml"),
            "--json",
        ]
    )
    assert exit_code == 1
    data = json.loads(capsys.readouterr().out)
    assert data["verdict"]["decision"] == "block"
    assert len(data["findings"]) >= 4


def test_cli_allows_safe_plan_with_zero_exit(capsys):
    exit_code = main([str(SAFE_PLAN)])
    assert exit_code == 0
    out = capsys.readouterr().out
    assert "ALLOW" in out
