"""Team policy from preflight.yml: allowed regions, required tags, mandatory encryption, ignore."""

import json
from pathlib import Path

from engine.pipeline import analyze_hcl, analyze_plan
from engine.scoring import PreflightConfig

FIXTURES = Path(__file__).parent / "fixtures"


def _plan(name: str) -> dict:
    return json.loads((FIXTURES / "real_plans" / f"{name}.plan.json").read_text(encoding="utf-8"))


def _rules(result) -> list[str]:
    return [f.rule for f in result.findings]


def test_config_parses_policy_keys_and_tolerates_junk():
    cfg = PreflightConfig.from_yaml(
        "allowed_regions: ap-south-1\nrequired_tags: [owner, env]\nrequire_encryption: true\nignore_rules: [gp2-instead-of-gp3]\n"
    )
    assert cfg.allowed_regions == ["ap-south-1"]
    assert cfg.required_tags == ["owner", "env"]
    assert cfg.require_encryption is True
    assert cfg.ignore_rules == ["gp2-instead-of-gp3"]
    junk = PreflightConfig.from_yaml("allowed_regions: 5\nrequired_tags: {a: b}\n")
    assert junk.allowed_regions == [] and junk.required_tags == []


def test_no_policy_means_no_policy_findings():
    result = analyze_plan(_plan("demo3_ai_generated"))
    assert not {"region-not-allowed", "missing-required-tags", "encryption-required"} & set(_rules(result))


def test_region_outside_allowed_list_blocks():
    plan = _plan("demo3_ai_generated")
    ok = analyze_plan(plan, config_yaml="allowed_regions: [ap-south-1]\nblock_on: high\n")
    assert "region-not-allowed" not in _rules(ok)
    bad = analyze_plan(plan, config_yaml="allowed_regions: [eu-west-1]\nblock_on: high\n")
    finding = next(f for f in bad.findings if f.rule == "region-not-allowed")
    assert finding.severity == "high" and "ap-south-1" in finding.why
    assert bad.verdict.decision == "block"


def test_region_is_read_from_hcl_provider_block():
    tf = 'provider "aws" {\n  region = "us-east-1"\n}\nresource "aws_eip" "a" {}\n'
    result = analyze_hcl(tf, config_yaml="allowed_regions: [ap-south-1]\n")
    assert "region-not-allowed" in _rules(result)
    result = analyze_hcl(tf, config_yaml="allowed_regions: [us-east-1]\n")
    assert "region-not-allowed" not in _rules(result)


def test_required_tags_flag_untagged_resources_once():
    result = analyze_plan(_plan("demo3_ai_generated"), config_yaml="required_tags: [owner, env]\n")
    tag = [f for f in result.findings if f.rule == "missing-required-tags"]
    assert len(tag) == 1
    assert tag[0].severity == "medium"
    assert {"aws_db_instance.app", "aws_s3_bucket.uploads"} <= set(tag[0].resources)


def test_required_tags_pass_when_present_in_hcl():
    tf = 'resource "aws_eip" "a" {\n  tags = {\n    owner = "x"\n    env = "prod"\n  }\n}\n'
    result = analyze_hcl(tf, config_yaml="required_tags: [owner, env]\n")
    assert "missing-required-tags" not in _rules(result)
    partial = analyze_hcl(tf.replace('env = "prod"', ""), config_yaml="required_tags: [owner, env]\n")
    assert "missing-required-tags" in _rules(partial)


def test_require_encryption_replaces_builtin_rds_finding_and_covers_ebs():
    tf = (
        'resource "aws_db_instance" "d" {\n  engine = "postgres"\n  instance_class = "db.t3.micro"\n  storage_encrypted = false\n}\n'
        'resource "aws_ebs_volume" "v" {\n  size = 10\n  type = "gp3"\n}\n'
    )
    base = analyze_hcl(tf)
    assert "unencrypted-rds" in _rules(base) and "encryption-required" not in _rules(base)
    strict = analyze_hcl(tf, config_yaml="require_encryption: true\n")
    assert _rules(strict).count("encryption-required") == 2
    assert "unencrypted-rds" not in _rules(strict)
    assert all(f.severity == "high" for f in strict.findings if f.rule == "encryption-required")


def test_ignore_rules_drop_findings_before_the_verdict():
    plan = _plan("demo1_attack_path")
    base = analyze_plan(plan)
    assert "imdsv1-enabled" in _rules(base)
    muted = analyze_plan(plan, config_yaml="ignore_rules: [imdsv1-enabled]\n")
    assert "imdsv1-enabled" not in _rules(muted)
    assert len(muted.findings) == len(base.findings) - 1
