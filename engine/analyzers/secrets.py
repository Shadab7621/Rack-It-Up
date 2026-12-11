"""Deterministic hard-coded secrets and credential leak analyzer."""

from __future__ import annotations

import re

from engine.schema import Finding, ParsedResource

SECRET_ATTR_KEYS = {
    "password",
    "master_password",
    "secret_key",
    "access_key",
    "api_key",
    "auth_token",
    "private_key",
}

SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("aws-access-key", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("anthropic-key", re.compile(r"sk-ant-[A-Za-z0-9_-]{16,}")),
    ("openai-or-api-key", re.compile(r"sk-[A-Za-z0-9]{20,}")),
    ("private-key-pem", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("hardcoded-env-secret", re.compile(r"(?i)(?:PASSWORD|SECRET|API_KEY|TOKEN)\s*=\s*['\"]?[^\s'\"${}]{6,}")),
]


def _is_terraform_ref(value: str) -> bool:
    return "${" in value or value.startswith("var.")


def analyze_secrets(resources: list[ParsedResource]) -> list[Finding]:
    """Detect hard-coded passwords, API keys, and credentials in resource attributes."""
    findings: list[Finding] = []

    for res in resources:
        for key, value in res.attributes.items():
            if not isinstance(value, str) or not value.strip() or _is_terraform_ref(value):
                continue

            if key.lower() in SECRET_ATTR_KEYS:
                findings.append(
                    Finding(
                        id="",
                        rule="hardcoded-secret-attr",
                        severity="high",
                        resources=[res.address],
                        path=[res.address],
                        why=f"Resource {res.address} has a hard-coded '{key}' attribute.",
                    )
                )
                continue

            for pattern_name, regex in SECRET_PATTERNS:
                if regex.search(value):
                    findings.append(
                        Finding(
                            id="",
                            rule=f"hardcoded-{pattern_name}",
                            severity="high",
                            resources=[res.address],
                            path=[res.address],
                            why=f"Resource {res.address} contains a potential {pattern_name} in '{key}'.",
                        )
                    )
                    break

    return findings
