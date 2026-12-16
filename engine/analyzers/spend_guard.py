"""Stretch analyzer: Python AST check for unthrottled paid-AI API calls in request handlers."""

from __future__ import annotations

import ast

from engine.schema import Finding

AI_CALL_MODULES = ("openai", "anthropic", "genai", "google.genai", "litellm")
AI_CALL_METHODS = {"create", "generate_content", "responses", "completions", "messages"}
RATE_LIMIT_HINTS = ("cache", "lru_cache", "rate_limit", "limiter", "throttle", "redis", "ttl")
ROUTE_DECORATORS = ("get", "post", "put", "patch", "delete", "route", "api_view")


def _has_route_decorator(fn: ast.FunctionDef | ast.AsyncFunctionDef) -> bool:
    for dec in fn.decorator_list:
        text = ast.unparse(dec).lower()
        if any(f".{r}(" in text or text.startswith(r) for r in ROUTE_DECORATORS):
            return True
    return False


def _has_rate_limit_or_cache(fn: ast.FunctionDef | ast.AsyncFunctionDef) -> bool:
    for dec in fn.decorator_list:
        if any(hint in ast.unparse(dec).lower() for hint in RATE_LIMIT_HINTS):
            return True
    body_text = ast.unparse(fn).lower()
    return any(hint in body_text for hint in RATE_LIMIT_HINTS)


def _find_ai_calls(fn: ast.FunctionDef | ast.AsyncFunctionDef) -> list[str]:
    hits: list[str] = []
    for node in ast.walk(fn):
        if isinstance(node, ast.Call):
            call_str = ast.unparse(node.func)
            lower = call_str.lower()
            if any(mod in lower for mod in AI_CALL_MODULES) or (
                any(m in lower for m in AI_CALL_METHODS)
                and any(k in lower for k in ("client", "model", "ai", "llm", "gemini", "claude"))
            ):
                hits.append(call_str)
    return hits


def analyze_python_sources(files: dict[str, str] | None) -> list[Finding]:
    """Run the spend check over {path: source}; a file that does not parse is skipped, never fatal."""
    out: list[Finding] = []
    for name, source in sorted((files or {}).items()):
        try:
            out.extend(analyze_python_spend(source, filename=name))
        except SyntaxError:
            continue
    return out


def analyze_python_spend(source: str, filename: str = "app.py") -> list[Finding]:
    """Detect unthrottled/uncached paid-AI calls inside web request handlers."""
    tree = ast.parse(source, filename=filename)
    findings: list[Finding] = []

    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if not _has_route_decorator(node):
            continue
        ai_calls = _find_ai_calls(node)
        if ai_calls and not _has_rate_limit_or_cache(node):
            findings.append(
                Finding(
                    id="",
                    rule="unthrottled-ai-endpoint",
                    severity="medium",
                    resources=[f"{filename}:{node.name}"],
                    path=[f"endpoint:{node.name}", ai_calls[0]],
                    why=(
                        f"Handler '{node.name}' in {filename} calls '{ai_calls[0]}' without caching or "
                        "rate limiting (~INR 850–4,250 per 1,000 active users)."
                    ),
                )
            )

    return findings
