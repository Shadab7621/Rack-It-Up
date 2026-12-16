"""Build a networkx DiGraph of infrastructure reachability and IAM trust from ParsedResource."""

from __future__ import annotations

import ast
import json
from typing import Any

import networkx as nx

from engine.parser import ref_to_address
from engine.schema import GraphData, GraphEdge, GraphNode, ParsedResource

RDS_INSTANCE_TYPES = {"aws_db_instance", "aws_rds_cluster_instance"}
# Data-plane access granted by common broad AWS managed policies (PowerUserAccess is everything but IAM).
MANAGED_POLICY_ACTIONS: dict[str, list[str]] = {
    "PowerUserAccess": ["s3:*", "rds:*", "dynamodb:*"],
    "AmazonS3FullAccess": ["s3:*"],
    "AmazonRDSFullAccess": ["rds:*"],
    "AmazonDynamoDBFullAccess": ["dynamodb:*"],
}
DATA_STORE_TYPES = {"aws_db_instance", "aws_rds_cluster_instance", "aws_s3_bucket", "aws_dynamodb_table"}


def _ref_to_address(ref: str) -> str:
    """Normalize 'aws_security_group.web.id' -> 'aws_security_group.web' (module/index aware)."""
    return ref_to_address(ref)


def _all_refs(res: ParsedResource, field: str | None = None) -> list[str]:
    """Return normalized resource addresses referenced by `res` (optionally for one field)."""
    raw = (
        res.references.get(field, [])
        if field is not None
        else [r for refs in res.references.values() for r in refs]
    )
    return [_ref_to_address(r) for r in raw if "." in r]


def _parse_policy_doc(raw: Any) -> list[dict[str, Any]]:
    """Parse an IAM policy JSON string, `${jsonencode(...)}`, or dict into Statements."""
    if isinstance(raw, str):
        text = raw.strip()
        if text.startswith("${jsonencode(") and text.endswith(")}"):
            text = text[len("${jsonencode(") : -2].strip()
        try:
            raw = json.loads(text)
        except json.JSONDecodeError:
            try:
                raw = ast.literal_eval(text)
            except (ValueError, SyntaxError):
                return []
    if not isinstance(raw, dict):
        return []
    stmts = raw.get("Statement", [])
    if isinstance(stmts, dict):
        return [stmts]
    return [s for s in stmts if isinstance(s, dict)]


def _is_wildcard(val: Any) -> bool:
    if val == "*":
        return True
    if isinstance(val, list):
        return "*" in val
    return False


def _has_service_access(action: Any, service: str) -> bool:
    """Return True if IAM Action grants wildcard or data-plane/mutating access to `service`."""
    items = action if isinstance(action, list) else [action]
    for item in items:
        if not isinstance(item, str):
            continue
        act = item.strip().lower()
        if act == "*":
            return True
        if not act.startswith(f"{service}:"):
            continue
        op = act.split(":", 1)[1]
        if op.startswith(("describe", "list", "getbucketlocation", "head")):
            continue
        return True
    return False


def _sg_public_ports(res: ParsedResource) -> list[str]:
    """Return port labels (e.g. '443', '22', 'all') if a security group allows 0.0.0.0/0 ingress."""
    ports: list[str] = []
    for rule in res.attributes.get("ingress", []) or []:
        if not isinstance(rule, dict):
            continue
        cidrs = rule.get("cidr_blocks") or []
        ipv6_cidrs = rule.get("ipv6_cidr_blocks") or []
        if "0.0.0.0/0" in cidrs or "::/0" in ipv6_cidrs:
            from_p = rule.get("from_port")
            to_p = rule.get("to_port")
            if from_p == 0 and to_p in (0, 65535):
                ports.append("all")
            elif from_p is not None and to_p is not None and from_p == to_p:
                ports.append(str(from_p))
            elif from_p is not None and to_p is not None:
                ports.append(f"{from_p}-{to_p}")
            else:
                ports.append("any")
    return ports


def sg_rule_exposure(res: ParsedResource) -> tuple[str, int | None, int | None] | None:
    """For a standalone ingress rule (provider v5 or legacy), return (label, from, to) if open to the world.

    Handles `aws_vpc_security_group_ingress_rule` (cidr_ipv4/cidr_ipv6, ip_protocol) and
    `aws_security_group_rule` with type = "ingress" (cidr_blocks). Returns None when not public.
    """
    a = res.attributes
    if res.type == "aws_vpc_security_group_ingress_rule":
        public = a.get("cidr_ipv4") == "0.0.0.0/0" or a.get("cidr_ipv6") == "::/0"
        proto = str(a.get("ip_protocol", ""))
    elif res.type == "aws_security_group_rule" and a.get("type") == "ingress":
        public = "0.0.0.0/0" in (a.get("cidr_blocks") or []) or "::/0" in (a.get("ipv6_cidr_blocks") or [])
        proto = str(a.get("protocol", ""))
    else:
        return None
    if not public:
        return None
    from_p, to_p = a.get("from_port"), a.get("to_port")
    if proto == "-1" or (from_p in (0, None) and to_p in (0, 65535, None) and proto in ("-1", "all")):
        return "all", 0, 65535
    if isinstance(from_p, int) and isinstance(to_p, int):
        return (str(from_p) if from_p == to_p else f"{from_p}-{to_p}"), from_p, to_p
    return "any", None, None


def _add_compute_edges(
    g: nx.DiGraph,
    resources: list[ParsedResource],
    by_addr: dict[str, ParsedResource],
    tg_to_lbs: dict[str, set[str]],
) -> None:
    """Lambda, API Gateway, ECS and EKS: internet -> entry point -> compute -> IAM role."""

    def refs(res: ParsedResource, field: str) -> list[str]:
        return [a for a in _all_refs(res, field) if a in by_addr]

    # Code -> the role it runs as
    for r in resources:
        if r.type == "aws_lambda_function":
            for role in refs(r, "role"):
                g.add_edge(r.address, role, kind="assumes_role", label="execution-role")
        elif r.type == "aws_ecs_task_definition":
            for role in refs(r, "task_role_arn"):
                g.add_edge(r.address, role, kind="assumes_role", label="task-role")
        elif r.type == "aws_eks_node_group":
            for role in refs(r, "node_role_arn"):
                g.add_edge(r.address, role, kind="assumes_role", label="node-role")
            for cluster in refs(r, "cluster_name"):
                g.add_edge(cluster, r.address, kind="routes_to", label="nodes")
        elif r.type == "aws_ecs_service":
            for task in refs(r, "task_definition"):
                g.add_edge(r.address, task, kind="routes_to", label="runs")
            for tg in refs(r, "load_balancer"):
                for lb in tg_to_lbs.get(tg, ()):
                    g.add_edge(lb, r.address, kind="routes_to", label="target")

    # Entry points open to the internet
    for r in resources:
        a = r.attributes
        if r.type == "aws_lambda_function_url" and a.get("authorization_type") == "NONE":
            g.add_edge("internet", r.address, kind="ingress", label="function-url:no-auth")
            for fn in refs(r, "function_name"):
                g.add_edge(r.address, fn, kind="routes_to", label="function")
        elif r.type == "aws_lambda_permission" and a.get("principal") == "*" and not (a.get("source_arn") or a.get("source_account")):
            for fn in refs(r, "function_name"):
                g.add_edge("internet", fn, kind="ingress", label="any-principal-invoke")
        elif r.type == "aws_eks_cluster":
            vpc = a.get("vpc_config")
            vpc = vpc[0] if isinstance(vpc, list) and vpc else vpc
            vpc = vpc if isinstance(vpc, dict) else {}
            cidrs = vpc.get("public_access_cidrs")
            if vpc.get("endpoint_public_access") is not False and (not cidrs or "0.0.0.0/0" in cidrs):
                g.add_edge("internet", r.address, kind="ingress", label="eks-public-api")

    # API Gateway with an unauthenticated method or route -> its integrations -> the function behind them
    open_apis: set[str] = set()
    for r in resources:
        if r.type == "aws_api_gateway_method" and str(r.attributes.get("authorization", "")).upper() == "NONE":
            open_apis.update(refs(r, "rest_api_id"))
        elif r.type == "aws_apigatewayv2_route" and str(r.attributes.get("authorization_type", "NONE")).upper() == "NONE":
            open_apis.update(refs(r, "api_id"))
    for r in resources:
        if r.type in ("aws_api_gateway_integration", "aws_apigatewayv2_integration"):
            apis = refs(r, "rest_api_id") + refs(r, "api_id")
            if any(api in open_apis for api in apis):
                g.add_edge("internet", r.address, kind="ingress", label="api-gateway:no-auth")
                for fn in refs(r, "uri") + refs(r, "integration_uri"):
                    g.add_edge(r.address, fn, kind="routes_to", label="integration")


def build_graph(resources: list[ParsedResource]) -> nx.DiGraph:
    """Build a directed graph of network ingress, compute-to-IAM, and IAM-to-data edges."""
    g = nx.DiGraph()
    by_addr = {r.address: r for r in resources}

    g.add_node("internet", type="internet", label="Internet", risk="none")
    for r in resources:
        g.add_node(r.address, type=r.type, label=r.name or r.address, risk="none")

    # 1. Internet -> public LB, public SG, public RDS
    for r in resources:
        if r.type == "aws_lb" and not r.attributes.get("internal", False):
            g.add_edge("internet", r.address, kind="ingress", label="public-lb")

        elif r.type == "aws_security_group":
            for port in _sg_public_ports(r):
                g.add_edge("internet", r.address, kind="ingress", label=f"0.0.0.0/0:{port}")

        elif r.type in ("aws_security_group_rule", "aws_vpc_security_group_ingress_rule"):
            exposure = sg_rule_exposure(r)
            if exposure:
                for sg_addr in _all_refs(r, "security_group_id"):
                    if sg_addr in by_addr:
                        g.add_edge("internet", sg_addr, kind="ingress", label=f"0.0.0.0/0:{exposure[0]}")

        elif r.type in RDS_INSTANCE_TYPES and r.attributes.get("publicly_accessible") is True:
            port = r.attributes.get("port", 5432)
            g.add_edge("internet", r.address, kind="ingress", label=f"public-db:{port}")

    # 2. SG -> attached resources (EC2, RDS, LB)
    for r in resources:
        for field in ("vpc_security_group_ids", "security_groups", "network_configuration"):
            for sg_addr in _all_refs(r, field):
                if sg_addr in by_addr and by_addr[sg_addr].type == "aws_security_group":
                    g.add_edge(sg_addr, r.address, kind="security_group", label="sg")

    # 2b. SG -> SG: an ingress rule that names another security group as its source
    for r in resources:
        if r.type == "aws_security_group":
            for src in _all_refs(r, "ingress"):
                if src in by_addr and src != r.address and by_addr[src].type == "aws_security_group":
                    g.add_edge(src, r.address, kind="security_group", label="sg-to-sg")
        elif r.type in ("aws_vpc_security_group_ingress_rule", "aws_security_group_rule"):
            targets = [a for a in _all_refs(r, "security_group_id") if a in by_addr]
            sources = [
                a
                for f in ("referenced_security_group_id", "source_security_group_id")
                for a in _all_refs(r, f)
                if a in by_addr
            ]
            for src in sources:
                for dst in targets:
                    if src != dst:
                        g.add_edge(src, dst, kind="security_group", label="sg-to-sg")

    # 3. LB -> Instance via Listener + Target Group + Attachment
    tg_to_lbs: dict[str, set[str]] = {}
    for r in resources:
        if r.type == "aws_lb_listener":
            lbs = [a for a in _all_refs(r, "load_balancer_arn") if a in by_addr]
            tgs = [a for a in _all_refs(r, "default_action") if a in by_addr]
            for tg in tgs:
                tg_to_lbs.setdefault(tg, set()).update(lbs)

    for r in resources:
        if r.type == "aws_lb_target_group_attachment":
            tgs = [a for a in _all_refs(r, "target_group_arn") if a in by_addr]
            targets = [a for a in _all_refs(r, "target_id") if a in by_addr]
            for tg in tgs:
                for lb in tg_to_lbs.get(tg, ()):
                    for target in targets:
                        g.add_edge(lb, target, kind="routes_to", label="target")

    # 4. Instance -> IAM Role (via Instance Profile)
    profile_to_role: dict[str, str] = {}
    for r in resources:
        if r.type == "aws_iam_instance_profile":
            for role_addr in _all_refs(r, "role"):
                if role_addr in by_addr:
                    profile_to_role[r.address] = role_addr

    for r in resources:
        if r.type == "aws_instance":
            for prof_addr in _all_refs(r, "iam_instance_profile"):
                role_addr = profile_to_role.get(prof_addr)
                if role_addr:
                    g.add_edge(r.address, role_addr, kind="assumes_role", label="instance-profile")

    # 5. IAM Role -> Data Stores (via inline or attached policies)
    policy_docs: dict[str, list[dict[str, Any]]] = {}
    for r in resources:
        if r.type == "aws_iam_policy":
            policy_docs[r.address] = _parse_policy_doc(r.attributes.get("policy"))

    role_policies: dict[str, list[dict[str, Any]]] = {}
    for r in resources:
        if r.type == "aws_iam_role_policy":
            stmts = _parse_policy_doc(r.attributes.get("policy"))
            for role_addr in _all_refs(r, "role"):
                role_policies.setdefault(role_addr, []).extend(stmts)
        elif r.type == "aws_iam_role_policy_attachment":
            attached_stmts: list[dict[str, Any]] = []
            for pol_addr in _all_refs(r, "policy_arn"):
                attached_stmts.extend(policy_docs.get(pol_addr, []))
            policy_arn = str(r.attributes.get("policy_arn", ""))
            if "AdministratorAccess" in policy_arn:
                attached_stmts.append({"Effect": "Allow", "Action": "*", "Resource": "*"})
            for name, actions in MANAGED_POLICY_ACTIONS.items():
                if policy_arn.endswith("/" + name):
                    attached_stmts.append({"Effect": "Allow", "Action": actions, "Resource": "*"})
            for role_addr in _all_refs(r, "role"):
                role_policies.setdefault(role_addr, []).extend(attached_stmts)

    # 5. Serverless and containers: who can reach the code, and which role the code runs as
    _add_compute_edges(g, resources, by_addr, tg_to_lbs)

    data_stores = [r for r in resources if r.type in DATA_STORE_TYPES]
    for role_addr, stmts in role_policies.items():
        if role_addr not in by_addr:
            continue
        for stmt in stmts:
            if stmt.get("Effect", "Allow") != "Allow":
                continue
            action = stmt.get("Action")
            resource = stmt.get("Resource")
            if _is_wildcard(action) and _is_wildcard(resource):
                for ds in data_stores:
                    g.add_edge(role_addr, ds.address, kind="iam_admin", label="*/*")
            else:
                for ds in data_stores:
                    if (
                        (ds.type in RDS_INSTANCE_TYPES and _has_service_access(action, "rds"))
                        or (ds.type == "aws_s3_bucket" and _has_service_access(action, "s3"))
                        or (ds.type == "aws_dynamodb_table" and _has_service_access(action, "dynamodb"))
                    ):
                        g.add_edge(role_addr, ds.address, kind="iam_access", label="policy")

    return g


def compute_choke_points(
    g: nx.DiGraph, resources: list[ParsedResource]
) -> tuple[list[str], int]:
    """Find minimal cut edges disconnecting `internet` from data stores and blast radius."""
    if "internet" not in g:
        return [], 0

    blast_radius = len(nx.descendants(g, "internet"))
    cut_edges: list[str] = []
    seen: set[tuple[str, str]] = set()

    for res in resources:
        if res.type not in DATA_STORE_TYPES or res.address not in g:
            continue
        if not nx.has_path(g, "internet", res.address):
            continue
        for u, v in nx.minimum_edge_cut(g, "internet", res.address):
            if (u, v) not in seen:
                seen.add((u, v))
                cut_edges.append(f"{u} -> {v}")

    return cut_edges, blast_radius


def to_graph_data(
    g: nx.DiGraph,
    node_risks: dict[str, str] | None = None,
    choke_points: list[str] | None = None,
    blast_radius: int = 0,
) -> GraphData:
    """Serialize a networkx DiGraph into the Section 6 GraphData contract."""
    risks = node_risks or {}
    nodes = [
        GraphNode(
            id=str(node_id),
            type=data.get("type", "unknown"),
            label=data.get("label", str(node_id)),
            risk=risks.get(str(node_id), data.get("risk", "none")),  # type: ignore[arg-type]
        )
        for node_id, data in g.nodes(data=True)
    ]
    edges = [
        GraphEdge(
            **{
                "from": str(u),
                "to": str(v),
                "kind": data.get("kind", "link"),
                "label": data.get("label", ""),
            }
        )
        for u, v, data in g.edges(data=True)
    ]
    return GraphData(
        nodes=nodes,
        edges=edges,
        choke_points=choke_points or [],
        blast_radius=blast_radius,
    )
