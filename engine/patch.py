"""Deterministic hygiene for LLM-written Terraform patches (valid, readable HCL)."""

from __future__ import annotations

import re

import hcl2

_TOKEN = re.compile(r'"(?:\\.|[^"\\])*"|[{}\[\]()=,]|[^\s{}\[\]()=,"]+')
_OPERATORS = {"?", ":", "&&", "||", "==", "!=", "+", "-", "*", "/", "<", ">", "<=", ">=", "!"}
_LONG_LINE = 160


def _is_value(tok: str) -> bool:
    return tok not in _OPERATORS and tok not in {"=", ",", "{", "(", "["}


def reformat_hcl(tf: str) -> str:
    """Re-flow HCL the model squeezed onto few lines; returns the input unless provably equivalent."""
    if "<<" in tf or "#" in tf or "//" in tf or max((len(l) for l in tf.splitlines()), default=0) <= _LONG_LINE:
        return tf
    toks = _TOKEN.findall(tf)
    out: list[str] = []
    depth = nest = 0
    line: list[str] = []

    def flush() -> None:
        if line:
            out.append("  " * depth + " ".join(line))
            line.clear()

    prev = ""
    for tok in toks:
        if nest == 0:
            if tok == "{":
                line.append("{")
                flush()
                depth += 1
                prev = tok
                continue
            if tok == "}":
                flush()
                depth -= 1
                out.append("  " * depth + "}")
                prev = tok
                continue
            starts_statement = prev == "}" or (_is_value(prev) and prev != "" and _is_value(tok) and not tok.startswith('"'))
            if starts_statement:
                flush()
        if tok in "([":
            nest += 1
        elif tok in ")]":
            nest -= 1
        line.append(tok)
        prev = tok
    flush()
    text = "\n".join(out) + "\n"
    try:
        return text if hcl2.loads(text) == hcl2.loads(tf) else tf
    except Exception:
        return tf


def declare_missing_variables(tf: str) -> str:
    """Append `variable` blocks for any `var.x` the patch uses but never declares."""
    declared = set(re.findall(r'variable\s+"([A-Za-z_][\w-]*)"', tf))
    used = list(dict.fromkeys(re.findall(r"\bvar\.([A-Za-z_][\w-]*)", tf)))
    extra = ""
    for name in used:
        if name in declared:
            continue
        sensitive = "  sensitive = true\n" if re.search(r"pass|secret|key|token", name, re.I) else ""
        extra += f'\nvariable "{name}" {{\n  type    = string\n  default = null  # supply via TF_VAR_{name} / CI secret\n{sensitive}}}\n'
    return tf.rstrip("\n") + "\n" + extra if extra else tf


def normalize_patch(tf: str) -> str:
    """Make an AI patch valid, readable Terraform without changing its meaning."""
    if not tf.strip():
        return tf
    return declare_missing_variables(reformat_hcl(tf))
