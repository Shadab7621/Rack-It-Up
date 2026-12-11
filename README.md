# Preflight

> **A pull-request gatekeeper for cloud infrastructure.** Preflight reads the Terraform change in a PR *before it is merged*, finds the dangerous and expensive mistakes, explains them in plain language, proposes a fix, **proves the fix works**, and blocks the merge until it is safe. It needs no real cloud credentials.

Built for **Rack It Up 2026** (48-hour online hackathon on Unstop, by Karma Enterprises / Rack'Em). Team of 2, both using Claude Code ("vibe coding"). Theme: **Developer Tools & Infra** (Open Innovation was the earlier plan; confirm the theme at submission).

---

## 0. Rules for any AI coding session (read first)

1. **Read this whole README before writing anything.** Do not scaffold or invent structure that is not described here. If something is missing or ambiguous, ask the user.
2. **Code may only be written during the hack: 11 Dec 2026 18:00 IST -> 13 Dec 2026 18:00 IST.** Before that, only planning, learning, accounts and design are allowed. (Rule: "All code must be written during the hackathon. Open-source libraries, frameworks, APIs and AI tools are allowed; pre-built projects are not.")
3. **The LLM never decides.** Block/allow comes only from the deterministic rules engine. Gemini only explains and drafts patches.
4. **Never use real AWS credentials.** Everything runs from code and plan JSON.
5. **Keep the codebase small and understandable.** The two humans must be able to explain every module to a judge. Prefer small functions, one test per analyzer, and ask for an explanation of any module you generate.
6. **Deploy early.** A public URL must exist by about hour 6. 30% of the score is a working deployed demo.
7. **UI work:** per the user's global CLAUDE.md, load a fitting design skill first (`taste-skill`, `frontend-ui-engineering`, `dataviz` for charts), read `~/.claude/DESIGN.md` (there is no project DESIGN.md yet), and verify UI in a real browser with the `playwright-cli` skill. Ask before adding Lenis, GSAP or React Bits.
8. **Gemini API:** use **Google Gemini** (`gemini-2.5-flash` via the official `google-genai` SDK) with `GEMINI_API_KEY` set in `.env` / Render environment variables. **Never commit API keys to git.**
9. **OxCode bonus track (REQUIRED):** We ARE competing for **"Best Build with OxCode"**. Both teammates must install OxCode (`npm install -g oxcode-ai`), authenticate (`oxcode login`), and make **all git commits using the OxCode agent** (keep default attribution enabled—do not use `--no-attribution`).
10. When a task is finished, update the **Progress log** (section 14) so the next session does not start blank.
11. **Strict Git & PR workflow:** NEVER commit or push directly to `main`. Always work on a dedicated feature branch (e.g. `feat/engine-...` for Person A, `feat/api-ui-...` for Person B), push the branch, and open a Pull Request on GitHub. Before pulling or merging a teammate's changes into local `main`, run `git fetch origin`, have the AI inspect the diff (`git diff main..origin/<branch>`) and run tests/build checks, and only pull/merge once verified.

---

## 1. The problem and the idea

Developers now assemble cloud infrastructure from Terraform and, increasingly, from AI-generated Terraform. Mistakes such as a public database, an admin IAM role, or a forgotten NAT gateway usually surface **after deployment**, when the damage or the bill already exists. AWS's own tools (Billing, CloudWatch, Amazon Q) are reactive and only see what is already running inside one AWS account. Companies also avoid handing developers raw console access.

**Preflight moves the check to the pull request**, where it is cheap to fix.

### Positioning (use in the pitch)
> "Wiz-style attack-path reasoning, but **before merge**, with **no cloud credentials**, and a **fix that proves itself**."

Be honest about neighbours and say what is different:
- **Infracost** estimates cost in PRs. **Checkov / tfsec** list flat rule violations. Paid security platforms (e.g. Wiz) do attack-path analysis, but on deployed clouds.
- Preflight combines **cost + attack paths + a verified fix** in one PR comment, and (stretch) guards AI-written infrastructure.

### What makes it different (the 5 signature ideas)
| # | Idea | Why judges care |
|---|---|---|
| 1 | **Attack-path graph**, not a flat list: internet -> load balancer -> server -> admin role -> database | Shows *why* one PR is dangerous; great visual |
| 2 | **Verified fixes**: after Claude drafts a patch, re-run the analyzers on it ("3 risks -> 0, +INR 180/month") | Answers "how do I trust an AI fix?" |
| 3 | **Deterministic decisions, LLM explanations only** | Reproducible, safe, defensible |
| 4 | **Cost traps with ranges** (low / expected / high, assumptions shown) + **runway impact** | Honest uncertainty; founders feel runway |
| 5 | **Zero cloud credentials** | Answers the "give a security tool admin keys?" objection |

Stretch (only if time): code-aware spend guard (unthrottled paid-AI calls), CLI + MCP tool so coding agents check their own Terraform, public benchmark vs Checkov.

---

## 2. Hackathon facts (source: the Unstop listing; verify on the live page)

- **Event:** Rack It Up 2026, 48-hour online hack. **Build window: 11 Dec 18:00 IST -> 13 Dec 18:00 IST.**
- **Judging:** Working deployed demo **30%** · Impact **25%** · Technical depth **25%** · Presentation **20%**.
- **Submit on Unstop:** project name + theme, **live deployed link** (any host), **public repo**, **demo video <= 3 min**, deck (PPT/PDF) on the **official template**.
- **Funnel:** submissions -> top 10 per theme (announced 16 Dec) -> **refined semi-final submission due 17 Dec 22:00 IST** (same project; new features and fixes allowed, add a "what changed" note) -> top 5 per theme (18 Dec) -> **live Demo Day 20 Dec**, winners by 21:00 IST.
- **Team:** 1-4 members; one submission per team; Unstop only. Teams keep their IP.
- **Bonus tracks:** *Best Use of Adaption* (AI partner; credits) and *Best Build with OxCode* (commit with the OxCode agent; INR 3,000 cash + perks). Sponsor-problem bests exist but their statements were not visible when this was written.
- **Open items to confirm on Unstop / WhatsApp group:** registration status (page showed "Closed" with inconsistent close times), sponsor problem statements, what counts as the "top 3 overall" cash prize.

---

## 3. Architecture

Pipeline: PR -> CI plan JSON -> resource graph -> analyzers -> **deterministic verdict** -> Claude explain + patch -> **verifier** (re-runs analyzers on the patch) -> store + dashboard, and the verdict returns to the PR as a comment and a blocking check.

```mermaid
flowchart LR
  PR["Pull request<br/>main.tf change"] -->|PUSH| ACT["GitHub Action<br/>plan.json, no creds"]
  ACT -->|JSON| GR["Parser + graph<br/>networkx, 15 types"]
  GR -->|GRAPH| AN["Analyzers<br/>paths, cost, leaks"]
  AN -->|FINDINGS| VD{{"Verdict engine<br/>deterministic gate"}}
  VD -->|IF RISKY| CL["Claude<br/>explains and drafts fix"]
  CL -->|PATCH| VF{{"Verifier<br/>re-run on the patch"}}
  VF -.->|RE-CHECK| AN
  VF -->|SAVE| API[("API + Postgres<br/>findings, history")]
  API -->|SERVE| UI["React Flow UI<br/>attack-path graph"]
  VD -.->|COMMENT + BLOCK| PR

  classDef focal fill:#fbe9e4,stroke:#bf4520,color:#2d3142;
  classDef ext fill:#e8ebf0,stroke:#5a6580,color:#2d3142;
  classDef llm fill:#f3f3f3,stroke:#999,color:#2d3142;
  class VD,VF focal;
  class PR,ACT ext;
  class CL llm;
```

The editorial version of this diagram (made with the diagram-design skill) was generated as a self-contained HTML file; the Mermaid block above is the in-README copy of the same nodes and arrows. **Focal ideas:** the deterministic *Verdict engine* and the *Verifier*.

### Data flow in words
1. A developer opens a PR that changes `*.tf`.
2. A GitHub Action runs `terraform init` + `terraform plan -out=plan.bin` with **dummy credentials and provider skip flags**, then `terraform show -json plan.bin > plan.json`, and POSTs `plan.json` to our API (or runs the engine in the Action).
3. **Parser** turns `plan.json` into a normalized list of resources; **graph builder** adds edges. 
4. **Analyzers** produce findings (attack paths, cost traps, secrets).
5. **Verdict engine** computes risk + cost delta and returns `block` or `allow`.
6. If risky, **Claude** writes a plain-language explanation and a `.tf` patch.
7. **Verifier** re-runs steps 3-5 on the patched Terraform and records "risks before/after, cost delta".
8. Results are stored in Postgres, shown in the dashboard, and posted back to the PR as a comment plus a failing/passing status check.

---

## 4. Tech stack (decided; change only with a reason)

| Layer | Choice | Notes |
|---|---|---|
| Engine | **Python 3.11+**, `networkx`, `pydantic` | Core of the project. Pure functions, easy to test |
| HCL fallback | `python-hcl2` | Only for the flat demo repo if plan JSON is a problem |
| API | **FastAPI** | `POST /analyze`, `GET /runs`, `GET /runs/{id}` |
| DB | **Postgres** (Supabase or Render) | Runs, findings, history. SQLite is acceptable for the first hours only |
| Frontend | **React + Vite + TypeScript**, **React Flow** (`@xyflow/react`) | Graph view + dashboard, mobile-friendly |
| CI | **GitHub Action** (workflow YAML) | Runs plan, calls API, posts PR comment, sets check status |
| AI | **Google Gemini (`gemini-2.5-flash`)** via `google-genai` | Structured JSON output (`GEMINI_API_KEY` in `.env`); cache results for demo PRs |
| Hosting | Render or Vercel (any host allowed) | Decide at hour 0; deploy by hour ~6 |

Not in scope: live AWS polling, LocalStack, multi-cloud adapters (post-hack / semi-final).

---

## 5. Proposed repo layout (create at hour 0; do not add more without a reason)

```
preflight/
  engine/
    schema.py        # pydantic models = the JSON contract (section 6)
    parser.py        # plan.json -> Resource list
    graph.py         # Resource list -> networkx DiGraph
    analyzers/
      attack_paths.py
      cost_traps.py
      secrets.py
      spend_guard.py # stretch (Python ast)
    scoring.py       # findings -> verdict (block/allow) + risk score
    explain.py       # Gemini: explanation + patch (structured output + disk cache)
    verifier.py      # apply patch -> re-run engine -> before/after
    pipeline.py      # run_preflight() + multi-round self-healing fix loop
    report.py        # GitHub PR Markdown + Mermaid attack-path diagram
    cli.py           # local/CI CLI (`python -m engine.cli`)
    mcp_server.py    # MCP server (`analyze_terraform`, `verify_fix`)
    pricing.py       # snapshot prices from AWS public price list
    cache/           # cached Gemini responses for instant demo runs
  api/
    main.py          # FastAPI app
    db.py
  web/               # React + Vite + React Flow
  action/            # GitHub Action workflow + small poster script
  tests/
    fixtures/        # *.plan.json (safe + dangerous samples)
README.md
```
The demo target lives in a **separate repo** (`preflight-demo`) with a few Terraform files and 3 scripted bad PRs.

---

## 6. The JSON contract (define in the first 2 hours)

The frontend builds against fixtures of this shape while the backend is still being written. Keep it in `engine/schema.py` as the single source of truth.

```jsonc
{
  "run_id": "uuid",
  "pr": { "repo": "org/demo", "number": 12, "sha": "abc123" },
  "graph": {
    "nodes": [ { "id": "aws_lb.web", "type": "aws_lb", "label": "web", "risk": "high" } ],
    "edges": [ { "from": "internet", "to": "aws_lb.web", "kind": "ingress", "label": "0.0.0.0/0:443" } ]
  },
  "findings": [
    {
      "id": "F1", "rule": "public-db", "severity": "high",
      "resources": ["aws_db_instance.users"],
      "path": ["internet", "aws_lb.web", "aws_instance.app", "aws_iam_role.app", "aws_db_instance.users"],
      "why": "deterministic explanation string"
    }
  ],
  "cost": { "monthly_low": 0, "monthly_expected": 0, "monthly_high": 0, "currency": "INR",
            "assumptions": ["NAT data: 500 GB/month"], "runway_months_before": 14, "runway_months_after": 9 },
  "verdict": { "decision": "block", "risk_score": 87, "reasons": ["F1", "F3"] },
  "ai": { "explanation": "plain-language text", "patch_tf": "unified diff or full file" },
  "verification": { "findings_before": 3, "findings_after": 0, "cost_delta_monthly": 180, "passed": true }
}
```

---

## 7. Engine design

### 7.1 Parsing (`parser.py`)
- Input: `terraform show -json` output. Read `resource_changes[]` (`type`, `name`, `address`, `change.actions`, `change.after`).
- **Important:** relationships (which security group belongs to which instance) are in `configuration.root_module.resources[].expressions` as references (e.g. `aws_security_group.web.id`). `change.after` often has *unknown* values for computed IDs (`after_unknown`). So: build **edges from `configuration` references**, read **attribute values from `change.after`**. Verify this against a real plan output on day one.
- Keep the demo repo **flat: no modules, no `for_each`**, to avoid evaluator edge cases.
- Fallback: `python-hcl2` on `.tf` files if plan generation is too fiddly.
- Plan without real credentials: dummy env vars plus provider flags `skip_credentials_validation`, `skip_requesting_account_id`, `skip_metadata_api_check`. Data sources may still need real access, so avoid them in the demo.

### 7.2 Resource types to model (~15)
`aws_instance`, `aws_security_group` (+ `aws_security_group_rule`), `aws_iam_role`, `aws_iam_policy` / `aws_iam_role_policy` / `aws_iam_role_policy_attachment`, `aws_iam_instance_profile`, `aws_s3_bucket` (+ `aws_s3_bucket_public_access_block`, ACL), `aws_db_instance`, `aws_lb` (+ listener / target group / attachment), `aws_nat_gateway`, `aws_eip`, `aws_ebs_volume`, `aws_subnet`, `aws_internet_gateway`, `aws_route_table`/route.

### 7.3 Graph (`graph.py`)
- Nodes = resources plus a virtual `internet` node. Edges = a fixed set of connection kinds:
  - `internet -> resource` when a security group allows `0.0.0.0/0` on a port, or an LB is `internal = false`
  - `lb -> instance` via target group / attachment
  - `sg -> instance/db` via security-group association
  - `instance -> role` via instance profile
  - `role -> resource` via policy statements (`Action`/`Resource`)
- IAM reasoning is **simplified**: `"Action": "*"` + `"Resource": "*"` = admin; otherwise match actions/ARNs coarsely. Say "a model, not a proof" in the pitch.

### 7.4 Analyzers (all deterministic)
| Analyzer | Detects |
|---|---|
| **attack_paths** | `networkx.all_simple_paths` from `internet` to data stores (RDS, S3) through compute and IAM; ranks by exploitability (e.g. public entry + admin role + unencrypted DB scores highest) |
| **cost_traps** | NAT gateway (hourly + per-GB), gp2 vs gp3, unattached EIP, log ingestion, oversized instance; returns **low / expected / high** with stated assumptions |
| **secrets** | hard-coded keys/passwords in resource attributes and user data |
| **spend_guard** (stretch) | Python `ast`: paid-AI API call inside a request handler without cache/rate limit; estimate cost per 1,000 users |

### 7.5 Scoring and verdict (`scoring.py`)
- Risk score from weighted findings; budget/threshold rules from a small `preflight.yml` in the target repo (`monthly_budget`, `cash_balance`, `monthly_burn`, `block_on: high`).
- **Runway impact** = how much a PR changes `cash_balance / monthly_burn` months.
- `decision = block` if any `high` finding or cost over budget, unless an approval label is present.

### 7.6 Pricing (`pricing.py`)
- Use a **snapshot** of AWS's public Price List for the ~15 types. Look up current numbers at build time; do not hard-code remembered prices. Show INR with the exchange rate stated.

### 7.7 Gemini layer (`explain.py`)
- Input: the deterministic findings (JSON). Output (structured): plain-language explanation + `.tf` patch.
- Uses `google-genai` (`gemini-2.5-flash`) with `GEMINI_API_KEY` from `.env` / environment, plus a deterministic fallback if no key is set.
- Cache responses keyed by the finding set so demo PRs are instant and stable.
- Prompt rule: "Only fix the listed findings. Do not change anything else."

### 7.8 Verifier & Self-Healing (`verifier.py`, `pipeline.py`)
- Apply the patch to the Terraform, regenerate/parse the plan (or re-parse the patched HCL), run the same analyzers, and report before/after plus cost delta.
- `run_preflight(..., with_ai=True, max_fix_rounds=2)` feeds remaining findings back into Gemini for up to 2 retry rounds to converge to `0` findings.
- `graph.py` also computes `choke_points` (`nx.minimum_edge_cut` 1-edge fixes) and `blast_radius` (internet-reachable resources).
- `report.py` renders the full GitHub PR Markdown comment (verdict badge, Mermaid attack-path graph, choke-point fix, INR cost/runway table, collapsible verified patch).
- If the verifier does not reach zero findings, say so honestly in the comment ("partially fixed").

---

## 8. GitHub Action and PR experience
- Workflow triggers on pull requests touching `**/*.tf`.
- Steps: checkout -> `terraform init/plan/show -json` (dummy creds) -> call Preflight API -> post/update **one** PR comment -> set a **required status check** (fail on `block`).
- The PR comment contains: verdict badge, top attack path (text), cost delta + runway, short AI explanation, collapsible verified patch, link to the dashboard graph.

## 9. Dashboard (React Flow)
- **Run page:** interactive node-edge graph; the red attack path is highlighted; a toggle shows the **verified fix** (graph turns green, counts drop).
- **Overview:** PR history, risks blocked, estimated INR saved, runway change.
- Mobile-first, empty/loading/error states, polished (this lifts demo and presentation scores). Use the design skills in section 0.

---

## 10. The 3 scripted demo PRs (build the demo repo around these)
1. **Attack path:** public ALB -> EC2 with admin IAM role -> RDS. Caught; verified fix removes the path.
2. **Hidden spend trap:** NAT gateway + heavy traffic assumption (+ unthrottled AI call if the spend guard exists). Runway drops from X to Y months; fix suggested and verified.
3. **AI-written Terraform:** a plausible-looking AI-generated config with a quiet misconfiguration, caught before merge (via PR; via MCP tool if built).

Each PR should be reproducible with one command and have cached Gemini output.

---

## 11. Plan for 2 people (Team Roles, Git Workflow & Person B Guide)

**Repo:** `https://github.com/Shadab7621/Rack-It-Up.git`  
**Hosting:** **Render** (FastAPI web service + Render Postgres + React/Vite web/static deployment).

### Role Assignment
> **Note for AI assistants:** Identify which teammate you are helping. By default, **Person A** is the Engine owner and **Person B** is the Product/API/UI/Deploy owner. If you are helping **Person B**, follow the **Person B Guide** and **Git & PR Workflow** below strictly.

| Person | Owns | Folders |
|---|---|---|
| **Person A (Engine)** | `schema.py`, `parser.py`, `graph.py`, `analyzers/`, `pricing.py`, `scoring.py`, `verifier.py`, unit tests on fixtures | `engine/`, `tests/fixtures/` |
| **Person B (Product, API, UI & Render)** | FastAPI backend + Postgres DB, Render deployment, React + Vite + React Flow UI, GitHub Action (`action/`), pitch assets | `api/`, `web/`, `action/` |
| **Both** | `explain.py` (Claude layer), `preflight-demo` repo + 3 scripted PRs, demo video, deck, Unstop submission | `engine/explain.py`, `preflight-demo` |

### Mandatory Git, OxCode & PR Workflow (Both Teammates)
0. **Install & log in to OxCode (required for bonus track):**
   ```bash
   npm install -g oxcode-ai
   oxcode login
   ```
   All git commits must be made using the **OxCode agent** (e.g. `oxcode "stage and commit my changes with a clear message"`) so OxCode attribution is recorded.
1. **Never push directly to `main`.** Always pull latest `main` first, then create a branch:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b feat/your-feature-name
   ```
2. **Commit & push to your branch**, then open a **Pull Request** on GitHub targeting `main`:
   ```bash
   git add .
   git commit -m "feat: short description"
   git push -u origin feat/your-feature-name
   ```
3. **Review before pulling into `main`:** When your teammate pushes a branch or opens a PR, do **not** blind-pull it into your local `main`. First run `git fetch origin`, ask your AI assistant to review `origin/<branch>` (check schema compatibility, run tests/builds), and only merge/pull into `main` once it passes.

### Person B: What to Do & How to Do It
Your job is to ship the **live deployed product** (FastAPI + Postgres + React Flow UI on Render) and the **GitHub Action**, building against the JSON contract in **Section 6** (`engine/schema.py`) so you are never blocked waiting for Person A's engine.

1. **Hours 0–2: Render & API Skeleton**
   - Wait for `main` to have `engine/schema.py` (or use the exact JSON contract in Section 6).
   - Create your branch: `git checkout -b feat/api-skeleton`.
   - Build `api/main.py` (FastAPI) and `api/db.py` (Postgres/SQLAlchemy or `psycopg`):
     - `GET /health` -> `{"status": "ok"}`
     - `POST /analyze` -> accepts `plan.json` (or mock payload), returns a valid Section 6 JSON response (use a realistic stub fixture at first) and saves the run to Postgres.
     - `GET /runs` -> lists past runs from Postgres.
     - `GET /runs/{id}` -> returns the full Section 6 JSON for one run.
   - Deploy the FastAPI service + Postgres database on **Render** early so a live API URL exists.
2. **Hours 2–6: React Flow UI Skeleton & Live Render Deploy**
   - In `web/`, initialize **React + Vite + TypeScript** + `@xyflow/react` (React Flow).
   - Remember Section 0 rule 7: load a fitting UI/design skill before writing UI code and verify in a real browser.
   - Build against mock JSON fixtures matching Section 6:
     - **Overview page:** PR history table, total risks blocked, estimated INR saved, runway impact summary.
     - **Run page:** Interactive React Flow node-edge graph (`internet -> alb -> ec2 -> role -> db`), highlighting attack-path edges in red, plus a **"Show Verified Fix"** toggle that switches to the post-fix state (graph turns green, risk count drops).
   - Deploy `web/` to **Render** (connected to your Render FastAPI URL via `VITE_API_URL`) so the public URL is live by ~Hour 6.
3. **Hours 6–24: GitHub Action & Full PR Experience**
   - In `action/`, create the GitHub Action workflow YAML + small poster script:
     - Triggers on `pull_request` touching `**/*.tf`.
     - Runs `terraform init` and `terraform plan -out=plan.bin` with dummy AWS credentials + skip flags, then `terraform show -json plan.bin > plan.json`.
     - `POST`s `plan.json` to the Render FastAPI `POST /analyze` endpoint.
     - Posts/updates **one** PR comment (verdict badge, top attack path, cost delta + runway, AI explanation, collapsible verified patch, link to the Render dashboard run page).
     - Sets a **required GitHub status check** (fails on `decision == "block"`).
4. **Hours 24–32: Wire Live Engine + Polish**
   - Replace the `POST /analyze` stub with Person A's `engine/` pipeline once merged to `main`.
   - Polish mobile responsiveness, empty/loading/error states, and test end-to-end against the 3 scripted PRs in `preflight-demo`.

**Timeline (hours from 18:00 IST, 11 Dec):**
| Hours | Goal |
|---|---|
| 0-2 | Repo, schema (section 6), fixtures, accounts, OxCode decision |
| 0-6 | **Public deploy of a skeleton** (API hello + UI hello + Action calling API) |
| 2-14 | A: parser + graph + attack paths. B: UI against fixtures |
| 14-24 | A: cost traps, scoring, runway. B: PR comment + status check, dashboard overview |
| 24-32 | Claude explain + verifier loop; cache demo outputs |
| 32-40 | Polish UI states, mobile, seed realistic data, demo repo + 3 PRs |
| 40-46 | Demo video (<= 3 min), deck on official template, README, architecture slide |
| 46-48 | **Submit by ~H46**; verify link from phone and incognito |
| 14-17 Dec | Semi-final: extra analyzers, commit-to-alert timeline, predicted-vs-actual cost, "what changed" note (due 17 Dec 22:00 IST) |
| 18-20 Dec | Demo Day rehearsal, fallback recording |

**Scope cuts for a 2-person team (cut in this order):** benchmark vs Checkov -> MCP server -> spend guard -> second analyzer polish. Never cut: parser, graph, attack paths, deterministic verdict, verifier, PR comment, deployed UI.

---

## 12. Pitch and submission checklist
**3-minute video:** 0:00 problem with a real-feeling story and number -> 0:30 live: open a bad PR, Preflight blocks it -> 1:30 how it works (architecture + verified fix) -> 2:15 impact (cost, runway, no creds) -> 2:45 roadmap.

**Judge-proofing:** state limits honestly (Terraform on AWS only, ~15 resource types, simplified IAM model, price snapshot). Be ready for "why not Checkov/Infracost?" and "what if the AI is wrong?" (answer: AI never decides; fixes are verified).

**Before submitting:** live link works on phone + incognito · repo public with README · video <= 3 min · deck on official template · theme selected · OxCode commits if chasing that track · Adaption used only where it genuinely fits.

---

## 13. Fallback idea
**Khata Copilot** (Local Business & Commerce): photo of a handwritten shop credit ledger -> structured digital ledger -> multilingual UPI payment reminders + cash-flow insights, via a vision LLM. Use only if Preflight stalls badly in the first ~8 hours.

## Glossary (for quick reference)
- **IaC / Terraform:** infrastructure described as files; `plan` previews changes, `apply` executes them.
- **plan JSON:** `terraform show -json` output with resolved values; our parser's input.
- **Security group / `0.0.0.0/0`:** a virtual firewall / "anyone on the internet".
- **IAM role + policy + instance profile:** identity, its permissions, and how an EC2 server gets it.
- **Attack path:** a chain internet -> entry -> compute -> permissions -> data.
- **NAT gateway:** lets private servers reach the internet; billed hourly plus per GB.
- **Runway:** months of cash left = cash balance / monthly burn.

## 14. Progress log (update at the end of every session)
- 11 Dec 2026: README written; no code yet. Next: confirm registration + sponsor statements, then at 18:00 IST create repo layout (section 5), schema (section 6), and the public deploy skeleton.
- 11 Dec 2026 (18:35 IST): Initialized git repo connected to `https://github.com/Shadab7621/Rack-It-Up.git`, defined Person A (Engine) / Person B (Product, API, UI & Render) split, added strict branch + PR review-before-pull workflow and Person B guide to `README.md`.
- 11 Dec 2026 (18:38 IST): Installed `oxcode-ai` (`0.12.0`) and locked in the OxCode bonus track rule in `README.md` (`npm install -g oxcode-ai`, `oxcode login`, commit via OxCode).
- 11 Dec 2026 (19:22 IST): Built deterministic engine (`schema.py`, `parser.py` + HCL fallback, `graph.py`, `attack_paths.py`, `cost_traps.py`, `secrets.py`, `pricing.py`, `scoring.py`, `verifier.py`) on `main` (10/10 tests passing); switched AI layer in `README.md` to **Google Gemini** (`gemini-2.5-flash` via `google-genai` + `GEMINI_API_KEY` in `.env`).
- 11 Dec 2026 (19:45 IST): Added `spend_guard.py` (Python AST AI-spend guard), 3 scripted demo fixtures (`tests/fixtures/demos/`), `cli.py`, persistent Gemini response cache (`engine/cache/`), multi-round **self-healing fix loop** (`run_preflight(..., max_fix_rounds=2)`), and `report.py` (GitHub PR Markdown + Mermaid attack-path diagram). **Pitch talking points:** (1) Deterministic engine decides `block`/`allow`, never the LLM; (2) Self-healing loop re-runs the engine on Gemini's patch up to 3 rounds until `0` findings are proven; (3) Zero cloud credentials required; (4) INR cost ranges + startup runway impact; (5) Auto-generated Mermaid attack-path diagram right in the PR comment.
- 11 Dec 2026 (20:30 IST): Added `mcp_server.py` (`analyze_terraform`, `verify_fix` MCP tools via `mcp` 2.3.0) and `minimum_edge_cut` choke-point + `blast_radius` graph analysis (`22/22` tests passing); updated `README.md` with all implemented features.
