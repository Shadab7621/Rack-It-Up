"""Pydantic models for the Preflight JSON contract and internal resource representation."""

from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr

RiskLevel = Literal["none", "low", "medium", "high"]
Severity = Literal["low", "medium", "high"]
Decision = Literal["allow", "block"]


class ParsedResource(BaseModel):
    """Normalized Terraform resource extracted from plan JSON or HCL."""

    address: str
    type: str
    name: str
    actions: list[str] = Field(default_factory=list)
    attributes: dict = Field(default_factory=dict)
    references: dict[str, list[str]] = Field(default_factory=dict)


# Findings a Terraform patch cannot fix (application code, or a plan action that needs a human decision).
# They are reported and can block, but they are not sent to the AI and do not count toward patch verification.
ADVISORY_RULES = frozenset({"unthrottled-ai-endpoint", "stateful-replacement", "stateful-deletion", "unpriced-resource", "unexpanded-dynamic-block"})


class PRMetadata(BaseModel):
    """Pull request metadata for the analyzed change."""

    repo: str = "org/demo"
    number: int = 1
    sha: str = "local"


class GraphNode(BaseModel):
    """Node in the infrastructure attack-path graph."""

    id: str
    type: str
    label: str
    risk: RiskLevel = "none"


class GraphEdge(BaseModel):
    """Directed edge between two infrastructure nodes."""

    model_config = ConfigDict(populate_by_name=True)

    from_node: str = Field(alias="from")
    to: str
    kind: str
    label: str = ""


class GraphData(BaseModel):
    """Serialized node-edge graph for the dashboard and PR output."""

    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
    choke_points: list[str] = Field(default_factory=list)
    blast_radius: int = 0


class Finding(BaseModel):
    """Deterministic security, cost, or secret finding."""

    id: str
    rule: str
    severity: Severity
    resources: list[str] = Field(default_factory=list)
    path: list[str] = Field(default_factory=list)
    why: str
    exploitability: int = 0  # attack-path rank from the graph analyzer; 0 = not a path finding


class CostEstimate(BaseModel):
    """Monthly cost range in INR and startup runway impact."""

    monthly_low: float = 0.0
    monthly_expected: float = 0.0
    monthly_high: float = 0.0
    currency: str = "INR"
    assumptions: list[str] = Field(default_factory=list)
    runway_months_before: float | None = None
    runway_months_after: float | None = None


class Verdict(BaseModel):
    """Deterministic block/allow gate decision."""

    decision: Decision = "allow"
    risk_score: int = 0
    reasons: list[str] = Field(default_factory=list)


class AIExplanation(BaseModel):
    """LLM-generated plain-language explanation and Terraform patch."""

    explanation: str = ""
    patch_tf: str = ""


class VerificationResult(BaseModel):
    """Before/after proof from re-running the deterministic engine on the patch."""

    findings_before: int = 0
    findings_after: int = 0
    cost_delta_monthly: float = 0.0
    passed: bool = False
    resources_before: int = 0
    resources_after: int = 0
    resources_removed: list[str] = Field(default_factory=list)  # patch deleted these (not allowed)


class PreflightResult(BaseModel):
    """Top-level JSON contract shared by engine, FastAPI, GitHub Action, and React Flow UI."""

    run_id: str = Field(default_factory=lambda: str(uuid4()))
    pr: PRMetadata = Field(default_factory=PRMetadata)
    graph: GraphData = Field(default_factory=GraphData)
    findings: list[Finding] = Field(default_factory=list)
    cost: CostEstimate = Field(default_factory=CostEstimate)
    verdict: Verdict = Field(default_factory=Verdict)
    ai: AIExplanation | None = None
    verification: VerificationResult | None = None
    # Capacity settings per resource, kept out of the JSON; the verifier uses it to reject a patch that scales to zero.
    _capacity: dict = PrivateAttr(default_factory=dict)
