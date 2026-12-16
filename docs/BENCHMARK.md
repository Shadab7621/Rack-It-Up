# Obex vs Checkov on the three demo plans

Same inputs for both tools: the real `terraform plan` JSON files in `tests/fixtures/real_plans/`.
Checkov 3.x, `terraform_plan` framework, default checks. Reproduce with `python scripts/benchmark_checkov.py`
in a separate virtualenv with `pip install checkov` (Checkov ships its own HCL parser fork that conflicts with Obex's).

| Demo | Checkov failed checks | Obex findings | Obex verdict | Risk | Cost impact |
|---|---:|---:|---|---:|---|
| 1. Attack path | 29 | 4 | Block | 90/100 | INR 3,096 / month |
| 2. Cost trap | 9 | 6 | Allow, flagged | 47/100 | INR 19,691 / month |
| 3. AI-generated | 20 | 5 | Block | 93/100 | INR 1,055 / month |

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

## Not benchmarked

Infracost needs an API key and was not run. It prices a change but does not model attack paths or verify
fixes. tfsec was not run.
