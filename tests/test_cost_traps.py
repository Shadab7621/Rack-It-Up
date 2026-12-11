"""Unit tests for the cost_traps analyzer."""

from engine.analyzers.cost_traps import analyze_cost_traps
from engine.schema import ParsedResource


def test_detects_nat_gp2_eip_and_computes_inr_range():
    resources = [
        ParsedResource(address="aws_nat_gateway.main", type="aws_nat_gateway", name="main"),
        ParsedResource(
            address="aws_ebs_volume.data",
            type="aws_ebs_volume",
            name="data",
            attributes={"type": "gp2", "size": 100},
        ),
        ParsedResource(address="aws_eip.unused", type="aws_eip", name="unused"),
    ]
    findings, cost = analyze_cost_traps(resources)
    rules = {f.rule for f in findings}
    assert rules == {"nat-gateway-cost-trap", "gp2-instead-of-gp3", "unattached-eip"}
    assert cost.currency == "INR"
    assert 0 < cost.monthly_low < cost.monthly_expected < cost.monthly_high
    assert any("NAT Gateway" in a for a in cost.assumptions)
