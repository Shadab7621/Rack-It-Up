"""Tests for schema, parser, and resource graph builder."""

from pathlib import Path

import networkx as nx

from engine.graph import build_graph, to_graph_data
from engine.parser import parse_plan_file
from engine.schema import PreflightResult

FIXTURES = Path(__file__).parent / "fixtures"


def test_attack_path_fixture_builds_full_chain():
    resources = parse_plan_file(FIXTURES / "attack_path.plan.json")
    assert len(resources) == 10

    g = build_graph(resources)
    assert nx.has_path(g, "internet", "aws_db_instance.users")

    paths = list(nx.all_simple_paths(g, "internet", "aws_db_instance.users"))
    expected = [
        "internet",
        "aws_lb.web",
        "aws_instance.app",
        "aws_iam_role.app",
        "aws_db_instance.users",
    ]
    assert expected in paths

    graph_data = to_graph_data(g)
    result = PreflightResult(graph=graph_data)
    dumped = result.model_dump(by_alias=True)
    assert dumped["graph"]["edges"][0]["from"]
    assert dumped["cost"]["currency"] == "INR"


def test_safe_fixture_has_no_internet_to_db_path():
    resources = parse_plan_file(FIXTURES / "safe_app.plan.json")
    g = build_graph(resources)
    assert not nx.has_path(g, "internet", "aws_db_instance.users")
