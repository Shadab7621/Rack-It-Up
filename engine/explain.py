"""Gemini explanation and Terraform patch generator with caching and safe fallback."""

from __future__ import annotations

import hashlib
import json
import os
from typing import Iterable

from engine.schema import AIExplanation, Finding

DEFAULT_MODEL = "gemini-4-hydrogen"
_CACHE: dict[str, AIExplanation] = {}


def _cache_key(findings: Iterable[Finding], tf_text: str) -> str:
    payload = json.dumps(
        {
            "findings": [f.model_dump() for f in findings],
            "tf_text": tf_text,
        },
        sort_keys=True,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _fallback_explanation(findings: list[Finding]) -> AIExplanation:
    """Deterministic fallback summary when no Gemini API key is configured or API fails."""
    if not findings:
        return AIExplanation(
            explanation="No security, secret, or cost findings detected. Safe to merge.",
            patch_tf="",
        )
    bullets = "; ".join(f"[{f.id}] {f.why}" for f in findings[:5])
    return AIExplanation(
        explanation=f"Preflight blocked this change due to {len(findings)} finding(s): {bullets}",
        patch_tf="",
    )


def explain_findings(
    findings: list[Finding],
    tf_text: str = "",
    model: str = DEFAULT_MODEL,
) -> AIExplanation:
    """Generate a plain-language explanation and minimal .tf patch using Gemini."""
    if not findings:
        return _fallback_explanation(findings)

    key = _cache_key(findings, tf_text)
    if key in _CACHE:
        return _CACHE[key]

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return _fallback_explanation(findings)

    findings_json = json.dumps([f.model_dump() for f in findings], indent=2)
    prompt = (
        "You are a cloud security engineer reviewing a Terraform PR.\n"
        "Only fix the listed findings. Do not change anything else.\n"
        "Return a concise plain-language explanation (2-4 sentences) and, if Terraform HCL "
        "is provided, the complete corrected .tf file in `patch_tf`.\n\n"
        f"Findings:\n{findings_json}\n\n"
        f"Terraform HCL:\n{tf_text or '(not provided)'}"
    )

    try:
        from google import genai

        client = genai.Client(api_key=api_key)
        interaction = client.interactions.create(
            model=model,
            input=prompt,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": AIExplanation.model_json_schema(),
            },
        )
        result = AIExplanation.model_validate_json(interaction.output_text)
        _CACHE[key] = result
        return result
    except Exception:
        return _fallback_explanation(findings)
