"""False-positive guard: correctly hardened Terraform must produce zero findings."""
import glob

import pytest

from engine.pipeline import analyze_hcl

FILES = sorted(glob.glob("tests/fixtures/hardened/*.tf"))


def test_fixtures_exist():
    assert len(FILES) >= 7


@pytest.mark.parametrize("path", FILES)
def test_hardened_has_no_findings(path):
    r = analyze_hcl(open(path, encoding="utf-8").read())
    assert r.findings == [] and r.verdict.decision == "allow"
