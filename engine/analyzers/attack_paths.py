"""Deterministic attack-path and network/IAM exposure analyzer."""

from __future__ import annotations

from itertools import islice

import networkx as nx

from engine.graph import DATA_STORE_TYPES, RDS_INSTANCE_TYPES, sg_rule_exposure
from engine.parser import ref_to_address
from engine.schema import Finding, ParsedResource

SENSITIVE_PORTS = {22, 3389, 5432, 3306}
# A dense graph has combinatorially many simple paths; the worst ones surface well within this many.
MAX_PATHS_PER_TARGET = 500


def _exploitability_score(g: nx.DiGraph, path: list[str], by_addr: dict[str, ParsedResource]) -> int:
    """Rank attack paths by exploitability (higher = more severe)."""
    score = 10 - min(len(path), 8)
    for u, v in zip(path, path[1:]):
        edge = g.get_edge_data(u, v) or {}
        if edge.get("kind") == "iam_admin":
            score += 5
        elif edge.get("kind") == "ingress":
            score += 3
    target = by_addr.get(path[-1])
    if target and target.type == "aws_db_instance" and not target.attributes.get("storage_encrypted", False):
        score += 3
    return score


def _find_internet_to_data_paths(
    g: nx.DiGraph, resources: list[ParsedResource]
) -> list[Finding]:
    """Find and rank all simple paths from `internet` to data stores (RDS, S3)."""
    by_addr = {r.address: r for r in resources}
    targets = [r.address for r in resources if r.type in DATA_STORE_TYPES and r.address in g]
    if "internet" not in g or not targets:
        return []

    ranked_paths: list[tuple[int, list[str]]] = []
    for target in targets:
        paths = nx.all_simple_paths(g, source="internet", target=target, cutoff=7)
        for path in islice(paths, MAX_PATHS_PER_TARGET):
            ranked_paths.append((_exploitability_score(g, path, by_addr), path))

    ranked_paths.sort(key=lambda item: (-item[0], len(item[1]), item[1]))

    findings: list[Finding] = []
    seen_targets: set[str] = set()
    for rank, path in ranked_paths:
        target_addr = path[-1]
        if target_addr in seen_targets:
            continue
        seen_targets.add(target_addr)
        target_res = by_addr.get(target_addr)
        is_direct = len(path) == 2
        rule = "public-db" if (is_direct and target_res and target_res.type in RDS_INSTANCE_TYPES) else "attack-path"
        why = (
            f"Direct internet exposure to database {target_addr}."
            if rule == "public-db"
            else f"Reachable attack path from internet to {target_addr} via {' -> '.join(path[1:-1])}."
        )
        findings.append(
            Finding(
                id="",
                rule=rule,
                severity="high",
                resources=[p for p in path if p != "internet"],
                path=path,
                why=why,
                exploitability=rank,
            )
        )
    return findings


def _find_open_sensitive_ports(resources: list[ParsedResource]) -> list[Finding]:
    """Flag security groups exposing SSH/RDP/DB ports or all ports to 0.0.0.0/0."""
    findings: list[Finding] = []
    for res in resources:
        exposure = sg_rule_exposure(res)
        if exposure:
            label, from_p, to_p = exposure
            if label == "all":
                findings.append(
                    Finding(
                        id="",
                        rule="open-all-ports",
                        severity="high",
                        resources=[res.address],
                        path=["internet", res.address],
                        why=f"Security group rule {res.address} allows all traffic from 0.0.0.0/0.",
                    )
                )
            elif from_p is not None and to_p is not None:
                exposed = sorted(p for p in SENSITIVE_PORTS if from_p <= p <= to_p)
                if exposed:
                    findings.append(
                        Finding(
                            id="",
                            rule="open-sensitive-port",
                            severity="high",
                            resources=[res.address],
                            path=["internet", res.address],
                            why=f"Security group rule {res.address} exposes sensitive port(s) {exposed} to 0.0.0.0/0.",
                        )
                    )
            continue
        if res.type != "aws_security_group":
            continue
        for rule in res.attributes.get("ingress", []) or []:
            if not isinstance(rule, dict):
                continue
            cidrs = rule.get("cidr_blocks") or []
            if "0.0.0.0/0" not in cidrs and "::/0" not in (rule.get("ipv6_cidr_blocks") or []):
                continue
            from_p = rule.get("from_port")
            to_p = rule.get("to_port")
            if from_p == 0 and to_p in (0, 65535):
                findings.append(
                    Finding(
                        id="",
                        rule="open-all-ports",
                        severity="high",
                        resources=[res.address],
                        path=["internet", res.address],
                        why=f"Security group {res.address} allows all traffic from 0.0.0.0/0.",
                    )
                )
            elif isinstance(from_p, int) and isinstance(to_p, int):
                exposed = [p for p in SENSITIVE_PORTS if from_p <= p <= to_p]
                if exposed:
                    findings.append(
                        Finding(
                            id="",
                            rule="open-sensitive-port",
                            severity="high",
                            resources=[res.address],
                            path=["internet", res.address],
                            why=f"Security group {res.address} exposes sensitive port(s) {exposed} to 0.0.0.0/0.",
                        )
                    )
    return findings


def _find_public_s3_buckets(resources: list[ParsedResource]) -> list[Finding]:
    """Flag S3 buckets with public ACLs or missing public access blocks."""
    blocked_buckets: set[str] = set()
    for res in resources:
        if res.type == "aws_s3_bucket_public_access_block":
            attrs = res.attributes
            if (
                attrs.get("block_public_acls")
                and attrs.get("block_public_policy")
                and attrs.get("ignore_public_acls")
                and attrs.get("restrict_public_buckets")
            ):
                for refs in res.references.values():
                    for ref in refs:
                        blocked_buckets.add(ref_to_address(ref))

    # Provider v4+ keeps the ACL in its own resource; it only bites when the public access block does not stop it.
    acl_public: dict[str, str] = {}
    for res in resources:
        if res.type != "aws_s3_bucket_acl":
            continue
        grant_text = str(res.attributes.get("access_control_policy", ""))
        acl_value = str(res.attributes.get("acl", ""))
        label = acl_value if acl_value in ("public-read", "public-read-write") else (
            "a grant to AllUsers" if "AllUsers" in grant_text else ""
        )
        if label:
            for refs in res.references.values():
                for ref in refs:
                    acl_public[ref_to_address(ref)] = label

    findings: list[Finding] = []
    for res in resources:
        if res.type != "aws_s3_bucket":
            continue
        acl = res.attributes.get("acl", "private")
        if acl not in ("public-read", "public-read-write") and res.address in acl_public and res.address not in blocked_buckets:
            acl = "public-read"
        if acl in ("public-read", "public-read-write"):
            findings.append(
                Finding(
                    id="",
                    rule="public-s3-bucket",
                    severity="high",
                    resources=[res.address],
                    path=["internet", res.address],
                    why=f"S3 bucket {res.address} has public ACL '{acl}'.",
                )
            )
        elif res.address not in blocked_buckets:
            findings.append(
                Finding(
                    id="",
                    rule="s3-no-public-access-block",
                    severity="medium",
                    resources=[res.address],
                    path=[res.address],
                    why=f"S3 bucket {res.address} has no aws_s3_bucket_public_access_block.",
                )
            )
    return findings


def analyze_attack_paths(g: nx.DiGraph, resources: list[ParsedResource]) -> list[Finding]:
    """Run all attack-path and exposure checks deterministically."""
    findings: list[Finding] = []
    findings.extend(_find_internet_to_data_paths(g, resources))
    findings.extend(_find_open_sensitive_ports(resources))
    findings.extend(_find_public_s3_buckets(resources))
    return findings
