"""SQLAlchemy persistence for Preflight analysis runs (Postgres on Render, SQLite locally)."""

from __future__ import annotations

import json
import os
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text, create_engine, desc, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from engine.schema import PreflightResult

DEFAULT_SQLITE_URL = "sqlite:///./preflight.db"


def normalize_database_url(raw_url: str | None) -> str:
    """Normalize Render/Heroku postgres URLs for SQLAlchemy + psycopg3."""
    url = (raw_url or "").strip()
    if not url:
        return DEFAULT_SQLITE_URL
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


class Base(DeclarativeBase):
    """Base class for SQLAlchemy ORM models."""


class RunRecord(Base):
    """Persisted Preflight PR analysis run."""

    __tablename__ = "runs"

    run_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )
    repo: Mapped[str] = mapped_column(String(255), nullable=False, default="org/demo")
    pr_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    sha: Mapped[str] = mapped_column(String(64), nullable=False, default="local")
    decision: Mapped[str] = mapped_column(String(16), nullable=False, default="allow")
    risk_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    findings_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    monthly_expected: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    currency: Mapped[str] = mapped_column(String(16), nullable=False, default="INR")
    runway_months_before: Mapped[float | None] = mapped_column(Float, nullable=True)
    runway_months_after: Mapped[float | None] = mapped_column(Float, nullable=True)
    blast_radius: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    verified_passed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    findings_before: Mapped[int | None] = mapped_column(Integer, nullable=True)
    findings_after: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cost_delta_monthly: Mapped[float | None] = mapped_column(Float, nullable=True)
    result_json: Mapped[str] = mapped_column(Text, nullable=False)
    post_fix_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    markdown_report: Mapped[str] = mapped_column(Text, nullable=False, default="")


_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None
_configured_url: str | None = None


def configure_engine(database_url: str | None = None) -> Engine:
    """Create or reconfigure the SQLAlchemy engine and session factory."""
    global _engine, _SessionLocal, _configured_url
    url = normalize_database_url(database_url if database_url is not None else os.environ.get("DATABASE_URL"))
    if _engine is not None and _configured_url == url:
        return _engine

    if _engine is not None:
        _engine.dispose()

    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    _engine = create_engine(url, pool_pre_ping=True, connect_args=connect_args)
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    _configured_url = url
    return _engine


def init_db(database_url: str | None = None) -> None:
    """Initialize database tables."""
    engine = configure_engine(database_url)
    Base.metadata.create_all(bind=engine)


@contextmanager
def get_session() -> Iterator[Session]:
    """Yield a transactional SQLAlchemy session."""
    if _SessionLocal is None:
        init_db()
    assert _SessionLocal is not None
    session = _SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def _run_stats(rec: RunRecord) -> dict[str, Any]:
    """Per-run aggregates for dashboard charts (severity mix, rules hit, cost range, size)."""
    try:
        payload = json.loads(rec.result_json)
    except (TypeError, ValueError):
        payload = {}
    findings = payload.get("findings", []) or []
    severity = {"high": 0, "medium": 0, "low": 0}
    rules: dict[str, int] = {}
    for f in findings:
        severity[f.get("severity", "low")] = severity.get(f.get("severity", "low"), 0) + 1
        rules[f.get("rule", "unknown")] = rules.get(f.get("rule", "unknown"), 0) + 1
    cost = payload.get("cost", {}) or {}
    nodes = (payload.get("graph", {}) or {}).get("nodes", []) or []
    verification = payload.get("verification") or {}
    return {
        "severity_counts": severity,
        "rules": rules,
        "monthly_low": cost.get("monthly_low", 0.0),
        "monthly_high": cost.get("monthly_high", 0.0),
        "resources": max(0, len(nodes) - 1),
        "has_patch": bool(((payload.get("ai") or {}).get("patch_tf") or "").strip()),
        "resources_removed": verification.get("resources_removed", []),
    }


def _summarize_record(rec: RunRecord) -> dict[str, Any]:
    """Convert a RunRecord into a compact summary dict for GET /runs."""
    return {
        **_run_stats(rec),
        "run_id": rec.run_id,
        "created_at": rec.created_at.isoformat() if rec.created_at else None,
        "pr": {
            "repo": rec.repo,
            "number": rec.pr_number,
            "sha": rec.sha,
        },
        "verdict": {
            "decision": rec.decision,
            "risk_score": rec.risk_score,
        },
        "findings_count": rec.findings_count,
        "cost": {
            "monthly_expected": rec.monthly_expected,
            "currency": rec.currency,
            "runway_months_before": rec.runway_months_before,
            "runway_months_after": rec.runway_months_after,
        },
        "blast_radius": rec.blast_radius,
        "verification": (
            {
                "passed": rec.verified_passed,
                "findings_before": rec.findings_before,
                "findings_after": rec.findings_after,
                "cost_delta_monthly": rec.cost_delta_monthly,
            }
            if rec.verified_passed is not None
            else None
        ),
        "has_verified_graph": rec.post_fix_json is not None,
    }


def save_run(
    result: PreflightResult,
    markdown_report: str = "",
    post_fix_result: PreflightResult | None = None,
) -> dict[str, Any]:
    """Persist a PreflightResult (and optional post-fix graph) to the database."""
    result_payload = result.model_dump(by_alias=True)
    post_fix_payload = (
        json.dumps(post_fix_result.model_dump(by_alias=True))
        if post_fix_result is not None
        else None
    )

    with get_session() as session:
        record = RunRecord(
            run_id=result.run_id,
            created_at=datetime.now(timezone.utc),
            repo=result.pr.repo,
            pr_number=result.pr.number,
            sha=result.pr.sha,
            decision=result.verdict.decision,
            risk_score=result.verdict.risk_score,
            findings_count=len(result.findings),
            monthly_expected=result.cost.monthly_expected,
            currency=result.cost.currency,
            runway_months_before=result.cost.runway_months_before,
            runway_months_after=result.cost.runway_months_after,
            blast_radius=result.graph.blast_radius,
            verified_passed=result.verification.passed if result.verification else None,
            findings_before=result.verification.findings_before if result.verification else None,
            findings_after=result.verification.findings_after if result.verification else None,
            cost_delta_monthly=result.verification.cost_delta_monthly if result.verification else None,
            result_json=json.dumps(result_payload),
            post_fix_json=post_fix_payload,
            markdown_report=markdown_report,
        )
        session.merge(record)
        session.flush()
        return _summarize_record(record)


def list_runs(limit: int = 50) -> list[dict[str, Any]]:
    """Return recent Preflight runs ordered newest first."""
    with get_session() as session:
        stmt = select(RunRecord).order_by(desc(RunRecord.created_at)).limit(limit)
        records = session.scalars(stmt).all()
        return [_summarize_record(rec) for rec in records]


def get_run_payload(run_id: str) -> dict[str, Any] | None:
    """Return the full Section 6 PreflightResult JSON dict for a run_id."""
    with get_session() as session:
        rec = session.get(RunRecord, run_id)
        if rec is None:
            return None
        return json.loads(rec.result_json)


def get_post_fix_payload(run_id: str) -> dict[str, Any] | None:
    """Return the post-fix PreflightResult JSON dict for a run_id if available."""
    with get_session() as session:
        rec = session.get(RunRecord, run_id)
        if rec is None or not rec.post_fix_json:
            return None
        return json.loads(rec.post_fix_json)


def get_run_markdown(run_id: str) -> str | None:
    """Return the rendered GitHub PR Markdown report for a run_id."""
    with get_session() as session:
        rec = session.get(RunRecord, run_id)
        if rec is None:
            return None
        return rec.markdown_report
