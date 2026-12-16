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
    ("github-token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}")),
    ("google-api-key", re.compile(r"AIza[0-9A-Za-z_-]{35}")),
    ("slack-token", re.compile(r"xox[baprs]-[A-Za-z0-9-]{10,}")),
    ("stripe-live-key", re.compile(r"[sr]k_live_[A-Za-z0-9]{16,}")),
    ("anthropic-key", re.compile(r"sk-ant-[A-Za-z0-9_-]{16,}")),
    ("openai-or-api-key", re.compile(r"sk-[A-Za-z0-9]{20,}")),
    ("private-key-pem", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("credential-url", re.compile(r"\b[a-z][a-z0-9+.-]*://[^\s:/@${}]+:[^\s@/${}]{3,}@")),
    ("env-secret", re.compile(r"(?i)(?:PASSWORD|SECRET|API_KEY|TOKEN)\s*=\s*['\"]?[^\s'\"${}]{6,}")),
]


_SECRET_KEY_RE = re.compile(r"(password|passwd|secret|api_?key|token)$", re.I)


_PLACEHOLDER = re.compile(
    r"(?i)^(change[-_ ]?me\w*|placeholder\w*|example\w*|dummy\w*|todo\w*|replace[-_ ]?me\w*|"
    r"fixme\w*|x{3,}|your[-_ ].*|<.*>|\*{3,}|password|secret|test(123)?|temp(orary)?|default)$"
)
_ENV_VALUE = re.compile(r"(?i)(?:PASSWORD|SECRET|API_KEY|TOKEN)\s*=\s*['\"]?([^\s'\"${}]+)")


def _is_placeholder(value: str) -> bool:
    v = value.strip().strip("'\"")
    return bool(_PLACEHOLDER.match(v)) or any(w in v.lower() for w in ("placeholder", "changeme", "override_later"))


_INTERPOLATION = re.compile(r"\$\{[^{}]*\}")


def _is_terraform_ref(value: str) -> bool:
    return "${" in value or value.startswith("var.")


def _without_refs(value: str) -> str:
    """Drop `${...}` interpolations so a literal credential next to one is still scanned."""
    return _INTERPOLATION.sub("$REF$", value)


def _walk(value, key: str = "", top: bool = True):
    """Yield (key, string, is_top_level) for every string in nested attribute blocks and maps."""
    if isinstance(value, str):
        yield key, value, top
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from _walk(v, str(k), False)
    elif isinstance(value, list):
        for v in value:
            yield from _walk(v, key, False)


def analyze_secrets(resources: list[ParsedResource]) -> list[Finding]:
    """Detect hard-coded passwords, API keys, and credentials in resource attributes."""
    findings: list[Finding] = []

    for res in resources:
        flagged: set[str] = set()
        for key, value, top in (
            item for k, v in res.attributes.items() for item in _walk(v, str(k), True)
        ):
            if not value.strip():
                continue
            whole_ref = _is_terraform_ref(value) and not _without_refs(value).strip("'\" ").replace("$REF$", "").strip("[]{}(), :")
            if whole_ref or value.startswith("var."):
                continue
            literal = _without_refs(value)

            is_secret_key = key.lower() in SECRET_ATTR_KEYS if top else bool(_SECRET_KEY_RE.search(key))
            if is_secret_key and not _is_terraform_ref(value) and (top or not value.startswith(("arn:", "/"))):
                if "attr:" + key in flagged:
                    continue
                flagged.add("attr:" + key)
                placeholder = _is_placeholder(value)
                findings.append(
                    Finding(
                        id="",
                        rule="hardcoded-placeholder-secret" if placeholder else "hardcoded-secret-attr",
                        severity="medium" if placeholder else "high",
                        resources=[res.address],
                        path=[res.address],
                        why=(
                            f"Resource {res.address} sets '{key}' to a placeholder value. It is not a real secret, but if nobody "
                            "overrides it the default ships to production and sits in state."
                            if placeholder
                            else f"Resource {res.address} has a hard-coded '{key}' attribute."
                        ),
                    )
                )
                continue

            seen: set[str] = set()
            for pattern_name, regex in SECRET_PATTERNS:
                if pattern_name not in seen and regex.search(literal):
                    if pattern_name == "env-secret":
                        m = _ENV_VALUE.search(literal)
                        if m and _is_placeholder(m.group(1)):
                            seen.add(pattern_name)
                            findings.append(
                                Finding(
                                    id="",
                                    rule="hardcoded-placeholder-secret",
                                    severity="medium",
                                    resources=[res.address],
                                    path=[res.address],
                                    why=f"Resource {res.address} sets a secret in '{key}' to a placeholder value; make sure it is overridden before it ships.",
                                )
                            )
                            continue
                    seen.add(pattern_name)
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

    return findings
