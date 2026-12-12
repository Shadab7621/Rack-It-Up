import type { ReactNode } from "react";
import { ArrowRight, Play, ShieldCheck } from "lucide-react";
import type { RunSummary } from "../types";

interface HeroSectionProps {
  runs: RunSummary[];
  running: boolean;
  onRunAllDemos: () => void;
  onExploreOverview: () => void;
  onHoverTip: (e: { clientX: number; clientY: number }, content: ReactNode) => void;
  onLeaveTip: () => void;
}

const EQ_HEIGHTS = [
  [8, 13, 6, 17, 11, 20, 14, 9, 15, 7],
  [6, 15, 19, 10, 21, 14, 18, 12, 8, 16],
  [12, 7, 15, 9, 13, 6, 11, 16, 8, 10],
  [9, 14, 11, 18, 13, 21, 16, 19, 12, 15],
];

export function HeroSection({
  runs,
  running,
  onRunAllDemos,
  onExploreOverview,
  onHoverTip,
  onLeaveTip,
}: HeroSectionProps) {
  const totalRuns = runs.length;
  const blockedCount = runs.filter((r) => r.verdict.decision === "block").length;
  const highRiskCount = runs.filter((r) => r.verdict.risk_score >= 60).length;
  const verifiedZeroCount = runs.filter((r) => r.verification?.passed).length;
  const withBlast = runs.filter((r) => r.blast_radius > 0).length;

  const blockPct = totalRuns > 0 ? Math.round((blockedCount / totalRuns) * 100) : 67;
  const attackPct = totalRuns > 0 ? Math.round((withBlast / totalRuns) * 100) : 42;
  const highRiskPct = totalRuns > 0 ? Math.round((highRiskCount / totalRuns) * 100) : 33;
  const verifiedPct = totalRuns > 0 ? Math.round((verifiedZeroCount / totalRuns) * 100) : 100;

  const rows = [
    {
      label: "ATTACK PATHS",
      pct: `${attackPct}%`,
      bars: EQ_HEIGHTS[0],
      litCount: Math.max(2, Math.round((attackPct / 100) * 10)),
      detail:
        totalRuns > 0
          ? `${withBlast} of ${totalRuns} PR(s) exposed internet-to-resource paths`
          : "Detects internet -> LB -> EC2 -> IAM -> RDS/S3 chains pre-merge",
    },
    {
      label: "PRS BLOCKED",
      pct: `${blockPct}%`,
      bars: EQ_HEIGHTS[1],
      litCount: Math.max(2, Math.round((blockPct / 100) * 10)),
      detail:
        totalRuns > 0
          ? `${blockedCount} PR(s) gated by deterministic rules (LLM never decides)`
          : "Deterministic verdict gate blocks unsafe or over-budget PRs",
    },
    {
      label: "HIGH SEVERITY",
      pct: `${highRiskPct}%`,
      bars: EQ_HEIGHTS[2],
      litCount: Math.max(2, Math.round((highRiskPct / 100) * 10)),
      detail:
        totalRuns > 0
          ? `${highRiskCount} PR(s) scored >= 60/100 across security, secrets & spend`
          : "Flags public DBs, open SSH/RDP, hardcoded secrets & NAT spend traps",
    },
    {
      label: "VERIFIED FIXES",
      pct: `${verifiedPct}%`,
      bars: EQ_HEIGHTS[3],
      litCount: Math.max(2, Math.round((verifiedPct / 100) * 10)),
      detail:
        totalRuns > 0
          ? `${verifiedZeroCount} PR(s) proven 0-risk after re-running analyzers on AI patch`
          : "Re-runs deterministic analyzers on Gemini patches to prove risks drop",
    },
  ];

  return (
    <section className="hero-shell" id="home" aria-label="Preflight Hero">
      <div className="hero-dots" aria-hidden="true" />

      <div className="hero-inner">
        <div className="hero-top">
        <div className="hero-left">
          <span className="hero-eyebrow">
            <ShieldCheck size={13} color="#2563eb" />
            Pre-Merge Cloud Gatekeeper · Zero AWS Creds
          </span>

          <h1 className="hero-headline">
            Take Control
            <br />
            of Cloud PRs
          </h1>

          <p className="hero-sub">
            Preflight reads Terraform changes before merge, traces attack paths and INR spend traps,
            and proves the AI fix works—without real cloud credentials.
          </p>

          <div className="hero-actions">
            <button
              type="button"
              className="hero-cta-primary"
              disabled={running}
              onClick={onRunAllDemos}
            >
              <Play size={14} />
              {running ? "Running Demo PRs..." : "Run Live Demo PRs"}
            </button>
            <button
              type="button"
              className="hero-cta-secondary"
              onClick={onExploreOverview}
            >
              Explore Overview
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <div className="hero-right" onMouseLeave={onLeaveTip}>
          <div className="hero-right-kicker">
            {totalRuns > 0 ? "LIVE GATEKEEPER SIGNALS" : "PREFLIGHT COVERAGE SNAPSHOT"}
          </div>

          {rows.map((row) => (
            <div
              key={row.label}
              className="hero-metric-row"
              onMouseMove={(e) =>
                onHoverTip(
                  e,
                  <>
                    <div style={{ fontWeight: 600, marginBottom: 2 }}>
                      {row.label} ({row.pct})
                    </div>
                    <div style={{ opacity: 0.88 }}>{row.detail}</div>
                  </>
                )
              }
            >
              <span className="hero-metric-label">{row.label}</span>

              <div className="hero-eq" aria-hidden="true">
                {row.bars.map((h, i) => (
                  <span
                    key={i}
                    className={`hero-eq-bar ${i < row.litCount ? "lit" : ""}`}
                    style={{ height: `${h}px` }}
                  />
                ))}
              </div>

              <span className="hero-metric-pct">{row.pct}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="hero-bottom">
        <div className="hero-pillar">
          <h3>Attack-Path Graphs Before a Single Deploy</h3>
          <p>
            Trace reachability from internet to load balancer, compute, IAM roles, and RDS or S3—not
            just noisy flat linter warnings.
          </p>
        </div>

        <div className="hero-pillar">
          <h3>Verified Fixes That Prove Themselves</h3>
          <p>
            Gemini drafts a minimal Terraform patch, and Preflight re-runs the deterministic
            analyzers to verify risks drop before merge.
          </p>
        </div>

        <div className="hero-pillar">
          <h3>Hidden Spend Traps &amp; Startup Runway</h3>
          <p>
            Catch NAT gateways, oversized instances, and unattached EIPs in INR ranges—showing exact
            runway impact right inside the PR.
          </p>
        </div>
      </div>
      </div>
    </section>
  );
}
