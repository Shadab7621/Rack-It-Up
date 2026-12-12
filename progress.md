# Obex — Project Progress Log

> **For any AI session (Antigravity, Claude Code, OxCode):** Read [README.md](README.md) and this file (`progress.md`) first before writing code. Update this file after every successful push.

**Repo:** `https://github.com/Shadab7621/Rack-It-Up.git`  
**Hackathon:** Rack It Up 2026 (`11 Dec 2026 18:00 IST -> 13 Dec 2026 18:00 IST`)  
**Current Branch Protection:** `main` requires a Pull Request + 1 approval before merging.

---

## 1. Completed & Verified on `main`

### Person A — Deterministic Engine, AI Layer, Action & Docs
- **JSON Contract & Parser:** `engine/schema.py` (`PreflightResult` contract), `engine/parser.py` (`terraform show -json` + `python-hcl2` fallback).
- **Graph & Choke-Points:** `engine/graph.py` (`networkx.DiGraph` for `internet -> LB/SG -> EC2 -> IAM Role -> RDS/S3`, `nx.minimum_edge_cut` 1-edge `choke_points`, `blast_radius`, `${jsonencode(...)}` IAM policy parsing).
- **Deterministic Analyzers:**
  - `engine/analyzers/attack_paths.py` (internet-to-data paths, open SSH/RDP/DB/all ports, public S3 / missing public access block)
  - `engine/analyzers/cost_traps.py` + `engine/pricing.py` (INR ranges low/expected/high with `1 USD = 85 INR`, NAT Gateway, `gp2 -> gp3`, unattached EIP, oversized instances, unbounded CloudWatch logs)
  - `engine/analyzers/secrets.py` (hard-coded passwords, AWS/API keys, PEM keys)
  - `engine/analyzers/spend_guard.py` (Python AST check for unthrottled/uncached paid-AI endpoints)
- **Scoring & Runway:** `engine/scoring.py` (weighted risk score, `preflight.yml` budget & runway impact `cash_balance / monthly_burn`, deterministic `block`/`allow`).
- **Gemini AI + Self-Healing Verifier:**
  - `engine/explain.py` (`gemini-2.5-flash` via `google-genai`, structured JSON output, persistent disk cache in `engine/cache/`, deterministic fallback if key missing; API key stored locally in gitignored `.env`, placeholder in `.env.example`)
  - `engine/verifier.py` (`verify_tf_patch`, `verify_plan_patch` before/after proof)
  - `engine/pipeline.py` (`run_preflight(..., with_ai=True, max_fix_rounds=2)` multi-round self-healing loop)
- **Developer & CI Surfaces:**
  - `engine/report.py` (GitHub PR Markdown + Mermaid attack-path diagram + choke-point fix + collapsible patch)
  - `engine/cli.py` (`python -m engine.cli <file> [--config] [--ai] [--json] [--markdown]`)
  - `engine/mcp_server.py` (`analyze_terraform`, `verify_fix` via `mcp` 2.3.0 `MCPServer`)
  - `action/preflight.yml` & `action/post_pr_comment.py` (GitHub Action running `terraform plan` with dummy creds + PR comment upsert + blocking check)
- **Demo Fixtures & Architecture Diagram:**
  - `tests/fixtures/demos/` (`demo1_attack_path.tf`, `demo2_cost_trap.tf`, `demo3_ai_generated.tf`, `preflight.yml`)
  - `docs/architecture.html` & `docs/architecture.svg` (embedded in `README.md` Section 3)

### Person B — FastAPI Backend, Postgres, React Flow UI & Render Config
- **Backend (`api/`):** `api/main.py` (`GET /health`, `POST /analyze`, `GET /runs`, `GET /runs/{id}`, demos endpoint) and `api/db.py` (SQLAlchemy supporting Render Postgres + local SQLite).
- **Frontend (`web/`):** React + Vite + TypeScript + `@xyflow/react` (`OverviewPage.tsx`, `RunDetailPage.tsx`, `InfraNode.tsx`, `graphLayout.ts`, `types.ts`, `api.ts`).
- **Deploy Config:** `render.yaml` Blueprint for Render Web Service + Postgres + Static/Web Frontend.

### Verification Status (Last Run: 12 Dec 2026 14:16 IST)
- **Python Test Suite:** `.venv\Scripts\python.exe -m pytest -q` -> **`34 passed`** (covers all analyzers, parser, graph, scoring, verifier, explain, CLI, MCP, action, and API).
- **Demo 1 Live Verification:** `demo1_attack_path.tf` -> **`Verification (PASSED): 1 -> 0 findings`**.
- **Frontend Build:** `cd web; npm run build` -> **`tsc -b && vite build` passed** (`dist/` built cleanly).

---

### Engine hardening (branch `feat/engine-hardening`, Person A, 12 Dec 2026)
- **Verifier guard:** `VerificationResult` gains `resources_before/after/removed`; a patch that deletes resources (except an unattached EIP) now FAILS verification. Report shows "Resources preserved: N/N".
- **Exploitability-aware score:** `Finding.exploitability` feeds `scoring.finding_weight`; risks combine by noisy-OR (Demo 1 35 -> 90, Demo 3 100 -> 93, Demo 2 45 -> 47).
- **New rules** (`engine/analyzers/hardening.py`): `iam-admin-policy`, `unencrypted-rds`, `imdsv1-enabled`. NAT cost trap clears when an `aws_vpc_endpoint` exists (cost assumption drops).
- **Gemini prompt:** never delete resources + per-rule fix hints. Cache regenerated and committed: all 3 demos verify `4->0`, `6->0` (INR -11,513/mo), `5->0`, reproducible offline.
- Contract additions are optional fields (`web/src/types.ts` updated). **41/41 pytest.**
- Not done: real `terraform plan` validation (terraform not installed locally), `obex-demo` repo.

### Obex rebrand + UI redesign (branch `feat/ui-redesign`, Person A, 12 Dec 2026)
- **Renamed Preflight -> Obex** (UI, README, API title, PR comment). Code identifiers (`PreflightResult`, `run_preflight`, `preflight.yml`) intentionally unchanged. New flat logo (`web/public/logo.svg`, `web/src/components/Logo.tsx`).
- **Old UI discarded.** New stack: Tailwind v4 + shadcn-style primitives (Radix) + motion-free CSS entrance, GSAP ScrollTrigger + Lenis + three.js hero (lazy-loaded), Geist fonts. Direction in `web/DESIGN.md` (built with unslop principles, CC BY 4.0, github.com/heydamir/unslop).
- **Pages:** Landing (scroll-scrubbed 3D attack path: BLOCKED -> gate -> VERIFIED; static fallback on mobile / reduced motion), Overview (KPIs, runs table with filters, activity), Run (React Flow graph with Show verified fix toggle, findings, cost/runway, verification incl. resources preserved, patch, PR comment), Try it (3 demos + editable Terraform).
- Verified in a real browser against the local API (landing scroll, overview, run + verified toggle, try). NOT yet checked: dark mode, 375px mobile, Lenis on touch.
- **Dashboard v2 (after feedback "too dull"):** Overview now has sparkline KPI cards, a pipeline strip (plans -> findings -> blocked -> fixes verified -> saved), severity donut, ranked rules, cost-range and runway charts (hand-built SVG with tooltips), full-width runs table; Run page has a pipeline trace timeline and zoom controls (scroll no longer zooms the graph). `/runs` summary now includes `severity_counts`, `rules`, `monthly_low/high`, `resources`, `has_patch`.
- Project rules added: `CLAUDE.md` (Sonnet default, Opus only when needed) + `.claude/skills/advisor`.

### Real Terraform validation (branch `fix/real-plan-validation`, Person A, 12 Dec 2026)
- Installed Terraform 1.17.3; ran real `init/plan/show -json` (AWS provider ~5.0, dummy creds + skip flags). Plan-JSON analysis == HCL analysis for all 3 demos (`tests/fixtures/real_plans/`, `tests/test_real_plans.py`).
- **Found:** demo1 fixture was invalid Terraform (missing `subnets`, `assume_role_policy`, `vpc_id`) -> fixed. The demo repo needs a `provider.tf` (region + `skip_credentials_validation`, `skip_requesting_account_id`, `skip_metadata_api_check`, dummy keys).
- **Found:** "verified" AI patches were not always valid Terraform (one-line HCL for demo2; undeclared `var.db_password` for demo3). New `engine/patch.py` (`normalize_patch`) reflows HCL and declares missing variables (`default = null`). All 3 patches now `terraform plan` cleanly.
- Cache regenerated (patch text changed => keys changed). **If `patch.py` or the demo `.tf` change, regenerate cache with the API key** (`run_preflight(..., with_ai=True)` per demo) or offline demos will show PARTIAL.
- **45+ tests passing.**

## 2. What Remains (Next Steps to Win)

1. **Render Deployment (30% of Judging Score):**
   - Deploy `render.yaml` on Render (FastAPI + Render Postgres + React/Vite frontend).
   - Set `GEMINI_API_KEY` on the Render FastAPI service and `VITE_API_URL` on the Render frontend.
   - Verify the live public URL works on **phone + incognito**.
2. **`obex-demo` Separate Repo & 3 Live PRs:**
   - Create `obex-demo` on GitHub with `.github/workflows/preflight.yml` (from `action/preflight.yml`) and `PREFLIGHT_API_URL` / `PREFLIGHT_DASHBOARD_URL` repo vars.
   - Open the 3 scripted PRs (`demo1_attack_path.tf`, `demo2_cost_trap.tf`, `demo3_ai_generated.tf`) and verify PR comments + blocking checks + live Render dashboard links.
3. **Submission Assets (Due before Hour 46):**
   - Record demo video (`<= 3 min`).
   - Build pitch deck on the official Unstop template (use `docs/architecture.svg` / `docs/architecture.html`).
   - Submit on Unstop (live link, public repo, video, deck, theme).

---

## 3. Push History Log
- `11 Dec 2026`: Initialized repo, `README.md`, `engine/` deterministic core + analyzers + verifier + Gemini `explain.py` + `cli.py` + `report.py` + `mcp_server.py` + `action/` + `docs/architecture.svg`.
- `11 Dec 2026 (22:52 IST)`: Merged PR #1 (`feature/new-changes`, `9aaa5f2`) adding `api/`, `web/`, `render.yaml`, and `tests/test_api.py`.
- `12 Dec 2026 (00:15 IST)`: Enabled GitHub branch protection on `main` (PR + 1 approval required); verified `33/33` pytest and `web/` Vite build locally; added `progress.md`.
- `12 Dec 2026 (12:55 IST)`: Merged PR #5 (`fix/demo1-and-ui-polish`, `8817fea`) fixing UI layout bugs, adding Hero landing page + Lenis scroll (`33/33` pytest + `vite build` passing).
- `12 Dec 2026 (14:16 IST)`: Fixed Bug #1 in `engine/graph.py` so metadata-only IAM actions (`describe*`, `list*`, `head*`, `getbucketlocation*`) do not create attack-path edges; Demo 1 now verifies `1 -> 0` (`PASSED`), **`34/34` pytest passing**. Remaining: Render deploy + `obex-demo` + video/deck.
