# Obex

**Stop risky Terraform before it merges.**

Obex is a pull-request gatekeeper for cloud infrastructure. It reads the Terraform change in a PR, traces how an attacker could reach your data, prices what the change will cost, and blocks the merge until a fix is **verified**. It needs no cloud credentials.

[**Live demo**](https://preflight-web-fwno.onrender.com) · [Dashboard](https://preflight-web-fwno.onrender.com/overview) · [API](https://preflight-api-lz45.onrender.com/docs) · [Demo repo](https://github.com/Shadab7621/obex-demo)

---

## Why

Cloud mistakes usually show up after deployment, when the breach or the bill already exists. A public load balancer in front of a server with an admin role that can read an unencrypted database is one pull request away. A forgotten NAT gateway quietly costs more than the runway can take. Billing alerts, CloudWatch and security platforms all look at what is already running.

Obex moves the check to the pull request, where fixing it is cheap, and it works on AI-written Terraform too.

## What it does

| | |
|---|---|
| **Attack paths, not flat lists** | Builds a graph of network, compute and IAM edges and finds every route from the internet to a database or bucket, ranked by how exploitable it is. It also finds the one edge that cuts the path. |
| **A verdict made by rules** | The block or allow decision comes from a deterministic rules engine. The same PR always gets the same answer. |
| **Cost and runway** | Prices the change in INR as a low, expected and high range with the assumptions shown, then converts it into months of runway. |
| **A fix that proves itself** | Gemini explains the finding and drafts a patch. Obex re-runs every analyzer on the patch and only calls it fixed at zero findings with no resources deleted. |
| **No cloud credentials** | Runs on `terraform plan` JSON produced with dummy credentials. Your cloud is never touched. |

The AI never decides. It explains and drafts; the engine blocks and re-checks.

## Obex v2 (December 2026)

v2 is everything added after the first submission, driven by benchmarking Obex against Checkov, tfsec and Infracost and testing it with an evasive Terraform file:

- **Four more blind spots closed.** Rules for roles anyone can assume (`iam-public-trust`) and service-wide wildcards such as `iam:*` (`iam-service-wildcard`). Aurora clusters and DynamoDB tables are now covered, along with `aws_vpc_security_group_ingress_rule` and legacy `aws_security_group_rule` ports opened to the internet.
- **Secrets that hide.** Passwords kept in `locals` and credentials inside connection URLs (`hardcoded-credential-url`) are now caught, including in nested attributes.
- **Risky plans.** A plan that destroys or recreates a database, bucket, volume or table is flagged (`stateful-replacement`, `stateful-deletion`) for a human to review.
- **Cost accuracy.** `count` is honoured, EKS node groups are priced at min, desired and max size (`oversized-node-group`), more EC2 and RDS sizes are priced, and a size missing from the table is reported as `unpriced-resource`.
- **Spend guard.** Paid-AI endpoints with no cache or rate limit (`unthrottled-ai-endpoint`) are found in the Python files the Action sends.
- **Modules and policy.** The Action reads child modules, and team policy (allowed regions, required tags, encryption) goes through the same verdict and verifier.
- **Benchmarks.** Checkov raises 58 findings and tfsec 39 on the three demos, Obex 15. Costs are within ±20% of Infracost. Obex raises 0 findings on 7 hardened configs. See [`docs/BENCHMARK.md`](docs/BENCHMARK.md).
- **Silent-drain wave.** Auto Scaling groups built from launch templates (priced, with IMDSv1 and unencrypted EBS flagged), Redshift, ElastiCache and OpenSearch (priced and checked for exposure and encryption), idle Lambda provisioned concurrency, Fargate services, roles that trust another account with no condition, `iam:PassRole` and other privilege-escalation actions on every resource, broad managed policies such as `PowerUserAccess`, credentials hidden next to a `${...}` interpolation, GitHub and Google tokens, EKS node groups with a small desired size but a huge max, `.metal` instances, and a NAT gateway no longer treated as cheap because of an Interface endpoint.
- **Found by an independent audit.** `Action = "*"` on a named resource, public S3 ACLs set through `aws_s3_bucket_acl`, `dynamic` blocks (expanded from literals and variable defaults), security-group-to-security-group chains in the attack path, unauthenticated API Gateway methods, `aws_lambda_permission` for any principal, Secrets Manager resource policies, static IAM access keys, snapshots and AMIs shared with everyone, GPU instances, `io2` provisioned IOPS, MSK, SageMaker and Kinesis pricing, and `count` on NAT gateways and load balancers. The verifier now rejects a fix that scales a service to zero, `/analyze` caps the request size and rate-limits the AI step per client, and pull-request text is fenced as untrusted data in the Gemini prompt.
- **Compute paths and logging.** Attack paths now run through Lambda function URLs, API Gateway, ECS services behind a public load balancer and public EKS clusters, not only EC2. Flow-log and audit-trail requirements are opt-in team policy, because only your own policy can say they are needed.
- **Fork pull requests.** When GitHub gives the workflow a read-only token, the Action writes the report to the job summary instead of failing, and still fails the check on a block. In API mode it no longer needs the `engine` package.
- **Prices in your region.** The price table is now Asia Pacific (Mumbai), read from Infracost's price list (it was us-east-1). RDS storage and the EKS control plane are priced. Against Infracost in the same region the demos are within 20% again: 4,014, 21,700 and 1,836 a month against 4,091, 18,335 and 1,836.
- **v2 totals: 47 built-in rules and 136 tests.**

## How it works

![Obex architecture](docs/architecture.svg)

1. A developer opens a PR that changes `*.tf`.
2. A GitHub Action runs `terraform plan` with dummy credentials and sends the plan JSON and the Terraform source to the Obex API.
3. The **parser** turns the plan into resources and the **graph builder** connects them (internet, security groups, load balancers, instances, IAM roles, data stores).
4. **Analyzers** raise findings: attack paths, cost traps, hard-coded secrets (including passwords kept in `locals` and credentials inside connection URLs), IAM and encryption hardening, risky destroys and replacements, and unthrottled paid-AI endpoints.
5. The **verdict engine** scores risk and cost and decides `block` or `allow`.
6. If the PR is risky, **Gemini** writes a plain-language explanation and a `.tf` patch.
7. The **verifier** applies the patch, re-runs the analyzers, and checks that findings dropped to zero and no resource was deleted. Up to two repair rounds if not.
8. The result is stored in Postgres, shown in the dashboard, and posted back to the PR as a comment and a failing or passing check.

## The three demo pull requests

| Demo | What is wrong | Result |
|---|---|---|
| **Attack path** | Public ALB, a server with an admin IAM role, an unencrypted RDS database | Score 90, 4 findings, fixed to 0 |
| **Cost trap** | NAT gateway, an oversized instance, a legacy volume, an unattached IP | Score 47, 6 findings, fixed to 0, saves about INR 12,400 a month |
| **AI-written Terraform** | Reads fine in review but has a hard-coded password, open SSH and a public bucket | Score 93, 5 findings, fixed to 0 |

Run them from the **Try it** page, or in the [demo repo](https://github.com/Shadab7621/obex-demo) where each one is a real pull request with a comment from the Action.

## Rules it checks

`attack-path` · `public-db` · `open-all-ports` · `open-sensitive-port` (SSH, RDP, databases) · `public-s3-bucket` · `s3-no-public-access-block` · `iam-admin-policy` · `unencrypted-rds` · `imdsv1-enabled` · `hardcoded-secret-attr` · `nat-gateway-cost-trap` · `gp2-instead-of-gp3` · `unattached-eip` · `oversized-instance` · `oversized-rds` · `unbounded-log-retention` · `unthrottled-ai-endpoint` (paid-AI endpoints with no cache or rate limit, found with Python `ast`; runs on the `.py` files the Action sends, reported but never auto-fixed) · `public-resource-policy` (S3, SQS, SNS, KMS policy open to `*` with no condition) · `lambda-url-no-auth` · `eks-public-endpoint` · `rds-no-backups` · `kms-rotation-disabled` · `iam-public-trust` (a role any AWS account can assume) · `iam-service-wildcard` (`iam:*`, `rds:*` and similar on every resource) · `dynamodb-no-pitr` · `oversized-node-group` (EKS) · `stateful-replacement` / `stateful-deletion` (a plan that destroys or recreates a database, bucket, volume or table; reported for a human, never auto-fixed) · `unpriced-resource` (an instance size missing from the price table) · `iam-external-trust` (a role trusting another account with no ExternalId or org condition) · `iam-privilege-escalation` (`iam:PassRole`, `iam:CreateAccessKey`, `iam:AttachRolePolicy` and similar on every resource) · `broad-secrets-access` · `iam-broad-managed-policy` (`PowerUserAccess`, `IAMFullAccess`, any `*FullAccess`) · `unencrypted-ebs` · `unencrypted-data-service` (Redshift, ElastiCache, OpenSearch) · `public-redshift` · `oversized-fleet` (Auto Scaling groups) · `oversized-data-cluster` · `idle-provisioned-concurrency` (Lambda) · `oversized-fargate-service` · `api-gw-no-auth` · `lambda-public-permission` · `iam-static-access-key` · `public-snapshot` · `unexpanded-dynamic-block` (a `dynamic` block whose `for_each` cannot be resolved from raw `.tf`) · `cloudtrail-weak` (a trail that is off, single-region or without log validation) · `hardcoded-placeholder-secret` (a `changeme`-style default; medium, because it is not a real secret but still ships)

Team policy rules, off until configured: `region-not-allowed` · `missing-required-tags` · `encryption-required` · `flow-logs-required` · `audit-trail-required`

## Quick start

```bash
git clone https://github.com/Shadab7621/Rack-It-Up.git
cd Rack-It-Up
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                   # add GEMINI_API_KEY (optional, enables live AI)
```

**CLI**

```bash
python -m engine.cli tests/fixtures/demos/demo1_attack_path.tf --ai
python -m engine.cli plan.json --json                  # a `terraform show -json` file
```

**API and dashboard**

```bash
uvicorn api.main:app --reload                          # http://localhost:8000
cd web && npm install && npm run dev                   # http://localhost:5173
```

**Tests**

```bash
python -m pytest -q                                    # 136 tests
cd web && npm run build
```

## Benchmark

On the three demo plans Checkov raises 58 failed checks and tfsec 39, while Obex reports 15 findings, each tied to a path, a cost or a verified fix. Costs are within ±20% of Infracost in the same region (INR 4,014, 21,700 and 1,836 a month against 4,091, 18,335 and 1,836). On seven hardened configs Obex raises 0 findings. A deliberately evasive file with `locals`, Aurora, DynamoDB, `aws_vpc_security_group_ingress_rule` and a public IAM trust policy scores 98 and blocks. Details and the commands to reproduce are in [`docs/BENCHMARK.md`](docs/BENCHMARK.md).

The three demos run offline: their Gemini output is cached in `engine/cache/`. Without a `GEMINI_API_KEY`, anything new falls back to deterministic explanations.

## Use it on a repository

Copy [`action/preflight.yml`](action/preflight.yml) to `.github/workflows/` and set two repository variables: `PREFLIGHT_API_URL` and `PREFLIGHT_DASHBOARD_URL`. The workflow plans with dummy credentials, posts or updates one PR comment, and fails the check when the verdict is `block`. Budget and runway settings live in an optional `preflight.yml` in the repo:

```yaml
monthly_budget: 15000      # INR
cash_balance: 1500000
monthly_burn: 120000
block_on: high
```

The same file carries your team's policy. Every key is optional, and nothing is checked unless you set it:

```yaml
allowed_regions: [ap-south-1]        # blocks any other provider region or resource placement
required_tags: [owner, env]          # one finding listing every taggable resource missing a tag
require_encryption: true             # databases and EBS volumes must be encrypted at rest (high)
require_flow_logs: true              # every VPC needs an aws_flow_log
require_audit_trail: true            # the configuration must define an aws_cloudtrail
ignore_rules: [gp2-instead-of-gp3]   # rule ids your team has decided to accept
```

Policy findings go through the same deterministic verdict and the same verifier, so a fix is only accepted if it also satisfies the policy.

**For coding agents:** `python -m engine.mcp_server` exposes `analyze_terraform` and `verify_fix` over MCP, so an agent can check its own Terraform before opening a PR.

## Repository layout

```
engine/       parser, graph, analyzers, scoring, Gemini explain, verifier, report, CLI, MCP
  analyzers/  attack_paths, cost_traps, secrets, hardening, exposure, destructive, spend_guard
api/          FastAPI app and SQLAlchemy storage (Postgres or SQLite)
web/          React, Vite, TypeScript dashboard and landing page
action/       GitHub Action workflow and PR-comment script
docs/         architecture diagram and benchmark
tests/        unit tests and real terraform-plan fixtures
render.yaml   Render Blueprint: API, Postgres and static site
```

## Tech stack

Python 3.12, `networkx` (graph and minimum edge cut), `pydantic` (the JSON contract), `python-hcl2`, FastAPI, SQLAlchemy, Postgres on Render, Google Gemini (`gemini-2.5-flash` via `google-genai`), React 19, Vite, Tailwind v4, React Flow, three.js, GSAP, Lenis and motion.

## Design decisions

- **Rules decide, the model explains.** Reproducible, auditable and safe to put on a merge gate.
- **A fix only counts if it is re-verified.** Patches that delete resources are rejected, so "fixed" cannot mean "removed".
- **Exploitability is part of the score.** A path with a public entry, an admin role and an unencrypted store ranks above the same findings scattered around.
- **Honest cost ranges.** Prices are a snapshot of AWS public pricing, shown with the traffic assumptions behind them and an exchange rate of 1 USD = 85 INR.
- **Validated against real Terraform.** The demo plans were produced by real `terraform plan` runs, and the analysis of the plan JSON matches the analysis of the source.

## Limits

Terraform on AWS only. It covers EC2 and Auto Scaling, ALB, RDS (instances and Aurora clusters), Redshift, ElastiCache, OpenSearch, S3, IAM, EKS, ECS Fargate, DynamoDB, Lambda, SQS, SNS, KMS and the common network and logging resources, and flags a resource type it cannot price as `unpriced-resource`. IAM is modelled with wildcard and service-level matching, not full policy evaluation. Prices are a snapshot, not a live feed. Modules, `count` and `for_each` are read from `terraform plan` JSON, which is what the Action uses; pasting raw `.tf` (Try page, CLI) reads one flat file and does not expand modules.

## Roadmap

More analyzers and resource types, predicted-versus-actual cost tracking, a commit-to-alert timeline, and a larger public benchmark corpus, more clouds beyond AWS, and SARIF output.

## More

[`docs/BENCHMARK.md`](docs/BENCHMARK.md) compares Obex with Checkov, tfsec and Infracost on the three demo plans, and checks it for false positives on seven hardened configs, with scripts to reproduce it. [`progress.md`](progress.md) is the engineering log. [`web/DESIGN.md`](web/DESIGN.md) is the design system. The UI design method follows [unslop](https://github.com/heydamir/unslop) (CC BY 4.0, Damir Sokolovsky).
