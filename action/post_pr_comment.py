"""GitHub Action helper: call Preflight API (or local engine) and post/update PR comment."""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

COMMENT_MARKER = "<!-- preflight-gatekeeper -->"


def _github_request(
    url: str,
    token: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> Any:
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=body,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "preflight-gatekeeper",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def _call_preflight_api(
    api_url: str,
    plan_data: dict[str, Any],
    pr_meta: dict[str, Any],
    config_yaml: str | None,
) -> dict[str, Any]:
    endpoint = f"{api_url.rstrip('/')}/analyze"
    body = json.dumps(
        {
            "plan": plan_data,
            "pr": pr_meta,
            "config_yaml": config_yaml,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=body,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _upsert_pr_comment(repo: str, pr_number: int, token: str, body: str) -> None:
    marked_body = f"{COMMENT_MARKER}\n{body}"
    comments_url = f"https://api.github.com/repos/{repo}/issues/{pr_number}/comments"
    existing = _github_request(comments_url, token) or []
    for comment in existing:
        if COMMENT_MARKER in (comment.get("body") or ""):
            patch_url = f"https://api.github.com/repos/{repo}/issues/comments/{comment['id']}"
            _github_request(patch_url, token, method="PATCH", payload={"body": marked_body})
            return
    _github_request(comments_url, token, method="POST", payload={"body": marked_body})


def run_action(
    plan_path: Path,
    config_path: Path | None = None,
    api_url: str = "",
    dashboard_url: str = "",
) -> int:
    """Analyze plan.json via API (or local engine), post PR comment, and return exit code."""
    plan_data = json.loads(plan_path.read_text(encoding="utf-8"))
    config_yaml = (
        config_path.read_text(encoding="utf-8")
        if config_path and config_path.exists()
        else None
    )

    repo = os.environ.get("GITHUB_REPOSITORY", "org/demo")
    pr_number = int(os.environ.get("PR_NUMBER", "1") or "1")
    sha = os.environ.get("GITHUB_SHA", "local")
    pr_meta = {"repo": repo, "number": pr_number, "sha": sha}

    if api_url:
        result_dict = _call_preflight_api(api_url, plan_data, pr_meta, config_yaml)
        from engine.report import render_pr_comment
        from engine.schema import PreflightResult

        result = PreflightResult.model_validate(result_dict)
        dash = f"{dashboard_url.rstrip('/')}/runs/{result.run_id}" if dashboard_url else ""
        markdown = result_dict.get("markdown_report") or render_pr_comment(result, dashboard_url=dash)
        decision = result.verdict.decision
    else:
        from engine.pipeline import run_preflight
        from engine.report import render_pr_comment
        from engine.schema import PRMetadata

        result = run_preflight(
            plan_data=plan_data,
            pr=PRMetadata(**pr_meta),
            config_yaml=config_yaml,
            with_ai=True,
        )
        dash = f"{dashboard_url.rstrip('/')}/runs/{result.run_id}" if dashboard_url else ""
        markdown = render_pr_comment(result, dashboard_url=dash)
        decision = result.verdict.decision

    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token and repo and pr_number:
        _upsert_pr_comment(repo, pr_number, token, markdown)
    else:
        print(markdown)

    return 1 if decision == "block" else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Preflight GitHub Action PR commenter")
    parser.add_argument("--plan", required=True, help="Path to terraform show -json plan.json")
    parser.add_argument("--config", default="preflight.yml", help="Optional preflight.yml path")
    args = parser.parse_args(argv)

    return run_action(
        plan_path=Path(args.plan),
        config_path=Path(args.config) if args.config else None,
        api_url=os.environ.get("PREFLIGHT_API_URL", ""),
        dashboard_url=os.environ.get("PREFLIGHT_DASHBOARD_URL", ""),
    )


if __name__ == "__main__":
    raise SystemExit(main())
