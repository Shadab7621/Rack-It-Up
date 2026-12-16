"""Deterministic cost-trap analyzer with low / expected / high INR estimates."""

from __future__ import annotations

from engine.pricing import (
    ALB_HOURLY_USD,
    CW_LOGS_INGEST_PER_GB_USD,
    EBS_GP2_PER_GB_USD,
    EBS_GP3_PER_GB_USD,
    EC2_HOURLY_USD,
    EIP_IDLE_HOURLY_USD,
    HOURS_PER_MONTH,
    NAT_GATEWAY_HOURLY_USD,
    NAT_GATEWAY_PER_GB_USD,
    RDS_HOURLY_USD,
    USD_TO_INR,
    usd_to_inr,
)
from engine.parser import ref_to_address
from engine.schema import CostEstimate, Finding, ParsedResource

OVERSIZED_PREFIXES = ("xlarge", "2xlarge", "4xlarge", "8xlarge")


def _unpriced(address: str, size: str) -> Finding:
    return Finding(
        id="",
        rule="unpriced-resource",
        severity="low",
        resources=[address],
        path=[address],
        why=f"{address} uses {size}, which is not in the price table; its cost is estimated at the t3.micro-tier rate and is probably too low.",
    )


def _count(attrs: dict) -> int:
    """`count = N` on a resource read from raw HCL (a plan already lists each instance separately)."""
    n = attrs.get("count")
    return n if isinstance(n, int) and n > 0 else 1


def _first_block(value):
    if isinstance(value, list):
        value = value[0] if value else {}
    return value if isinstance(value, dict) else {}


def _is_oversized(instance_type: str) -> bool:
    return any(suffix in instance_type for suffix in OVERSIZED_PREFIXES)


def _referenced_eips(resources: list[ParsedResource]) -> set[str]:
    used: set[str] = set()
    for res in resources:
        if res.type == "aws_nat_gateway":
            for refs in res.references.values():
                for ref in refs:
                    used.add(ref_to_address(ref))
    return used


def analyze_cost_traps(resources: list[ParsedResource]) -> tuple[list[Finding], CostEstimate]:
    """Detect AWS cost traps and compute monthly low/expected/high INR estimates."""
    findings: list[Finding] = []
    assumptions: list[str] = [f"FX snapshot: 1 USD = {USD_TO_INR:.0f} INR ({HOURS_PER_MONTH} hrs/month)"]
    low_usd = 0.0
    exp_usd = 0.0
    high_usd = 0.0

    used_eips = _referenced_eips(resources)
    has_vpc_endpoint = any(r.type == "aws_vpc_endpoint" for r in resources)

    for res in resources:
        attrs = res.attributes

        if res.type == "aws_nat_gateway":
            base = NAT_GATEWAY_HOURLY_USD * HOURS_PER_MONTH
            low_gb, exp_gb, high_gb = (10, 100, 400) if has_vpc_endpoint else (50, 500, 2000)
            low_usd += base + low_gb * NAT_GATEWAY_PER_GB_USD
            exp_usd += base + exp_gb * NAT_GATEWAY_PER_GB_USD
            high_usd += base + high_gb * NAT_GATEWAY_PER_GB_USD
            assumptions.append(f"NAT Gateway ({res.address}): {low_gb}/{exp_gb}/{high_gb} GB/month traffic")
            if has_vpc_endpoint:
                assumptions.append("VPC endpoint present: S3/DynamoDB traffic assumed to bypass NAT (~80% less NAT data)")
                continue
            findings.append(
                Finding(
                    id="",
                    rule="nat-gateway-cost-trap",
                    severity="medium",
                    resources=[res.address],
                    path=[res.address],
                    why=(
                        f"NAT Gateway {res.address} bills ~INR {usd_to_inr(base):.0f}/mo base plus "
                        f"INR {usd_to_inr(NAT_GATEWAY_PER_GB_USD):.2f}/GB processed; consider VPC endpoints for S3/DynamoDB."
                    ),
                )
            )

        elif res.type == "aws_instance":
            itype = str(attrs.get("instance_type", "t3.micro"))
            hourly = EC2_HOURLY_USD.get(itype, 0.0416)
            if "instance_type" in attrs and itype not in EC2_HOURLY_USD:
                findings.append(_unpriced(res.address, itype))
            monthly = hourly * HOURS_PER_MONTH * _count(attrs)
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            if _is_oversized(itype):
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-instance",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=f"EC2 instance {res.address} uses {itype} (~INR {usd_to_inr(monthly):.0f}/mo).",
                    )
                )

        elif res.type == "aws_eks_node_group":
            types = attrs.get("instance_types") or ["t3.medium"]
            itype = str(types[0] if isinstance(types, list) and types else types)
            scaling = _first_block(attrs.get("scaling_config"))
            desired = int(scaling.get("desired_size") or 1)
            lo = int(scaling.get("min_size") or desired)
            hi = int(scaling.get("max_size") or desired)
            hourly = EC2_HOURLY_USD.get(itype, 0.0416)
            if itype not in EC2_HOURLY_USD:
                findings.append(_unpriced(res.address, itype))
            per_node = hourly * HOURS_PER_MONTH
            low_usd += per_node * lo
            exp_usd += per_node * desired
            high_usd += per_node * hi
            assumptions.append(f"Node group ({res.address}): {lo}/{desired}/{hi} nodes (min/desired/max) of {itype}")
            if _is_oversized(itype) and desired >= 3:
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-node-group",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"EKS node group {res.address} runs {desired} x {itype} "
                            f"(~INR {usd_to_inr(per_node * desired):.0f}/mo, up to INR {usd_to_inr(per_node * hi):.0f} at max size)."
                        ),
                    )
                )

        elif res.type in ("aws_db_instance", "aws_rds_cluster_instance"):
            iclass = str(attrs.get("instance_class", "db.t3.micro"))
            hourly = RDS_HOURLY_USD.get(iclass, 0.034)
            if "instance_class" in attrs and iclass not in RDS_HOURLY_USD:
                findings.append(_unpriced(res.address, iclass))
            monthly = hourly * HOURS_PER_MONTH * _count(attrs)
            if attrs.get("multi_az"):
                monthly *= 2
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            if _is_oversized(iclass):
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-rds",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=f"RDS instance {res.address} uses {iclass} (~INR {usd_to_inr(monthly):.0f}/mo).",
                    )
                )

        elif res.type == "aws_lb":
            monthly = ALB_HOURLY_USD * HOURS_PER_MONTH
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly * 1.5

        elif res.type == "aws_ebs_volume":
            vol_type = str(attrs.get("type", "gp2"))
            size_gb = float(attrs.get("size", 20) or 20)
            rate = EBS_GP2_PER_GB_USD if vol_type == "gp2" else EBS_GP3_PER_GB_USD
            monthly = size_gb * rate
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            if vol_type == "gp2":
                savings_inr = usd_to_inr(size_gb * (EBS_GP2_PER_GB_USD - EBS_GP3_PER_GB_USD))
                findings.append(
                    Finding(
                        id="",
                        rule="gp2-instead-of-gp3",
                        severity="low",
                        resources=[res.address],
                        path=[res.address],
                        why=f"EBS volume {res.address} uses gp2; switching to gp3 saves ~INR {savings_inr:.0f}/mo.",
                    )
                )

        elif res.type == "aws_eip":
            attached = bool(attrs.get("instance") or attrs.get("network_interface")) or (
                res.address in used_eips
            ) or bool(res.references.get("instance") or res.references.get("network_interface"))
            if not attached:
                monthly = EIP_IDLE_HOURLY_USD * HOURS_PER_MONTH
                low_usd += monthly
                exp_usd += monthly
                high_usd += monthly
                findings.append(
                    Finding(
                        id="",
                        rule="unattached-eip",
                        severity="low",
                        resources=[res.address],
                        path=[res.address],
                        why=f"Elastic IP {res.address} is unattached and incurs idle hourly charges.",
                    )
                )

        elif res.type == "aws_cloudwatch_log_group":
            low_usd += 5 * CW_LOGS_INGEST_PER_GB_USD
            exp_usd += 25 * CW_LOGS_INGEST_PER_GB_USD
            high_usd += 100 * CW_LOGS_INGEST_PER_GB_USD
            if not attrs.get("retention_in_days"):
                assumptions.append(f"Log group ({res.address}): 5/25/100 GB/month ingested")
                findings.append(
                    Finding(
                        id="",
                        rule="unbounded-log-retention",
                        severity="low",
                        resources=[res.address],
                        path=[res.address],
                        why=f"Log group {res.address} has no retention_in_days set (logs retained forever).",
                    )
                )

    cost = CostEstimate(
        monthly_low=usd_to_inr(low_usd),
        monthly_expected=usd_to_inr(exp_usd),
        monthly_high=usd_to_inr(high_usd),
        currency="INR",
        assumptions=assumptions,
    )
    return findings, cost
