"""Unit tests for the Gemini explanation and patch layer."""

from types import SimpleNamespace
from unittest.mock import patch

from engine import explain
from engine.schema import Finding


def test_explain_empty_findings_returns_safe_message():
    res = explain.explain_findings([])
    assert "Safe to merge" in res.explanation
    assert res.patch_tf == ""


def test_explain_without_api_key_falls_back_cleanly(monkeypatch, tmp_path):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(explain, "CACHE_DIR", tmp_path)
    explain._CACHE.clear()
    findings = [
        Finding(
            id="F1",
            rule="public-db",
            severity="high",
            resources=["aws_db_instance.users"],
            why="Direct internet exposure to database aws_db_instance.users.",
        )
    ]
    res = explain.explain_findings(findings)
    assert "1 finding(s)" in res.explanation
    assert "[F1]" in res.explanation


def test_explain_uses_gemini_and_caches_result(monkeypatch, tmp_path):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(explain, "CACHE_DIR", tmp_path)
    explain._CACHE.clear()

    mock_client = SimpleNamespace(
        models=SimpleNamespace(
            generate_content=lambda **kwargs: SimpleNamespace(
                text='{"explanation": "Database is public.", "patch_tf": "publicly_accessible = false"}'
            )
        )
    )

    findings = [
        Finding(
            id="F1",
            rule="public-db",
            severity="high",
            resources=["aws_db_instance.users"],
            why="Direct internet exposure.",
        )
    ]

    with patch("google.genai.Client", return_value=mock_client) as mock_ctor:
        first = explain.explain_findings(findings, tf_text='resource "aws_db_instance" "users" {}')
        second = explain.explain_findings(findings, tf_text='resource "aws_db_instance" "users" {}')

    assert first.explanation == "Database is public."
    assert first.patch_tf == "publicly_accessible = false"
    assert second == first
    assert mock_ctor.call_count == 1
