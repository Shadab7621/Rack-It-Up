"""FastAPI service exposing Obex analysis, run history, and verified fix previews."""

from __future__ import annotations

import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from api.db import (
    get_post_fix_payload,
    get_run_markdown,
    get_run_payload,
    init_db,
    list_runs,
    save_run,
)
from engine.pipeline import analyze_hcl, run_preflight
from engine.report import render_pr_comment
from engine.schema import PRMetadata, PreflightResult

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

DEMOS_DIR = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "demos"

DEMO_CATALOG = [
    {
        "id": "demo1-attack-path",
        "title": "Demo 1: Public ALB -> Admin EC2 -> RDS Attack Path",
        "description": "Exposes an internet-facing ALB routing to an EC2 instance with an AdministratorAccess role attached to an unencrypted RDS database.",
        "file": "demo1_attack_path.tf",
        "pr": {"repo": "org/obex-demo", "number": 101, "sha": "demo1a7f"},
    },
    {
        "id": "demo2-cost-trap",
        "title": "Demo 2: Hidden Spend Trap & Startup Runway Hit",
        "description": "Provisions a NAT Gateway, oversized EC2, legacy gp2 volume, and unattached Elastic IP, exceeding budget and shrinking runway.",
        "file": "demo2_cost_trap.tf",
        "pr": {"repo": "org/obex-demo", "number": 102, "sha": "demo2c05"},
    },
    {
        "id": "demo3-ai-generated",
        "title": "Demo 3: AI-Generated Terraform Misconfiguration",
        "description": "Looks plausible at a glance but leaks a hardcoded DB password, opens SSH 0.0.0.0/0, makes RDS public, and sets S3 ACL public-read.",
        "file": "demo3_ai_generated.tf",
        "pr": {"repo": "org/obex-demo", "number": 103, "sha": "demo3a19"},
    },
]


class AnalyzeRequest(BaseModel):
    """Payload accepted by POST /analyze."""

    plan: dict[str, Any] | None = None
    tf_text: str = ""
    pr: PRMetadata | None = None
    config_yaml: str | None = None
    py_files: dict[str, str] = Field(default_factory=dict)  # {path: source} for the Python spend check
    with_ai: bool = True
    max_fix_rounds: int = Field(default=2, ge=0, le=5)


def _compute_post_fix(
    result: PreflightResult,
    config_yaml: str | None,
) -> PreflightResult | None:
    """Re-run deterministic analysis on the AI-generated patch for the UI fix toggle."""
    if not result.findings:
        return result
    if not result.ai or not result.ai.patch_tf.strip():
        return None
    try:
        after = analyze_hcl(
            result.ai.patch_tf,
            pr=result.pr,
            config_yaml=config_yaml,
        )
        return after.model_copy(update={"run_id": result.run_id})
    except Exception:
        return None


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Obex Gatekeeper API",
    description="Deterministic pre-merge cloud security, cost-trap, and verified-fix API.",
    version="0.1.0",
    lifespan=lifespan,
)

raw_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()] or ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    """Health check endpoint for Render and local probes."""
    return {"status": "ok"}


MAX_BODY_BYTES = 8 * 1024 * 1024
AI_RUNS_PER_HOUR = 30
_ai_calls: dict[str, list[float]] = {}


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    return (forwarded.split(",")[0].strip() if forwarded else "") or (request.client.host if request.client else "unknown")


def _ai_allowed(ip: str) -> bool:
    """Sliding one-hour window per client; over the limit the run still happens, just without the AI step."""
    now = time.time()
    recent = [t for t in _ai_calls.get(ip, []) if now - t < 3600]
    if len(recent) >= AI_RUNS_PER_HOUR:
        _ai_calls[ip] = recent
        return False
    recent.append(now)
    _ai_calls[ip] = recent
    if len(_ai_calls) > 5000:
        _ai_calls.clear()
    return True


@app.post("/analyze")
def analyze(req: AnalyzeRequest, request: Request) -> dict[str, Any]:
    """Run Obex on Terraform plan JSON or HCL, persist the run, and return Section 6 JSON + Markdown."""
    if int(request.headers.get("content-length") or 0) > MAX_BODY_BYTES:
        raise HTTPException(status_code=413, detail="Request body is larger than 8 MB.")
    with_ai = req.with_ai and _ai_allowed(_client_ip(request))
    if req.plan is None and not req.tf_text.strip():
        raise HTTPException(
            status_code=422,
            detail="Either 'plan' (terraform show -json) or 'tf_text' (.tf HCL) must be provided.",
        )

    try:
        result = run_preflight(
            plan_data=req.plan,
            tf_text=req.tf_text,
            pr=req.pr or PRMetadata(),
            config_yaml=req.config_yaml,
            with_ai=with_ai,
            max_fix_rounds=min(req.max_fix_rounds, 2),
            py_sources=req.py_files,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    post_fix = _compute_post_fix(result, req.config_yaml)

    base_dash = (
        os.environ.get("DASHBOARD_URL")
        or os.environ.get("PREFLIGHT_DASHBOARD_URL")
        or ""
    ).strip()
    run_dash_url = f"{base_dash.rstrip('/')}/runs/{result.run_id}" if base_dash else ""
    markdown_report = render_pr_comment(result, dashboard_url=run_dash_url)

    save_run(result, markdown_report=markdown_report, post_fix_result=post_fix)

    payload = result.model_dump(by_alias=True)
    payload["markdown_report"] = markdown_report
    return payload


@app.get("/runs")
def get_runs(limit: int = Query(default=50, ge=1, le=200)) -> dict[str, Any]:
    """List persisted analysis runs ordered newest first."""
    runs = list_runs(limit=limit)
    return {"runs": runs, "count": len(runs)}


@app.get("/runs/{run_id}")
def get_run(run_id: str) -> dict[str, Any]:
    """Return the full Section 6 PreflightResult JSON for a single run."""
    payload = get_run_payload(run_id)
    if payload is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
    return payload


@app.get("/runs/{run_id}/verified")
def get_run_verified(run_id: str) -> dict[str, Any]:
    """Return the post-fix PreflightResult JSON for the dashboard 'Show Verified Fix' toggle."""
    run_payload = get_run_payload(run_id)
    if run_payload is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")

    post_fix = get_post_fix_payload(run_id)
    if post_fix is None:
        raise HTTPException(
            status_code=404,
            detail="No verified patch graph is available for this run.",
        )
    return post_fix


@app.get("/runs/{run_id}/report")
def get_run_report(run_id: str) -> dict[str, str]:
    """Return the rendered GitHub PR Markdown report for a run."""
    md = get_run_markdown(run_id)
    if md is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
    return {"run_id": run_id, "markdown_report": md}


@app.get("/demos")
def list_demos() -> dict[str, Any]:
    """Expose the 3 scripted Terraform demo scenarios so the dashboard can run them live."""
    config_path = DEMOS_DIR / "preflight.yml"
    config_yaml = config_path.read_text(encoding="utf-8") if config_path.exists() else ""
    items: list[dict[str, Any]] = []
    for entry in DEMO_CATALOG:
        tf_path = DEMOS_DIR / entry["file"]
        if not tf_path.exists():
            continue
        items.append(
            {
                "id": entry["id"],
                "title": entry["title"],
                "description": entry["description"],
                "pr": entry["pr"],
                "tf_text": tf_path.read_text(encoding="utf-8"),
                "config_yaml": config_yaml,
            }
        )
    return {"demos": items}
