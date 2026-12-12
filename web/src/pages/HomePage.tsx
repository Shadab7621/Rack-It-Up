import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  GitPullRequest,
  IndianRupee,
  Minus,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  XCircle,
} from "lucide-react";
import { analyzeInfra, fetchDemos, fetchRuns } from "../api";
import { CursorTooltip, type CursorTooltipState } from "../components/CursorTooltip";
import { HeroSection } from "../components/HeroSection";
import { handleSpotlightMove, useReveal } from "../hooks/useScrollEffects";
import type { DemoScenario, RunSummary } from "../types";

const SERVICES = [
  {
    step: "ATTACK PATHS",
    title: "Multi-Hop Reachability & Choke Points",
    body: "Maps internet -> load balancer -> EC2 -> IAM role -> RDS/S3 in networkx and computes the exact minimum_edge_cut fix that severs every path.",
    icon: ShieldAlert,
  },
  {
    step: "COST & RUNWAY",
    title: "INR Spend Traps With Uncertainty Ranges",
    body: "Flags NAT gateways, gp2 volumes, oversized instances, and unattached EIPs with low/expected/high INR ranges and startup runway impact.",
    icon: IndianRupee,
  },
  {
    step: "VERIFIED FIX",
    title: "Self-Healing Patch Verification",
    body: "Gemini explains findings in plain language and drafts a .tf patch; Preflight re-runs all deterministic analyzers to prove risks drop.",
    icon: ShieldCheck,
  },
  {
    step: "CI + MCP GATE",
    title: "PR Comment, Blocking Check & Agent MCP",
    body: "GitHub Action posts one Mermaid attack-path comment and blocks unsafe PRs using dummy credentials—plus an MCP server for coding agents.",
    icon: GitPullRequest,
  },
];

const NEIGHBOURS = [
  {
    tag: "Static IaC Linters",
    name: "Checkov / tfsec",
    what: "Scan Terraform files before merge and output flat lists of isolated rule violations.",
    diff: "How Preflight differs: connects resources into a multi-hop attack graph, prioritizes by exploitability, adds INR cost/runway, and verifies fixes.",
  },
  {
    tag: "FinOps Estimators",
    name: "Infracost",
    what: "Estimates unit infrastructure cost lines in pull requests using cloud price lists.",
    diff: "How Preflight differs: pairs low/expected/high cost traps and startup runway impact directly with security attack paths and an auto-verified patch.",
  },
  {
    tag: "Runtime Cloud Security",
    name: "Wiz & AWS Billing / CloudWatch",
    what: "Provide attack-path graphs or cost alerts—but only after infrastructure is already deployed in AWS.",
    diff: "How Preflight differs: Wiz-style attack-path reasoning before merge, with zero AWS credentials required, blocking mistakes while they are still cheap.",
  },
];

const MATRIX_ROWS = [
  {
    capability: "Runs before merge in PRs",
    checkov: "yes",
    infracost: "yes",
    wiz: "no",
    preflight: "yes",
  },
  {
    capability: "Zero real AWS credentials",
    checkov: "yes",
    infracost: "yes",
    wiz: "no",
    preflight: "yes",
  },
  {
    capability: "Multi-hop attack-path graph + choke points",
    checkov: "no",
    infracost: "no",
    wiz: "yes",
    preflight: "yes",
  },
  {
    capability: "Cost traps (ranges) + startup runway impact",
    checkov: "no",
    infracost: "partial",
    wiz: "no",
    preflight: "yes",
  },
  {
    capability: "AI fix proven by deterministic re-check",
    checkov: "no",
    infracost: "no",
    wiz: "no",
    preflight: "yes",
  },
] as const;

const PROOF_PRESETS = [
  {
    id: "pr101",
    tab: "PR #101 · Attack Path",
    repo: "org/preflight-demo #101",
    scoreBefore: 35,
    scoreAfter: 0,
    summaryBefore: "Internet reaches RDS database through public ALB, EC2 instance profile, and wildcard IAM admin policy.",
    summaryAfter: "Least-privilege IAM policy scoped; minimum cut edge severed and re-verified by deterministic analyzers.",
    hops: ["internet", "aws_lb.web", "aws_instance.app", "aws_iam_role.app", "aws_db_instance.users"],
    diffLines: [
      { kind: "ctx", text: 'resource "aws_iam_role_policy" "app" {' },
      { kind: "del", text: '- Action   = "*"' },
      { kind: "del", text: '- Resource = "*"' },
      { kind: "add", text: '+ Action   = ["s3:GetObject"]' },
      { kind: "add", text: '+ Resource = aws_s3_bucket.assets.arn' },
      { kind: "ctx", text: "}" },
    ],
  },
  {
    id: "pr102",
    tab: "PR #102 · Spend Trap",
    repo: "org/preflight-demo #102",
    scoreBefore: 40,
    scoreAfter: 0,
    summaryBefore: "NAT Gateway + m5.xlarge + gp2 + unattached EIP pushes monthly burn past ₹15,000 budget (Runway 12.5 -> 10.6 mo).",
    summaryAfter: "Right-sized to t3.medium + gp3 volume + removed idle EIP; monthly spend stays safely within startup runway.",
    hops: ["aws_nat_gateway.main", "aws_instance.worker", "aws_ebs_volume.data", "aws_eip.unused"],
    diffLines: [
      { kind: "ctx", text: 'resource "aws_instance" "worker" {' },
      { kind: "del", text: '- instance_type = "m5.xlarge"' },
      { kind: "add", text: '+ instance_type = "t3.medium"' },
      { kind: "ctx", text: "}" },
      { kind: "del", text: '- type = "gp2"' },
      { kind: "add", text: '+ type = "gp3"' },
    ],
  },
  {
    id: "pr103",
    tab: "PR #103 · AI Terraform",
    repo: "org/preflight-demo #103",
    scoreBefore: 100,
    scoreAfter: 0,
    summaryBefore: "AI-generated config exposed SSH 0.0.0.0/0:22, public RDS with hardcoded password, and public-read S3 ACL.",
    summaryAfter: "Secrets moved to sensitive variable, SSH closed, RDS private, and S3 ACL locked to private (4 -> 0 risks).",
    hops: ["internet", "aws_security_group.api", "aws_db_instance.app", "aws_s3_bucket.uploads"],
    diffLines: [
      { kind: "del", text: '- password            = "prod-secret-123"' },
      { kind: "del", text: '- publicly_accessible = true' },
      { kind: "add", text: '+ password            = var.db_password' },
      { kind: "add", text: '+ publicly_accessible = false' },
      { kind: "del", text: '- acl                 = "public-read"' },
      { kind: "add", text: '+ acl                 = "private"' },
    ],
  },
];

function MatrixCell({ state }: { state: "yes" | "no" | "partial" }) {
  if (state === "yes") {
    return (
      <span className="matrix-check" style={{ color: "var(--green-text)" }}>
        <CheckCircle2 size={15} /> Yes
      </span>
    );
  }
  if (state === "partial") {
    return (
      <span className="matrix-check" style={{ color: "var(--amber-text)" }}>
        <Minus size={15} /> Cost only
      </span>
    );
  }
  return (
    <span className="matrix-check" style={{ color: "var(--text-muted)" }}>
      <XCircle size={15} /> No
    </span>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [demos, setDemos] = useState<DemoScenario[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<CursorTooltipState | null>(null);

  const [proofIdx, setProofIdx] = useState(0);
  const [proofFixed, setProofFixed] = useState(false);

  const servicesReveal = useReveal<HTMLDivElement>(0.1);
  const proofReveal = useReveal<HTMLElement>(0.1);
  const compareReveal = useReveal<HTMLDivElement>(0.1);
  const demosReveal = useReveal<HTMLDivElement>(0.1);
  const ctaReveal = useReveal<HTMLElement>(0.15);

  const loadSnapshot = useCallback(async () => {
    setError(null);
    try {
      const [runsList, demosList] = await Promise.all([fetchRuns(), fetchDemos()]);
      setRuns(runsList);
      setDemos(demosList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect to Preflight API.");
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  function showTip(e: { clientX: number; clientY: number }, content: ReactNode) {
    setTooltip({ x: e.clientX, y: e.clientY, content });
  }
  function hideTip() {
    setTooltip(null);
  }

  async function handleRunAllDemos() {
    if (demos.length === 0) {
      navigate("/overview");
      return;
    }
    setRunningId("all");
    setError(null);
    try {
      for (const demo of demos) {
        await analyzeInfra({
          tf_text: demo.tf_text,
          config_yaml: demo.config_yaml,
          pr: demo.pr,
          with_ai: true,
        });
      }
      navigate("/overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run demo PRs.");
    } finally {
      setRunningId(null);
    }
  }

  async function handleRunSingleDemo(demo: DemoScenario) {
    setRunningId(demo.id);
    setError(null);
    try {
      const res = await analyzeInfra({
        tf_text: demo.tf_text,
        config_yaml: demo.config_yaml,
        pr: demo.pr,
        with_ai: true,
      });
      navigate(`/runs/${res.run_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run demo scenario.");
    } finally {
      setRunningId(null);
    }
  }

  const activePreset = PROOF_PRESETS[proofIdx];

  return (
    <div className="hero-page-wrap">
      {error && (
        <div className="home-section" style={{ paddingTop: "1rem" }}>
          <div className="error-banner" role="alert">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
              <AlertTriangle size={16} />
              {error}
            </span>
            <button className="btn btn-sm" onClick={() => void loadSnapshot()}>
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        </div>
      )}

      <HeroSection
        runs={runs}
        running={runningId !== null}
        onRunAllDemos={() => void handleRunAllDemos()}
        onExploreOverview={() => navigate("/overview")}
        onHoverTip={showTip}
        onLeaveTip={hideTip}
      />

      {/* Section 2: What Preflight Provides */}
      <section className="home-section" aria-label="What Preflight Provides">
        <div className="home-section-head">
          <div>
            <div className="home-section-kicker">What Our Services Provide</div>
            <h2 className="home-section-title">One Pre-Merge Gate for Security, Cost, and Verified Fixes</h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => navigate("/overview")}>
            Open Full Dashboard <ArrowRight size={13} />
          </button>
        </div>

        <div
          ref={servicesReveal.ref}
          className={`pipeline-grid reveal-stagger ${servicesReveal.visible ? "is-visible" : ""}`}
        >
          {SERVICES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="pipeline-card spotlight-card"
                onMouseMove={handleSpotlightMove}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className="pipeline-step">{item.step}</span>
                  <Icon size={18} color="var(--text-muted)" />
                </div>
                <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 600, letterSpacing: "-0.02em" }}>
                  {item.title}
                </h3>
                <p style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.55, color: "var(--text-secondary)" }}>
                  {item.body}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: Interactive Before / After PR Proof Showcase */}
      <section
        ref={proofReveal.ref}
        className={`home-section reveal ${proofReveal.visible ? "is-visible" : ""}`}
        aria-label="Live PR Proof Preview"
      >
        <div className="home-section-head">
          <div>
            <div className="home-section-kicker">Interactive Proof Loop</div>
            <h2 className="home-section-title">See How Preflight Blocks Risk &amp; Proves the Fix</h2>
          </div>
          <button
            type="button"
            className={`fix-toggle-btn ${proofFixed ? "active" : ""}`}
            onClick={() => setProofFixed((v) => !v)}
          >
            {proofFixed ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
            <span>{proofFixed ? "After Verified Fix (0 risks)" : "Before Merge (Blocked)"}</span>
          </button>
        </div>

        <div className="proof-showcase">
          <div className="proof-topbar">
            <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
              {PROOF_PRESETS.map((preset, idx) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`tab-btn ${proofIdx === idx ? "active" : ""}`}
                  onClick={() => setProofIdx(idx)}
                >
                  {preset.tab}
                </button>
              ))}
            </div>
            <span className={`badge ${proofFixed ? "badge-verified" : "badge-block"}`}>
              {proofFixed ? "ALLOWED · VERIFIED 0 RISKS" : `BLOCKED · SCORE ${activePreset.scoreBefore}/100`}
            </span>
          </div>

          <div key={`${activePreset.id}-${proofFixed}`} className="proof-body proof-body-animate">
            <div className="proof-left">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="mono" style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                  {activePreset.repo}
                </span>
                <span className="mono" style={{ fontSize: "0.78rem", fontWeight: 700 }}>
                  Score: {proofFixed ? activePreset.scoreAfter : activePreset.scoreBefore}/100
                </span>
              </div>

              <p style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.55, color: "var(--text-primary)" }}>
                {proofFixed ? activePreset.summaryAfter : activePreset.summaryBefore}
              </p>

              <div className="proof-chain">
                {activePreset.hops.map((hop, i) => (
                  <span key={hop} style={{ display: "inline-flex", alignItems: "center", gap: "0.6rem" }}>
                    {i > 0 && (
                      <span style={{ color: "var(--text-muted)", padding: "0 0.15rem", fontWeight: 700 }}>
                        {proofFixed ? "✕" : "→"}
                      </span>
                    )}
                    <span className={`proof-hop ${proofFixed ? "safe" : "danger"}`}>{hop}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="proof-right">
              <div style={{ fontSize: "0.7rem", color: "#94a3b8", marginBottom: "0.5rem" }}>
                # Verified Terraform Patch (.tf)
              </div>
              {activePreset.diffLines.map((line, i) => (
                <div
                  key={i}
                  className={`diff-line ${line.kind === "del" ? "del" : line.kind === "add" ? "add" : ""}`}
                >
                  {line.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: How Preflight Compares to Other Tools */}
      <section className="home-section" aria-label="How Preflight Is Different">
        <div className="home-section-head">
          <div>
            <div className="home-section-kicker">Competitive Difference</div>
            <h2 className="home-section-title">What Existing Tools Do vs. Why Preflight Is Different</h2>
          </div>
          <span className="status-pill">Deterministic Decisions · LLM Explains Only</span>
        </div>

        <div
          ref={compareReveal.ref}
          className={`compare-grid reveal-stagger ${compareReveal.visible ? "is-visible" : ""}`}
        >
          {NEIGHBOURS.map((item) => (
            <div
              key={item.name}
              className="compare-card spotlight-card"
              onMouseMove={handleSpotlightMove}
            >
              <span className="compare-card-tag">{item.tag}</span>
              <h3>{item.name}</h3>
              <p className="compare-card-what">
                <strong>What they provide:</strong> {item.what}
              </p>
              <div className="compare-card-gap">{item.diff}</div>
            </div>
          ))}
        </div>

        <div className="matrix-card">
          <table className="matrix-table">
            <thead>
              <tr>
                <th>Capability</th>
                <th>Checkov / tfsec</th>
                <th>Infracost</th>
                <th>Wiz / AWS Tools</th>
                <th className="matrix-col-preflight">Preflight</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX_ROWS.map((row) => (
                <tr key={row.capability}>
                  <td style={{ fontWeight: 500 }}>{row.capability}</td>
                  <td>
                    <MatrixCell state={row.checkov} />
                  </td>
                  <td>
                    <MatrixCell state={row.infracost} />
                  </td>
                  <td>
                    <MatrixCell state={row.wiz} />
                  </td>
                  <td className="matrix-col-preflight">
                    <MatrixCell state={row.preflight} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 5: Interactive Scripted Demo Scenarios */}
      <section className="home-section" aria-label="Scripted Demo PRs">
        <div className="home-section-head">
          <div>
            <div className="home-section-kicker">Try It Live</div>
            <h2 className="home-section-title">Inspect a Real PR Attack Path or Spend Trap</h2>
          </div>
          <span className="status-pill">
            <Cpu size={13} /> {runs.length} run{runs.length === 1 ? "" : "s"} stored
          </span>
        </div>

        <div
          ref={demosReveal.ref}
          className={`home-demos-grid reveal-stagger ${demosReveal.visible ? "is-visible" : ""}`}
        >
          {demos.map((demo) => (
            <div
              key={demo.id}
              className="home-demo-card spotlight-card"
              onMouseMove={handleSpotlightMove}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.55rem" }}>
                  <span className="mono" style={{ fontSize: "0.74rem", color: "var(--accent-blue)", fontWeight: 600 }}>
                    PR #{demo.pr.number} · {demo.pr.repo}
                  </span>
                </div>
                <h3 style={{ margin: "0 0 0.45rem", fontSize: "1.02rem", fontWeight: 600 }}>
                  {demo.title}
                </h3>
                <p style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.55, color: "var(--text-secondary)" }}>
                  {demo.description}
                </p>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                disabled={runningId !== null}
                onClick={() => void handleRunSingleDemo(demo)}
                style={{ alignSelf: "flex-start" }}
              >
                <Play size={13} />
                {runningId === demo.id ? "Analyzing PR..." : "Inspect Attack Graph"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Overview CTA Banner */}
      <section
        ref={ctaReveal.ref}
        className={`home-section reveal ${ctaReveal.visible ? "is-visible" : ""}`}
      >
        <div className="home-cta-banner">
          <div style={{ maxWidth: 640 }}>
            <h2 style={{ margin: "0 0 0.45rem", fontSize: "1.55rem", fontWeight: 700, letterSpacing: "-0.03em" }}>
              Explore Live PR Metrics &amp; Custom Terraform Analysis
            </h2>
            <p style={{ margin: 0, fontSize: "0.92rem", lineHeight: 1.5, opacity: 0.92 }}>
              Jump into the Bento Overview dashboard to compare blocked monthly INR spend, risk
              trends, and paste your own `.tf` or `plan.json` files.
            </p>
          </div>

          <button
            type="button"
            className="btn"
            onClick={() => navigate("/overview")}
            style={{
              background: "#ffffff",
              color: "#0f172a",
              borderColor: "transparent",
              padding: "0.75rem 1.4rem",
              borderRadius: "999px",
              fontWeight: 600,
            }}
          >
            Go to Overview <ArrowRight size={15} />
          </button>
        </div>
      </section>

      <CursorTooltip tooltip={tooltip} />
    </div>
  );
}
