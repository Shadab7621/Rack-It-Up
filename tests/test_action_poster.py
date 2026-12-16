"""Unit tests for the GitHub Action PR comment & status-check script."""

from pathlib import Path
from unittest.mock import patch

from action import post_pr_comment

FIXTURES = Path(__file__).parent / "fixtures"


def test_action_blocks_risky_plan_and_posts_comment(monkeypatch):
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_test")
    monkeypatch.setenv("GITHUB_REPOSITORY", "org/demo")
    monkeypatch.setenv("PR_NUMBER", "12")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    posted: list[tuple[str, dict | None]] = []

    def fake_gh(url, token, method="GET", payload=None):
        posted.append((method, payload))
        if method == "GET":
            return []
        return {"id": 1}

    with patch.object(post_pr_comment, "_github_request", side_effect=fake_gh):
        code = post_pr_comment.run_action(
            plan_path=FIXTURES / "attack_path.plan.json",
            dashboard_url="https://preflight.onrender.com",
        )

    assert code == 1
    assert any(m == "POST" and post_pr_comment.COMMENT_MARKER in p["body"] for m, p in posted if p)


def test_action_allows_safe_plan_and_updates_existing_comment(monkeypatch):
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_test")
    monkeypatch.setenv("GITHUB_REPOSITORY", "org/demo")
    monkeypatch.setenv("PR_NUMBER", "12")

    posted: list[tuple[str, str]] = []

    def fake_gh(url, token, method="GET", payload=None):
        posted.append((method, url))
        if method == "GET":
            return [{"id": 99, "body": f"{post_pr_comment.COMMENT_MARKER}\nold"}]
        return {"id": 99}

    with patch.object(post_pr_comment, "_github_request", side_effect=fake_gh):
        code = post_pr_comment.run_action(plan_path=FIXTURES / "safe_app.plan.json")

    assert code == 0
    assert any(m == "PATCH" and url.endswith("/comments/99") for m, url in posted)


def test_fork_pr_falls_back_to_job_summary(monkeypatch, tmp_path, capsys):
    import urllib.error

    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_TOKEN", "ghp_readonly")
    monkeypatch.setenv("GITHUB_REPOSITORY", "org/demo")
    monkeypatch.setenv("PR_NUMBER", "12")
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    def forbidden(url, token, method="GET", payload=None):
        raise urllib.error.HTTPError(url, 403, "Resource not accessible by integration", {}, None)

    with patch.object(post_pr_comment, "_github_request", side_effect=forbidden):
        code = post_pr_comment.run_action(plan_path=FIXTURES / "attack_path.plan.json")

    assert code == 1  # the verdict still fails the check
    assert "::warning::" in capsys.readouterr().out
    assert summary.read_text(encoding="utf-8").strip()
