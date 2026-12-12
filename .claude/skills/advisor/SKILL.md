---
name: advisor
description: Decide when to stay on Sonnet or escalate to Opus, and which effort level to use, for work in the Obex / Rack It Up repo. Use before spawning an Opus subagent or when a task feels hard.
---

# Advisor: model and effort routing (Obex repo only)

Quota is limited, so spend it where it changes the outcome.

## Stay on Sonnet (default)
- Writing or editing components, pages, styles, tests, docs, git, CLI scripts.
- Fixing a bug whose cause is visible in the error or diff.
- Running pytest/build and reading the output.
- Effort: **medium** (default). Use **low** for mechanical edits (renames, copy changes, formatting).

## Escalate to Opus (one targeted call)
Only when at least one is true:
1. A bug is still unexplained after **two** focused attempts.
2. A design decision affects several modules and is expensive to reverse (e.g. changing the JSON contract, verifier/scoring semantics).
3. A correctness or security question where a wrong answer would be shipped to judges (e.g. "can the verifier be fooled?").
4. A final read-through of a high-stakes artefact (pitch script, README claims) is wanted.

How: call the Agent tool with `model: "opus"`, a self-contained prompt (goal, file paths, what was already tried, the exact question), and ask for a short answer plus the files to change. Then continue on Sonnet. Set `effort: "high"` only for cases 2-3; otherwise leave effort unset. Never use `max`.

## Never
- Do not run whole sessions or UI builds on Opus.
- Do not spawn subagents for searches or edits that are quicker inline.
- Do not repeat browser screenshots to iterate on small visual tweaks; batch tweaks, then verify once.
