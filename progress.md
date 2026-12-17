# Obex — Project Progress Log

> **For any AI session (Antigravity, Claude Code, OxCode):** Read [README.md](README.md) and this file (`progress.md`) first before writing code. Update this file after every successful push.

**Repo:** `https://github.com/Shadab7621/Rack-It-Up.git`  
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

## 2. Deployed (12 Dec 2026)

- **Render (free tier):** API `https://preflight-api-lz45.onrender.com`, dashboard `https://preflight-web-fwno.onrender.com`, free Postgres, created from `render.yaml`. The service names still say `preflight-*`; the code and UI say Obex.
- Verified live: all three demos analyse, fix and verify through the deployed API (`4 -> 0`, `6 -> 0`, `5 -> 0`).
- Free-tier API sleeps when idle; open the site a few minutes before a demo.
- Fixed: the sidebar status check used `/health`, which a browser extension blocked; it now uses `/demos` (PR #11).

## 3. Demo repo and Action

- `action/post_pr_comment.py` now also sends the repo's `.tf` source (`collect_tf_text`, provider files excluded) so the API can verify the fix, not only analyse the plan. PR comments therefore show "Verification (PASSED): N -> 0".
- The report shows `Resources preserved: N/N (+M added by the fix)` when a fix adds resources.
- `obex-demo` (public) holds the workflow, `provider.tf`, an empty baseline `main.tf` and three PR branches (`demo/attack-path`, `demo/cost-trap`, `demo/ai-generated`). Repo variables `PREFLIGHT_API_URL` and `PREFLIGHT_DASHBOARD_URL` must be set under Settings -> Secrets and variables -> Actions -> Variables.

## 4. Docs

- README rewritten as a product README with the architecture diagram (`docs/architecture.svg` / `.html`, made with the diagram-design skill).
- Landing page no longer shows hackathon branding or the "Limits" section; limits are in the README.

## 5. Remaining

1. Clear the live and local databases before recording (`delete from runs;`).
2. Demo video (3 minutes or less), pitch deck, Unstop submission.
3. Optional: rename the Render services to `obex-*` (needs a Blueprint redo; `render.yaml` rename is in PR #10, not merged on purpose).

## 6. Push history

- `11 Dec 2026`: repo, engine, analyzers, verifier, Gemini explain, CLI, MCP, Action, architecture diagram.
- `11-12 Dec 2026`: API, dashboard v1, `render.yaml`, branch protection on `main`.
- `12 Dec 2026`: PR #7 engine hardening, PR #8 real-plan validation and patch normalisation, PR #9 Obex rebrand and UI redesign (landing hero, dashboard, motion, dark mode), render deploy, PR #11 status-check fix.
- `16 Dec 2026` (semi-final round): parser follows child modules, module inputs/outputs and `count`/`for_each` instance addresses (`tests/test_modules.py`).
- `16 Dec 2026`: Checkov benchmark (`docs/BENCHMARK.md`, `scripts/benchmark_checkov.py`).
- `16 Dec 2026`: PR timeline on the run page (all commits of one pull request, oldest first). Demo PR obex-demo#4 has a blocked commit then the verified fix.
- `16 Dec 2026`: team policy in preflight.yml (allowed_regions, required_tags, require_encryption, ignore_rules), `engine/analyzers/policy.py`, `tests/test_policy.py`.
- `16 Dec 2026`: exposure rules (`engine/analyzers/exposure.py`, `tests/test_exposure.py`): open S3/SQS/SNS/KMS policies, Lambda URL without auth, EKS public endpoint, RDS no backups, KMS rotation off.
- `16 Dec 2026`: real modular plan fixture (3 modules, for_each, cross-module wiring), `tests/test_modular_real_plan.py`; a specific instance reference no longer widens to every for_each instance. The pre-fix parser found no attack path on this plan.
- `16 Dec 2026`: Try page has an editable preflight.yml panel (policy, budget) with 'Add example policy' and Reset; the edited config is sent with the run.
- `16 Dec 2026`: tfsec benchmark (`scripts/benchmark_tfsec.py`, `docs/BENCHMARK.md`): tfsec 14/5/20 findings vs Obex 4/6/5; tfsec has no attack path, cost view, verdict or verified fix.
- `16 Dec 2026`: PR timeline shows one entry per commit sha (Try-page reruns no longer pile up) and scrolls sideways when long.
- `16 Dec 2026`: Infracost benchmark (`scripts/benchmark_infracost.py`): Obex expected cost is within -9% / +17% / -20% of Infracost on the three demos; Infracost has no security findings or verdict.
- `16 Dec 2026`: UI pass: page transition no longer flashes old/new content (enter-only), reduced-motion honoured app-wide, Run page ignores stale responses, 'team policy' chip on policy findings, landing gains a measured benchmark table and a 'built for real repositories' list (modules, policy, 22 rules, timeline).
- `16 Dec 2026`: charts and graph pass: sparklines use a non-overshooting curve in real pixels with a hover marker that follows the cursor; cost-chart axis labels no longer clipped; the run graph shows routes removed by the verified fix (dashed), compact columns, labels clear of nodes, height fitted to content, animated refit, readable zoom on phones.
- `16 Dec 2026`: landing hero gets a numbers strip from the benchmark (15 findings vs Checkov's 58, 3 of 3 fixes re-checked, cost within 20% of Infracost) plus a Measured nav link.

- 16 Dec 2026, branch feat/audit-fixes: spend check wired into the pipeline/API/Action (py_files); Action collects .tf recursively (root wins on duplicate declarations); destroy/replace guard for stateful resources; `unpriced-resource` warning; attack paths capped at 500 per target; API `.env` path anchored; 7 hardened fixtures (0 Obex findings vs 20 tfsec hygiene results). Suite: 92 tests.

- 16 Dec 2026, branch feat/blindspots: closed 6 evasion gaps from an external review (tests/fixtures/evasive): v5/legacy SG rules, public role trust + `svc:*` wildcards, Aurora cluster/instance, `locals` secrets + credential URLs, DynamoDB PITR, EKS node group + Aurora cost. 29 rules, 104 tests. DynamoDB is always encrypted at rest, so it is checked for PITR, not encryption.

- README refreshed: 104 tests, benchmark section (Checkov, tfsec, Infracost, hardened set), updated limits, analyzers and roadmap.

- Silent-drain wave (branch feat/silent-drain): 11 new rules (40 total), 116 tests. Closed the 11 open gaps in BLINDSPOT_GAPS_README: external/wildcard account trust, explicit IAM privesc, broad managed policies, launch templates + ASG, EKS small-desired loophole and .metal pricing, Redshift, ElastiCache, OpenSearch, Lambda provisioned concurrency and Fargate pricing, secrets beside `${}`/PATs, NAT silenced only by gateway endpoints. Fixture: tests/fixtures/evasive/silent_drain_blindspots.tf (block 95).

- Gemini audit fixes (branch fix/gemini-audit): scoped `*` action, aws_s3_bucket_acl, dynamic blocks, SG-to-SG graph edges, API GW / lambda permission / secret policy / access key / public snapshot rules, verifier rejects scale-to-zero, GPU/io2/MSK/SageMaker/Kinesis pricing, count on NAT/LB/EBS, imdsv1 FP, own-account trust FP, request size cap + AI rate limit, untrusted-input fence in the Gemini prompt. 45 rules, 128 tests. Not done: Lambda/ECS/EKS graph edges, CloudTrail/flow-log absence checks, ap-south-1 NAT rate (would change benchmark numbers), fork-PR Action permissions.

- Graph + gaps (branch feat/graph-and-gaps): Lambda URL / API Gateway / ECS / EKS attack-path edges, opt-in policy `require_flow_logs` / `require_audit_trail`, `cloudtrail-weak`, placeholder secrets at medium, fork-PR Action falls back to the job summary and API mode no longer needs the engine package, price table moved to ap-south-1 (read from Infracost) with RDS storage and the EKS control plane priced, benchmark re-run apples to apples (4,014 / 21,700 / 1,836 vs Infracost 4,091 / 18,335 / 1,836), demo 2 saves INR 12,356/mo, one Gemini cache entry regenerated.

- Cost-only graph (branch fix/cost-graph-tags): runs with no attack path now show cost/hygiene tags on each resource in a tidy grid, a note instead of 'No single edge cuts the path', and in the verified view cleared / removed / added resources are marked. Front-end only, rules and verdicts unchanged.

- Graph label + Gemini robustness (branch fix/graph-label-overlap): the tidy grid is used only when nothing is connected, so edge labels such as 0.0.0.0/0:22 are no longer covered by a node; tagged rows get extra gap. Gemini step retries once (30 s timeout) and logs the failure type; cache entries added for the demos with the example policy (demo 1 needs two rounds), so Add example policy verifies offline on all three demos.

- Arc edges (branch fix/graph-arc-edges): edges that skip a column now arc over the boxes in between, with their label at the top of the arc, so a route like public-db:5432 visibly runs Internet -> database instead of looking like it starts at a middle box. Graph drawing only.

- Graph re-fit (branch fix/graph-refit): the graph fits again at 60, 350 and 900 ms after it loads and whenever its box changes size, so the first view is never framed too small. Graph drawing only.
