"""A real `terraform plan` on a modular config: 3 modules, for_each instances, cross-module wiring.

Fixture: tests/fixtures/modular/ (Terraform 1.17, AWS provider 5.x, dummy credentials).
Regenerate: cd tests/fixtures/modular && terraform init -backend=false &&
terraform plan -out=plan.bin && terraform show -json plan.bin > plan.json
"""

import json
from pathlib import Path

import networkx as nx

from engine.graph import build_graph
from engine.parser import parse_plan
from engine.pipeline import analyze_plan

PLAN = json.loads((Path(__file__).parent / "fixtures" / "modular" / "plan.json").read_text(encoding="utf-8"))
LB = "module.network.aws_lb.web"
DB = "module.data.aws_db_instance.users"
INSTANCE_A = 'module.compute.aws_instance.app["a"]'
ROLE = "module.compute.aws_iam_role.app"


def test_every_resource_is_read_from_inside_modules():
    resources = parse_plan(PLAN)
    assert len(resources) == 12
    assert all(r.address.startswith("module.") for r in resources)
    assert {'module.compute.aws_instance.app["a"]', 'module.compute.aws_instance.app["b"]'} <= {r.address for r in resources}


def test_attack_path_crosses_three_modules():
    result = analyze_plan(PLAN)
    path = next(f for f in result.findings if f.rule == "attack-path")
    assert path.path == ["internet", LB, INSTANCE_A, ROLE, DB]
    assert result.verdict.decision == "block"
    assert result.graph.choke_points == [f"{ROLE} -> {DB}"]


def test_each_attachment_points_at_its_own_instance_only():
    refs = {r.address: r.references["target_id"] for r in parse_plan(PLAN) if "target_id" in r.references}
    assert refs["module.compute.aws_lb_target_group_attachment.a"] == ['module.compute.aws_instance.app["a"]']
    assert refs["module.compute.aws_lb_target_group_attachment.b"] == ['module.compute.aws_instance.app["b"]']


def test_module_input_and_output_wiring_becomes_graph_edges():
    g = build_graph(parse_plan(PLAN))
    # security group lives in `network`, is passed to `compute` through var.sg_id
    assert g.has_edge("module.network.aws_security_group.web", INSTANCE_A)
    assert nx.has_path(g, "internet", DB)


def test_policy_works_on_module_resources():
    ok = analyze_plan(PLAN, config_yaml="allowed_regions: [ap-south-1]\nrequired_tags: [owner]\n")
    tags = next(f for f in ok.findings if f.rule == "missing-required-tags")
    assert "module.data.aws_db_instance.users" in tags.resources
    assert "region-not-allowed" not in [f.rule for f in ok.findings]
    bad = analyze_plan(PLAN, config_yaml="allowed_regions: [eu-west-1]\n")
    assert "region-not-allowed" in [f.rule for f in bad.findings]
