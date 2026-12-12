"""Tests for hardening rules and exploitability-aware scoring."""

from pathlib import Path

from engine.analyzers.hardening import analyze_hardening
from engine.parser import parse_hcl
from engine.pipeline import analyze_hcl
from engine.scoring import combine_risk

DEMOS = Path(__file__).parent / "fixtures" / "demos"


def _rules(tf: str) -> set[str]:
    return {f.rule for f in analyze_hardening(parse_hcl(tf))}


def test_iam_admin_inline_policy_and_managed_attachment():
    inline = '''
resource "aws_iam_role_policy" "p" {
  role   = "r"
  policy = jsonencode({ Statement = [{ Effect = "Allow", Action = "*", Resource = "*" }] })
}'''
    attach = 'resource "aws_iam_role_policy_attachment" "a" {\n  role = "r"\n  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"\n}'
    scoped = '''
resource "aws_iam_role_policy" "p" {
  role   = "r"
  policy = jsonencode({ Statement = [{ Effect = "Allow", Action = ["s3:GetObject"], Resource = "*" }] })
}'''
    assert "iam-admin-policy" in _rules(inline)
    assert "iam-admin-policy" in _rules(attach)
    assert "iam-admin-policy" not in _rules(scoped)


def test_unencrypted_rds_and_fix():
    assert "unencrypted-rds" in _rules('resource "aws_db_instance" "d" {\n  engine = "postgres"\n}')
    assert "unencrypted-rds" not in _rules('resource "aws_db_instance" "d" {\n  storage_encrypted = true\n}')


def test_imdsv1_flagged_until_tokens_required():
    assert "imdsv1-enabled" in _rules('resource "aws_instance" "i" {\n  ami = "a"\n}')
    fixed = 'resource "aws_instance" "i" {\n  ami = "a"\n  metadata_options {\n    http_tokens = "required"\n  }\n}'
    assert "imdsv1-enabled" not in _rules(fixed)


def test_exploitable_attack_path_outscores_flat_findings():
    cfg = (DEMOS / "preflight.yml").read_text(encoding="utf-8")
    demo1 = analyze_hcl((DEMOS / "demo1_attack_path.tf").read_text(encoding="utf-8"), config_yaml=cfg)
    path = next(f for f in demo1.findings if f.rule == "attack-path")
    assert path.exploitability > 5
    assert demo1.verdict.risk_score >= 85
    assert combine_risk([35]) == 35
    assert combine_risk([35, 35, 35, 35]) < 100


def test_nat_cost_trap_cleared_by_vpc_endpoint_and_cost_drops():
    nat = 'resource "aws_nat_gateway" "n" {\n  subnet_id = "s"\n}\n'
    endpoint = 'resource "aws_vpc_endpoint" "s3" {\n  service_name = "com.amazonaws.ap-south-1.s3"\n}\n'
    before, after = analyze_hcl(nat), analyze_hcl(nat + endpoint)
    assert "nat-gateway-cost-trap" in {f.rule for f in before.findings}
    assert "nat-gateway-cost-trap" not in {f.rule for f in after.findings}
    assert after.cost.monthly_expected < before.cost.monthly_expected
