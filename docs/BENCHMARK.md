# Obex vs Checkov on the three demo plans

Same inputs for both tools: the real `terraform plan` JSON files in `tests/fixtures/real_plans/`.
Checkov 3.x, `terraform_plan` framework, default checks. Reproduce with `python scripts/benchmark_checkov.py`
in a separate virtualenv with `pip install checkov` (Checkov ships its own HCL parser fork that conflicts with Obex's).

| Demo | Checkov failed checks | Obex findings | Obex verdict | Risk | Cost impact |
|---|---:|---:|---|---:|---|
| 1. Attack path | 29 | 4 | Block | 90/100 | INR 4,014 / month |
| 2. Cost trap | 9 | 6 | Allow, flagged | 47/100 | INR 21,700 / month |
| 3. AI-generated | 20 | 5 | Block | 93/100 | INR 1,836 / month |

## What the numbers mean

**Detection of the underlying misconfigurations is mostly on par.** On demo 3, Checkov also catches the
public RDS instance (`CKV_AWS_17`), SSH open to the world (`CKV_AWS_24`), the public S3 ACL (`CKV_AWS_20`)
and the missing public access block (`CKV2_AWS_6`). On demo 1 it catches the admin IAM policy
(`CKV_AWS_62`), unencrypted RDS (`CKV_AWS_16`) and IMDSv1 (`CKV_AWS_79`). Obex does not claim to find
security issues Checkov misses here.

**What differs is what you get back.**

- **A chain, not a list.** In demo 1 Checkov reports 29 separate failures, 9 of which are different checks on
  the same IAM policy, plus logging, Multi-AZ and deletion-protection hygiene items. None of its checks says
  that the internet can reach the database through the load balancer, the instance and the admin role.
  Obex reports 4 findings, ranks the path and names the single edge that cuts it.
- **Cost traps.** In demo 2 Checkov's only cost-relevant failure is the unattached Elastic IP
  (`CKV2_AWS_19`). It does not flag the NAT Gateway, the oversized instance, the gp2 volume or the unbounded
  log retention, and it has no notion of INR or runway. Obex reports all six with a price range.
- **A verdict.** Checkov returns pass/fail per check and leaves the merge decision to you. Obex applies one
  deterministic rule (block above a severity or budget threshold) and returns block or allow.
- **A fix that is re-checked.** Obex drafts a patch and re-runs its analyzers on it, accepting it only at
  zero findings with no resource deleted. Checkov does not verify a patch.

## Where Checkov is ahead

Checkov has hundreds of checks across many resource types and frameworks; Obex covers about fifteen AWS
resource types. Checkov's hygiene checks (logging, Multi-AZ, KMS, deletion protection) are checks Obex does
not run. Use both: Checkov for breadth, Obex as the merge gate that explains the one chain that matters and
proves the fix.

## Obex vs tfsec

tfsec v1.28.14 reads Terraform source, so it scanned `tests/fixtures/demos/*.tf` (default checks, soft-fail).
Obex ran on the matching real plans. Reproduce with `python scripts/benchmark_tfsec.py path/to/tfsec`.

| Demo | tfsec findings | tfsec severities | Obex findings | Obex verdict |
|---|---:|---|---:|---|
| 1. Attack path | 14 | 1 critical, 7 high, 3 medium, 3 low | 4 | Block 90/100 |
| 2. Cost trap | 5 | 3 high, 2 low | 6 | Allow, flagged 47/100 |
| 3. AI-generated | 20 | 2 critical, 9 high, 5 medium, 4 low | 5 | Block 93/100 |

- **Same pattern as Checkov.** On demo 1 tfsec finds the open security group, the public load balancer, the
  wildcard IAM policy, IMDSv1 and the unencrypted database, as separate findings. It does not connect them into
  the path from the internet to the database or say which single edge to cut.
- **No cost view.** On demo 2 all five tfsec findings are encryption and IMDS items. It reports nothing about the
  NAT Gateway, the oversized instance, the gp2 volume, the unattached Elastic IP or log retention.
- **No verdict or verified fix.** tfsec lists findings; it does not decide block or allow, and it does not
  propose or re-check a patch.
- **tfsec is broader on hygiene.** It flags missing Multi-AZ-style and logging items (deletion protection, IAM
  authentication, performance insights, invalid-header dropping) that Obex does not run.
- tfsec is in maintenance mode and its team is moving to Trivy.

## Obex vs Infracost

Infracost v0.10.54 (free API key) priced the demo `.tf` files; Obex priced the matching real plans. Both are priced in
`ap-south-1` (the region the Action plans in; the demos name none, so the script gives Infracost that region) and shown
in INR per month at Obex's rate of 85 INR per USD. Obex's price table is read from Infracost's ap-south-1 price list.
Reproduce with `python scripts/benchmark_infracost.py path/to/infracost`.

| Demo | Infracost | Obex low | Obex expected | Obex high |
|---|---:|---:|---:|---:|
| 1. Attack path | 4,091 | 4,014 | 4,014 | 4,755 |
| 2. Cost trap | 18,335 | 18,708 | 21,700 | 32,027 |
| 3. AI-generated | 1,836 | 1,836 | 1,836 | 1,836 |

- **Within 20% on all three, Infracost is the price authority.** Obex's expected figure is 2% below Infracost on
  demo 1, 18% above on demo 2 (its low case is 2% above) and equal on demo 3. Prices in Obex are a snapshot of
  Infracost's ap-south-1 list, not a live feed. An earlier version of this table compared Obex's ap-south-1 plans with
  Infracost's us-east-1 default, which made the gap look different; both sides now use the same region.
- **Demo 2 differs by design.** Infracost prices the NAT Gateway hours but leaves data processing at zero without a
  usage file, and shows the log group as unpriced. Obex adds a usage-based range for NAT traffic and log ingestion,
  which is why its expected figure is higher and its high case reaches 32,027.
- **Different jobs.** Infracost prices a change precisely. Obex uses cost as one input to the merge decision
  (budget, runway) and names the specific traps (NAT, oversized instance, gp2, idle Elastic IP, unbounded logs).
  Infracost reports no security findings and no verdict.

## False positives on hardened configs

Seven small Terraform files that are configured correctly (private encrypted RDS with backups, private S3 with a
public access block, least-privilege IAM, IMDSv2 EC2 with gp3 encrypted volumes, a Lambda URL with `AWS_IAM`,
a rotated KMS key, a private EKS endpoint) live in `tests/fixtures/hardened/`. A test fails if Obex reports anything on them.

| Tool | Findings on the hardened set |
|---|---|
| Obex | 0 (allow, risk 0) |
| tfsec 1.28.14 | 20 |

All 20 tfsec results are best-practice hygiene checks, not exposures: customer-managed keys instead of AWS-managed keys,
bucket logging and versioning, VPC flow logs, security-group descriptions, Lambda tracing, EKS control-plane logging,
RDS performance insights. Obex does not report these on purpose, since it only blocks what is reachable, exposed or
costs money. The cost of that choice is that Obex will not tell you to turn those features on.
Checkov was not run on this set. The set is small (7 files), so read it as a regression guard, not a precision figure.

## Not benchmarked

Trivy was not run.
