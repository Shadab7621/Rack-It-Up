"""Deterministic cost-trap analyzer with low / expected / high INR estimates."""

from __future__ import annotations

from engine.pricing import (
    ALB_HOURLY_USD,
    CW_LOGS_INGEST_PER_GB_USD,
    EBS_GP2_PER_GB_USD,
    EBS_GP3_PER_GB_USD,
    EC2_HOURLY_USD,
    EIP_IDLE_HOURLY_USD,
    EKS_CLUSTER_HOURLY_USD,
    ELASTICACHE_HOURLY_USD,
    FARGATE_GB_HOURLY_USD,
    FARGATE_VCPU_HOURLY_USD,
    HOURS_PER_MONTH,
    EBS_GP3_FREE_IOPS,
    EBS_GP3_PER_THROUGHPUT_USD,
    EBS_IO_PER_GB_USD,
    EBS_IOPS_PER_IOPS_USD,
    KINESIS_SHARD_HOURLY_USD,
    LAMBDA_PROVISIONED_GB_HOURLY_USD,
    MSK_BROKER_HOURLY_USD,
    SAGEMAKER_HOURLY_USD,
    NAT_GATEWAY_HOURLY_USD,
    NAT_GATEWAY_PER_GB_USD,
    OPENSEARCH_HOURLY_USD,
    RDS_HOURLY_USD,
    RDS_STORAGE_PER_GB_USD,
    REDSHIFT_HOURLY_USD,
    USD_TO_INR,
    usd_to_inr,
)
from engine.parser import ref_to_address
from engine.schema import CostEstimate, Finding, ParsedResource

OVERSIZED_PREFIXES = ("xlarge", "2xlarge", "4xlarge", "8xlarge", "metal")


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


def _int(value, default: int = 0) -> int:
    """HCL and plan values arrive as int, float or numeric string."""
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _referenced_addresses(res: ParsedResource) -> set[str]:
    return {ref_to_address(r) for refs in res.references.values() for r in refs if "." in r}


def _gateway_endpoint(res: ParsedResource) -> bool:
    """Only a Gateway endpoint for S3 or DynamoDB keeps that traffic off the NAT; Interface endpoints do not."""
    attrs = res.attributes
    kind = str(attrs.get("vpc_endpoint_type") or "Gateway")
    service = str(attrs.get("service_name") or "")
    if kind != "Gateway":
        return False
    return not service or service.endswith(".s3") or service.endswith(".dynamodb") or "${" in service


def _first_block(value):
    if isinstance(value, list):
        value = value[0] if value else {}
    return value if isinstance(value, dict) else {}


def _is_oversized(instance_type: str) -> bool:
    return any(suffix in instance_type for suffix in OVERSIZED_PREFIXES)


def _data_cluster(res: ParsedResource) -> tuple[str, str, int, dict[str, float]]:
    """(label, size, node count, price table) for Redshift, ElastiCache and OpenSearch."""
    attrs = res.attributes
    if res.type == "aws_redshift_cluster":
        return "Redshift cluster", str(attrs.get("node_type") or ""), _int(attrs.get("number_of_nodes"), 1), REDSHIFT_HOURLY_USD
    if res.type == "aws_elasticache_replication_group":
        nodes = _int(attrs.get("num_cache_clusters"))
        if not nodes:
            nodes = _int(attrs.get("num_node_groups"), 1) * (1 + _int(attrs.get("replicas_per_node_group")))
        return "ElastiCache group", str(attrs.get("node_type") or ""), max(nodes, 1), ELASTICACHE_HOURLY_USD
    if res.type == "aws_elasticache_cluster":
        return "ElastiCache cluster", str(attrs.get("node_type") or ""), _int(attrs.get("num_cache_nodes"), 1), ELASTICACHE_HOURLY_USD
    cfg = _first_block(attrs.get("cluster_config"))
    return "OpenSearch domain", str(cfg.get("instance_type") or ""), max(_int(cfg.get("instance_count"), 1), 1), OPENSEARCH_HOURLY_USD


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
    has_vpc_endpoint = any(r.type == "aws_vpc_endpoint" and _gateway_endpoint(r) for r in resources)
    by_addr = {r.address: r for r in resources}

    for res in resources:
        attrs = res.attributes

        if res.type == "aws_nat_gateway":
            n_nat = _count(attrs)
            base = NAT_GATEWAY_HOURLY_USD * HOURS_PER_MONTH * n_nat
            low_gb, exp_gb, high_gb = (10, 100, 400) if has_vpc_endpoint else (50, 500, 2000)
            low_usd += base + low_gb * NAT_GATEWAY_PER_GB_USD * n_nat
            exp_usd += base + exp_gb * NAT_GATEWAY_PER_GB_USD * n_nat
            high_usd += base + high_gb * NAT_GATEWAY_PER_GB_USD * n_nat
            assumptions.append(f"NAT Gateway ({res.address}): {low_gb}/{exp_gb}/{high_gb} GB/month traffic")
            if has_vpc_endpoint:
                assumptions.append("S3/DynamoDB gateway endpoint present: that traffic assumed to bypass NAT (~80% less NAT data)")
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

        elif res.type == "aws_eks_cluster":
            monthly = EKS_CLUSTER_HOURLY_USD * HOURS_PER_MONTH
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            assumptions.append(f"EKS control plane ({res.address}): ${EKS_CLUSTER_HOURLY_USD}/hour")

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
            if _is_oversized(itype) and (desired >= 3 or hi >= 5):
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-node-group",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"EKS node group {res.address} runs {desired} x {itype} "
                            f"(~INR {usd_to_inr(per_node * desired):.0f}/mo, up to INR {usd_to_inr(per_node * hi):.0f} at max size of {hi})."
                        ),
                    )
                )

        elif res.type == "aws_autoscaling_group":
            tmpl = next(
                (by_addr[a] for a in _referenced_addresses(res) if a in by_addr and by_addr[a].type in ("aws_launch_template", "aws_launch_configuration")),
                None,
            )
            lo = _int(attrs.get("min_size"))
            hi = _int(attrs.get("max_size"), lo)
            desired = _int(attrs.get("desired_capacity"), lo)
            if tmpl is None or not tmpl.attributes.get("instance_type"):
                assumptions.append(f"Auto Scaling group ({res.address}): instance type not found, fleet not priced")
                continue
            itype = str(tmpl.attributes["instance_type"])
            hourly = EC2_HOURLY_USD.get(itype, 0.0416)
            if itype not in EC2_HOURLY_USD:
                findings.append(_unpriced(res.address, itype))
            per_node = hourly * HOURS_PER_MONTH
            low_usd += per_node * lo
            exp_usd += per_node * desired
            high_usd += per_node * hi
            assumptions.append(f"Auto Scaling group ({res.address}): {lo}/{desired}/{hi} instances (min/desired/max) of {itype}")
            if _is_oversized(itype) and (desired >= 3 or hi >= 5):
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-fleet",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"Auto Scaling group {res.address} runs {desired} x {itype} "
                            f"(~INR {usd_to_inr(per_node * desired):.0f}/mo, up to INR {usd_to_inr(per_node * hi):.0f} at max size of {hi})."
                        ),
                    )
                )

        elif res.type in ("aws_redshift_cluster", "aws_elasticache_replication_group", "aws_elasticache_cluster", "aws_opensearch_domain", "aws_elasticsearch_domain"):
            label, size, nodes, table = _data_cluster(res)
            hourly = table.get(size)
            if hourly is None:
                findings.append(_unpriced(res.address, size or "(unknown size)"))
                hourly = 0.25
            monthly = hourly * HOURS_PER_MONTH * nodes
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            assumptions.append(f"{label} ({res.address}): {nodes} x {size}")
            if _is_oversized(size):
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-data-cluster",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=f"{label} {res.address} runs {nodes} x {size} (~INR {usd_to_inr(monthly):.0f}/mo).",
                    )
                )

        elif res.type == "aws_msk_cluster":
            brokers = _int(attrs.get("number_of_broker_nodes"), 3)
            itype = str(_first_block(attrs.get("broker_node_group_info")).get("instance_type") or "kafka.m5.large")
            hourly = MSK_BROKER_HOURLY_USD.get(itype)
            if hourly is None:
                findings.append(_unpriced(res.address, itype))
                hourly = 0.21
            monthly = hourly * HOURS_PER_MONTH * brokers
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            assumptions.append(f"MSK cluster ({res.address}): {brokers} x {itype} brokers (storage not priced)")

        elif res.type == "aws_sagemaker_endpoint_configuration":
            variants = attrs.get("production_variants") or attrs.get("production_variant") or []
            monthly = 0.0
            for v in variants if isinstance(variants, list) else [variants]:
                if not isinstance(v, dict):
                    continue
                itype = str(v.get("instance_type") or "")
                hourly = SAGEMAKER_HOURLY_USD.get(itype)
                if hourly is None:
                    findings.append(_unpriced(res.address, itype or "(unknown size)"))
                    hourly = 0.269
                monthly += hourly * HOURS_PER_MONTH * max(_int(v.get("initial_instance_count"), 1), 1)
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly
            assumptions.append(f"SageMaker endpoint config ({res.address}): always-on instances")

        elif res.type == "aws_kinesis_stream":
            shards = _int(attrs.get("shard_count"))
            if shards:
                monthly = shards * KINESIS_SHARD_HOURLY_USD * HOURS_PER_MONTH
                low_usd += monthly
                exp_usd += monthly
                high_usd += monthly
                assumptions.append(f"Kinesis stream ({res.address}): {shards} shards (PUT charges not priced)")

        elif res.type == "aws_lambda_provisioned_concurrency_config":
            warm = _int(attrs.get("provisioned_concurrent_executions"))
            memory = None
            name = str(attrs.get("function_name") or "")
            for fn in resources:
                if fn.type == "aws_lambda_function" and (
                    fn.address in _referenced_addresses(res) or (name and fn.attributes.get("function_name") == name)
                ):
                    memory = _int(fn.attributes.get("memory_size"), 128)
            lo_mb, exp_mb, hi_mb = (memory, memory, memory) if memory else (512, 1024, 3008)
            gb_hours = warm * HOURS_PER_MONTH
            low_usd += gb_hours * lo_mb / 1024 * LAMBDA_PROVISIONED_GB_HOURLY_USD
            exp_usd += gb_hours * exp_mb / 1024 * LAMBDA_PROVISIONED_GB_HOURLY_USD
            high_usd += gb_hours * hi_mb / 1024 * LAMBDA_PROVISIONED_GB_HOURLY_USD
            assumptions.append(
                f"Lambda provisioned concurrency ({res.address}): {warm} warm instances at "
                + (f"{memory} MB" if memory else "512/1024/3008 MB (function memory unknown)")
            )
            if warm >= 50:
                monthly = gb_hours * exp_mb / 1024 * LAMBDA_PROVISIONED_GB_HOURLY_USD
                findings.append(
                    Finding(
                        id="",
                        rule="idle-provisioned-concurrency",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"{res.address} keeps {warm} Lambda instances warm around the clock "
                            f"(~INR {usd_to_inr(monthly):.0f}/mo), billed whether or not they are invoked."
                        ),
                    )
                )

        elif res.type == "aws_ecs_service":
            launch = str(attrs.get("launch_type") or "")
            desired = _int(attrs.get("desired_count"), 1)
            task = next((by_addr[a] for a in _referenced_addresses(res) if a in by_addr and by_addr[a].type == "aws_ecs_task_definition"), None)
            if task is None or (launch and launch != "FARGATE"):
                continue
            vcpu = _int(task.attributes.get("cpu"), 256) / 1024
            gb = _int(task.attributes.get("memory"), 512) / 1024
            per_task = (vcpu * FARGATE_VCPU_HOURLY_USD + gb * FARGATE_GB_HOURLY_USD) * HOURS_PER_MONTH
            low_usd += per_task * desired
            exp_usd += per_task * desired
            high_usd += per_task * desired
            assumptions.append(f"Fargate service ({res.address}): {desired} tasks of {vcpu:g} vCPU / {gb:g} GB")
            if per_task * desired >= 1000:
                findings.append(
                    Finding(
                        id="",
                        rule="oversized-fargate-service",
                        severity="medium",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"Fargate service {res.address} runs {desired} tasks of {vcpu:g} vCPU / {gb:g} GB "
                            f"(~INR {usd_to_inr(per_task * desired):.0f}/mo)."
                        ),
                    )
                )

        elif res.type in ("aws_db_instance", "aws_rds_cluster_instance"):
            iclass = str(attrs.get("instance_class", "db.t3.micro"))
            hourly = RDS_HOURLY_USD.get(iclass, 0.034)
            if "instance_class" in attrs and iclass not in RDS_HOURLY_USD:
                findings.append(_unpriced(res.address, iclass))
            monthly = hourly * HOURS_PER_MONTH * _count(attrs)
            if res.type == "aws_db_instance":
                monthly += _int(attrs.get("allocated_storage"), 20) * RDS_STORAGE_PER_GB_USD * _count(attrs)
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
            monthly = ALB_HOURLY_USD * HOURS_PER_MONTH * _count(attrs)
            low_usd += monthly
            exp_usd += monthly
            high_usd += monthly * 1.5

        elif res.type == "aws_ebs_volume":
            vol_type = str(attrs.get("type", "gp2"))
            size_gb = float(attrs.get("size", 20) or 20)
            rate = EBS_GP2_PER_GB_USD if vol_type == "gp2" else EBS_IO_PER_GB_USD.get(vol_type, EBS_GP3_PER_GB_USD)
            monthly = size_gb * rate
            iops = _int(attrs.get("iops"))
            if vol_type in ("io1", "io2"):
                monthly += iops * EBS_IOPS_PER_IOPS_USD[vol_type]
            elif vol_type == "gp3":
                monthly += max(iops - EBS_GP3_FREE_IOPS, 0) * EBS_IOPS_PER_IOPS_USD["gp3"]
                monthly += max(_int(attrs.get("throughput")) - 125, 0) * EBS_GP3_PER_THROUGHPUT_USD
            monthly *= _count(attrs)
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
