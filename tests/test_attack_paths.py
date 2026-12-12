"""Unit tests for the attack_paths analyzer."""

import json
from pathlib import Path

from engine.analyzers.attack_paths import analyze_attack_paths
from engine.graph import build_graph
from engine.parser import parse_plan_file
from engine.schema import ParsedResource

FIXTURES = Path(__file__).parent / "fixtures"


def test_detects_internet_to_db_attack_path():
    resources = parse_plan_file(FIXTURES / "attack_path.plan.json")
    g = build_graph(resources)
    findings = analyze_attack_paths(g, resources)

    rules = [f.rule for f in findings]
    assert "attack-path" in rules
    path_finding = next(f for f in findings if f.rule == "attack-path")
    assert path_finding.severity == "high"
    assert path_finding.path[0] == "internet"
    assert path_finding.path[-1] == "aws_db_instance.users"


def test_detects_public_s3_and_open_ssh():
    resources = [
        ParsedResource(
            address="aws_security_group.ssh",
            type="aws_security_group",
            name="ssh",
            attributes={
                "ingress": [{"from_port": 22, "to_port": 22, "cidr_blocks": ["0.0.0.0/0"]}]
            },
        ),
        ParsedResource(
            address="aws_s3_bucket.data",
            type="aws_s3_bucket",
            name="data",
            attributes={"acl": "public-read"},
        ),
    ]
    g = build_graph(resources)
    findings = analyze_attack_paths(g, resources)
    rules = {f.rule for f in findings}
    assert "open-sensitive-port" in rules
    assert "public-s3-bucket" in rules


def test_readonly_metadata_rds_action_breaks_attack_path():
    resources = [
        ParsedResource(
            address="aws_iam_role.app",
            type="aws_iam_role",
            name="app",
        ),
        ParsedResource(
            address="aws_iam_role_policy.readonly",
            type="aws_iam_role_policy",
            name="readonly",
            attributes={
                "policy": '{"Statement":[{"Effect":"Allow","Action":["rds:DescribeDBInstances"],"Resource":"*"}]}'
            },
            references={"role": ["aws_iam_role.app.id"]},
        ),
        ParsedResource(
            address="aws_db_instance.users",
            type="aws_db_instance",
            name="users",
        ),
    ]
    g = build_graph(resources)
    assert not g.has_edge("aws_iam_role.app", "aws_db_instance.users")
