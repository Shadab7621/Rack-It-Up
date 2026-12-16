"""GitHub Action helper: call Obex API (or local engine) and post/update PR comment."""

from __future__ import annotations

import argparse
import json
import os
import re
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


_DECL = re.compile(r'^\s*resource\s+"([^"]+)"\s+"([^"]+)"', re.M)


def collect_tf_text(root: Path) -> str:
    """Concatenate .tf sources (root first, then nested dirs) so the API can verify a fix.

    Provider files and .terraform are skipped. A nested file that declares a resource
    already declared by an earlier file is skipped (the root module wins), so a module
    copy never double-counts a resource.
    """
    files = sorted(
        (p for p in root.rglob("*.tf") if not any(part in _SKIP_DIRS for part in p.relative_to(root).parts[:-1])),
        key=lambda p: (len(p.relative_to(root).parts), p.as_posix()),
    )
    parts: list[str] = []
    seen: set[tuple[str, str]] = set()
    for path in files:
        if path.name.startswith("provider"):
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        decls = set(_DECL.findall(text))
        if decls & seen:
            continue
        seen |= decls
        parts.append(text)
    return "\n".join(parts)


_SKIP_DIRS = {".git", ".venv", "venv", "env", "node_modules", "__pycache__", "tests", "test", ".terraform", "site-packages"}
MAX_PY_FILES = 40
MAX_PY_BYTES = 200_000


def collect_py_files(root: Path) -> dict[str, str]:
    """Python sources under root for the AI-spend check (skips vendored dirs, tests, huge files)."""
    out: dict[str, str] = {}
    for path in sorted(root.rglob("*.py")):
        rel = path.relative_to(root)
        if any(part in _SKIP_DIRS for part in rel.parts[:-1]):
            continue
        try:
            if path.stat().st_size > MAX_PY_BYTES:
                continue
            out[rel.as_posix()] = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if len(out) >= MAX_PY_FILES:
            break
    return out


def _call_preflight_api(
    api_url: str,
    plan_data: dict[str, Any],
    pr_meta: dict[str, Any],
    config_yaml: str | None,
    tf_text: str = "",
    py_files: dict[str, str] | None = None,
) -> dict[str, Any]:
    endpoint = f"{api_url.rstrip('/')}/analyze"
    body = json.dumps(
        {
            "plan": plan_data,
            "tf_text": tf_text,
            "pr": pr_meta,
            "config_yaml": config_yaml,
            "py_files": py_files or {},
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


def _publish(repo: str, pr_number: int, token: str, markdown: str) -> None:
    """Post the PR comment; when the token cannot write (a pull request from a fork), use the job summary."""
    if token and repo and pr_number:
        try:
            _upsert_pr_comment(repo, pr_number, token, markdown)
            return
        except urllib.error.HTTPError as exc:
            if exc.code not in (401, 403, 404):
                raise
            print(
                f"::warning::Could not comment on the pull request (HTTP {exc.code}). "
                "This is normal for pull requests from forks, where GitHub gives the workflow a read-only token. "
                "The report is in the job summary."
            )
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(markdown + "\n")
    print(markdown)


def run_action(
    plan_path: Path,
    config_path: Path | None = None,
    api_url: str = "",
    dashboard_url: str = "",
    tf_root: Path | None = None,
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
        tf_text = collect_tf_text(tf_root) if tf_root else ""
        py_files = collect_py_files(tf_root) if tf_root else {}
        result_dict = _call_preflight_api(api_url, plan_data, pr_meta, config_yaml, tf_text, py_files)
        # The API returns the finished comment, so this path needs nothing from the engine package.
        markdown = result_dict.get("markdown_report")
        if not markdown:
            from engine.report import render_pr_comment
            from engine.schema import PreflightResult

            result = PreflightResult.model_validate(result_dict)
            dash = f"{dashboard_url.rstrip('/')}/runs/{result.run_id}" if dashboard_url else ""
            markdown = render_pr_comment(result, dashboard_url=dash)
        decision = (result_dict.get("verdict") or {}).get("decision", "allow")
    else:
        from engine.pipeline import run_preflight
        from engine.report import render_pr_comment
        from engine.schema import PRMetadata

        result = run_preflight(
            plan_data=plan_data,
            tf_text=collect_tf_text(tf_root) if tf_root else "",
            pr=PRMetadata(**pr_meta),
            config_yaml=config_yaml,
            with_ai=True,
            py_sources=collect_py_files(tf_root) if tf_root else None,
        )
        dash = f"{dashboard_url.rstrip('/')}/runs/{result.run_id}" if dashboard_url else ""
        markdown = render_pr_comment(result, dashboard_url=dash)
        decision = result.verdict.decision

    _publish(repo, pr_number, os.environ.get("GITHUB_TOKEN", "").strip(), markdown)

    return 1 if decision == "block" else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Obex GitHub Action PR commenter")
    parser.add_argument("--plan", required=True, help="Path to terraform show -json plan.json")
    parser.add_argument("--config", default="preflight.yml", help="Optional preflight.yml path")
    parser.add_argument("--tf-dir", default=".", help="Directory with the .tf sources (sent so the fix can be verified)")
    args = parser.parse_args(argv)

    return run_action(
        plan_path=Path(args.plan),
        config_path=Path(args.config) if args.config else None,
        api_url=os.environ.get("PREFLIGHT_API_URL", ""),
        dashboard_url=os.environ.get("PREFLIGHT_DASHBOARD_URL", ""),
        tf_root=Path(args.tf_dir),
    )


if __name__ == "__main__":
    raise SystemExit(main())
