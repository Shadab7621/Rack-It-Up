"""Terraform modules, count and for_each must not break reference resolution."""

import copy
import json
from pathlib import Path

import networkx as nx

from engine.graph import build_graph
from engine.parser import parse_plan, ref_to_address, strip_index

FIXTURES = Path(__file__).parent / "fixtures"


def _base_plan() -> dict:
    return json.loads((FIXTURES / "attack_path.plan.json").read_text(encoding="utf-8"))


def _into_module(plan: dict, name: str = "app") -> dict:
    """Move the whole flat plan into a single child module."""
    plan = copy.deepcopy(plan)
    root = plan["configuration"]["root_module"]
    plan["configuration"]["root_module"] = {
        "module_calls": {name: {"expressions": {}, "module": root}}
    }
    for rc in plan["resource_changes"]:
        rc["module_address"] = f"module.{name}"
        rc["address"] = f"module.{name}.{rc['address']}"
    return plan


def test_address_helpers():
    assert strip_index('module.vpc[0].aws_subnet.p["a.b"]') == "module.vpc.aws_subnet.p"
    assert ref_to_address("aws_security_group.web.id") == "aws_security_group.web"
    assert (
        ref_to_address('module.net["x"].aws_security_group.web["a.b"].id')
        == 'module.net["x"].aws_security_group.web["a.b"]'
    )


def test_resources_inside_a_module_keep_their_edges():
    resources = parse_plan(_into_module(_base_plan()))
    assert len(resources) == 10
    g = build_graph(resources)
    assert nx.has_path(g, "internet", "module.app.aws_db_instance.users")
    chain = [
        "internet",
        "module.app.aws_lb.web",
        "module.app.aws_instance.app",
        "module.app.aws_iam_role.app",
        "module.app.aws_db_instance.users",
    ]
    assert chain in list(nx.all_simple_paths(g, "internet", chain[-1]))


def test_for_each_instances_are_resolved_to_their_own_addresses():
    plan = _into_module(_base_plan())
    for rc in plan["resource_changes"]:
        if rc["type"] == "aws_instance":
            rc["address"] = 'module.app.aws_instance.app["web"]'
            rc["index"] = "web"
    resources = parse_plan(plan)
    addresses = {r.address for r in resources}
    assert 'module.app.aws_instance.app["web"]' in addresses
    g = build_graph(resources)
    assert nx.has_path(g, "internet", "module.app.aws_db_instance.users")


def test_edge_crosses_a_module_boundary_through_variable_and_output():
    """Root LB uses a security group that lives in a module and is exposed as an output."""
    plan = _base_plan()
    root = plan["configuration"]["root_module"]
    sg_cfg = {"address": "aws_security_group.web", "expressions": {}}
    root["resources"] = [r for r in root["resources"] if r["address"] != sg_cfg["address"]]
    root["module_calls"] = {
        "net": {
            "expressions": {},
            "module": {
                "resources": [sg_cfg],
                "outputs": {
                    "sg_id": {"expression": {"references": ["aws_security_group.web.id", "aws_security_group.web"]}}
                },
            },
        }
    }
    for r in root["resources"]:
        if r["address"] == "aws_lb.web":
            r["expressions"]["security_groups"] = {"references": ["module.net.sg_id"]}
    for rc in plan["resource_changes"]:
        if rc["address"] == "aws_security_group.web":
            rc["address"] = "module.net.aws_security_group.web"
            rc["module_address"] = "module.net"

    resources = parse_plan(plan)
    lb = next(r for r in resources if r.address == "aws_lb.web")
    assert lb.references["security_groups"] == ["module.net.aws_security_group.web"]
    g = build_graph(resources)
    assert g.has_edge("module.net.aws_security_group.web", "aws_lb.web")
