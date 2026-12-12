# OxCode use

How **Team Matrix** used **OxCode** (`oxcode-ai v0.12.0`) on the Rack-It-Up / Obex repository. Every commit below carries the trailer
`Co-authored-by: OxCode <348304377+oxcode-agent@users.noreply.github.com>`.

OxCode's free plan ran out of runs on 12 December, so the final polish, deployment and documentation were done with Claude Code instead.

## Totals (computed from `git log` on `main`)

| | |
|---|---|
| Commits with the OxCode trailer | **21** of 33 non-merge commits on `main` |
| By team member | `Shadab7621`: 19 commits, `Siddhant More`: 2 commits (`aa3f7a0`, `824715b`) |
| Cumulative diff of those commits | 11,108 insertions, 6,282 deletions, 212 file touches |

Verify it yourself:

```bash
git log --all -i --grep="Co-authored-by: OxCode"
```

## 1. Project setup and documentation (2 commits)

| Commit | Date | Author | Change |
|---|---|---|---|
| `4a1094b` | 2026-12-11 | Shadab7621 | docs: require oxcode-ai and OxCode commits in README |
| `84b8b9b` | 2026-12-11 | Shadab7621 | docs: README update for MCP server, choke-point analysis, self-healing loop, report module |

## 2. Deterministic engine, analyzers and verification (7 commits)

| Commit | Date | Author | Change |
|---|---|---|---|
| `19bb5d1` | 2026-12-11 | Shadab7621 | engine schema, plan parser, resource graph, fixtures |
| `c7b6b79` | 2026-12-11 | Shadab7621 | deterministic analyzers, pricing, scoring, pipeline, unit tests |
| `771a849` | 2026-12-11 | Shadab7621 | HCL fallback parser and before/after verifier |
| `b52ae97` | 2026-12-11 | Shadab7621 | spend_guard AST analyzer, 3 demo fixtures, `run_preflight` |
| `a8574aa` | 2026-12-12 | Shadab7621 | fix: ignore metadata-only IAM actions in the attack-path graph (demo 1: 1 to 0) |
| `081073b` | 2026-12-12 | Shadab7621 | engine hardening: verifier resource guard, exploitability scoring, IAM/RDS/IMDS rules, regenerated demo cache |
| `e01dc1e` | 2026-12-12 | Shadab7621 | validate against a real terraform plan, normalize AI patches to valid HCL, fix demo 1 fixture |

## 3. Gemini AI layer, self-healing, CLI and MCP server (4 commits)

| Commit | Date | Author | Change |
|---|---|---|---|
| `be0965d` | 2026-12-11 | Shadab7621 | switch AI layer to Gemini, add `explain.py` |
| `9ca37f6` | 2026-12-11 | Shadab7621 | CLI, gemini-2.5-flash disk cache, verified demo cache |
| `9bbaa24` | 2026-12-11 | Shadab7621 | self-healing fix loop and PR Markdown/Mermaid report |
| `86c2f4d` | 2026-12-11 | Shadab7621 | MCP server and `minimum_edge_cut` choke-point analysis |

## 4. Frontend, interactive graph and rebrand to Obex (8 commits)

| Commit | Date | Author | Change |
|---|---|---|---|
| `aa3f7a0` | 2026-12-12 | Siddhant More | light bento UI, fluid tabs, cursor tooltips, dark mode |
| `824715b` | 2026-12-12 | Siddhant More | spacious hero landing page, Lenis scroll, fluid transitions |
| `900439c` | 2026-12-12 | Shadab7621 | rebrand to Obex and rebuild the UI (3D hero, overview, run, try) |
| `d662c4b` | 2026-12-12 | Shadab7621 | dashboard v2: sparkline KPIs, pipeline strip, charts, run trace |
| `93c14f0` | 2026-12-12 | Shadab7621 | UI polish: typography, shared theme store, motion, spotlight cards |
| `1a1aa7e` | 2026-12-12 | Shadab7621 | landing polish: smoother hero, nav rail, theme toggle, dark graph controls |
| `f0609c5` | 2026-12-12 | Shadab7621 | premium polish: view-transition theme switch, themed scrollbars, animated verify toggle |
| `8ce3e08` | 2026-12-12 | Shadab7621 | Obex wordmark font, curtain transition, animated how-it-works, hover-reactive charts |
