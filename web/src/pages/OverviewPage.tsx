import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Code2,
  Link2,
  MoreHorizontal,
  Play,
  RefreshCw,
  Sparkles,
  Zap,
} from "lucide-react";
import { analyzeInfra, fetchDemos, fetchRuns } from "../api";
import { CursorTooltip, type CursorTooltipState } from "../components/CursorTooltip";
import type { DemoScenario, RunSummary } from "../types";

const SAMPLE_CONFIG = `monthly_budget: 15000
cash_balance: 1500000
monthly_burn: 120000
block_on: high`;

export function OverviewPage() {
  const navigate = useNavigate();
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [demos, setDemos] = useState<DemoScenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState(2);
  const [hoveredRiskIdx, setHoveredRiskIdx] = useState<number | null>(null);
  const [tooltip, setTooltip] = useState<CursorTooltipState | null>(null);

  function showTip(e: { clientX: number; clientY: number }, content: ReactNode) {
    setTooltip({ x: e.clientX, y: e.clientY, content });
  }
  function hideTip() {
    setTooltip(null);
  }

  const [showCustom, setShowCustom] = useState(false);
  const [customTf, setCustomTf] = useState("");
  const [customConfig, setCustomConfig] = useState(SAMPLE_CONFIG);
  const [customRepo, setCustomRepo] = useState("org/preflight-demo");
  const [customPrNum, setCustomPrNum] = useState("108");
  const [customWithAi, setCustomWithAi] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [runsList, demosList] = await Promise.all([fetchRuns(), fetchDemos()]);
      setRuns(runsList);
      setDemos(demosList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Preflight dashboard data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const metrics = useMemo(() => {
    const totalRuns = runs.length;
    const blockedRuns = runs.filter((r) => r.verdict.decision === "block");
    const allowedRuns = runs.filter((r) => r.verdict.decision === "allow");
    const totalRisks = runs.reduce((acc, r) => acc + r.findings_count, 0);
    const totalBlast = runs.reduce((acc, r) => acc + r.blast_radius, 0);
    const verifiedPatches = runs.filter((r) => r.has_verified_graph).length;
    const zeroRiskVerified = runs.filter((r) => r.verification?.passed).length;

    const blockedSpend = blockedRuns.reduce((acc, r) => acc + (r.cost.monthly_expected || 0), 0);
    const allowedSpend = allowedRuns.reduce((acc, r) => acc + (r.cost.monthly_expected || 0), 0);
    const totalSpend = blockedSpend + allowedSpend;

    const avgRisk =
      totalRuns > 0
        ? Math.round(runs.reduce((acc, r) => acc + r.verdict.risk_score, 0) / totalRuns)
        : 0;

    const peakRun = runs.reduce<RunSummary | null>(
      (best, cur) => (!best || cur.findings_count > best.findings_count ? cur : best),
      null
    );

    const beforeFindingsSum = runs.reduce(
      (acc, r) => acc + (r.verification?.findings_before ?? r.findings_count),
      0
    );
    const afterFindingsSum = runs.reduce(
      (acc, r) => acc + (r.verification?.findings_after ?? r.findings_count),
      0
    );
    const reductionPct =
      beforeFindingsSum > 0
        ? Math.round(((beforeFindingsSum - afterFindingsSum) / beforeFindingsSum) * 100)
        : 100;

    return {
      totalRuns,
      blockedCount: blockedRuns.length,
      allowedCount: allowedRuns.length,
      totalRisks,
      totalBlast,
      verifiedPatches,
      zeroRiskVerified,
      blockedSpend,
      allowedSpend,
      totalSpend,
      avgRisk,
      peakRun,
      reductionPct,
    };
  }, [runs]);

  const funnelStages = useMemo(() => {
    const base = Math.max(metrics.totalRuns, 1);
    const raw = [
      {
        label: "PRs Scanned",
        value: metrics.totalRuns,
        sub: "No AWS keys",
        ratio: 100,
      },
      {
        label: "Blast Radius",
        value: metrics.totalBlast,
        sub: "Exposed nodes",
        ratio: Math.min(100, Math.round((metrics.totalBlast / Math.max(base * 4, 1)) * 100)),
      },
      {
        label: "Risks Flagged",
        value: metrics.totalRisks,
        sub: "Deterministic",
        ratio: Math.min(100, Math.round((metrics.totalRisks / Math.max(base * 4, 1)) * 100)),
      },
      {
        label: "PRs Blocked",
        value: metrics.blockedCount,
        sub: "Merge gated",
        ratio: Math.round((metrics.blockedCount / base) * 100),
      },
      {
        label: "Verified Patches",
        value: metrics.verifiedPatches,
        sub: `${metrics.zeroRiskVerified} zero-risk`,
        ratio: Math.round((metrics.verifiedPatches / base) * 100),
      },
    ];
    const maxVal = Math.max(...raw.map((s) => s.value), 1);
    return raw.map((s) => ({
      ...s,
      heightPct: s.value === 0 ? 18 : Math.max(24, Math.round((s.value / maxVal) * 100)),
    }));
  }, [metrics]);

  // Step-line sparkline points for Risk Score card
  const riskSparkPoints = useMemo(() => {
    const ordered = [...runs].slice(0, 8).reverse();
    const values = ordered.length > 0 ? ordered.map((r) => r.verdict.risk_score) : [0, 35, 85, 65, 25];
    const width = 260;
    const height = 92;
    const step = width / Math.max(values.length, 1);

    let linePath = "";
    let areaPath = `M 0 ${height}`;
    const points = values.map((v, idx) => {
      const x1 = idx * step;
      const x2 = (idx + 1) * step;
      const y = height - Math.max(8, Math.min(82, (v / 100) * 78));
      linePath += idx === 0 ? `M ${x1} ${y} L ${x2} ${y}` : ` L ${x1} ${y} L ${x2} ${y}`;
      areaPath += ` L ${x1} ${y} L ${x2} ${y}`;
      return {
        idx,
        x1,
        cx: x1 + step / 2,
        y,
        step,
        score: v,
        run: ordered[idx] || null,
      };
    });
    areaPath += ` L ${values.length * step} ${height} Z`;
    const peakIndex = values.indexOf(Math.max(...values));
    const activePoint =
      hoveredRiskIdx !== null && points[hoveredRiskIdx] ? points[hoveredRiskIdx] : points[peakIndex];
    return {
      linePath,
      areaPath,
      points,
      activeX: activePoint.cx,
      activeY: activePoint.y,
      activePoint,
    };
  }, [runs, hoveredRiskIdx]);

  async function handleRunDemo(demo: DemoScenario) {
    setRunningId(demo.id);
    setError(null);
    try {
      const res = await analyzeInfra({
        tf_text: demo.tf_text,
        config_yaml: demo.config_yaml,
        pr: demo.pr,
        with_ai: true,
      });
      await loadData();
      navigate(`/runs/${res.run_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run demo scenario.");
    } finally {
      setRunningId(null);
    }
  }

  async function handleRunAllDemos() {
    if (demos.length === 0) return;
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
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run demo suite.");
    } finally {
      setRunningId(null);
    }
  }

  async function handleRunCustom() {
    if (!customTf.trim()) {
      setError("Paste Terraform HCL (.tf) or terraform show -json output before running.");
      return;
    }
    setRunningId("custom");
    setError(null);
    try {
      const trimmed = customTf.trim();
      const isJson = trimmed.startsWith("{");
      const payload = isJson
        ? {
            plan: JSON.parse(trimmed) as Record<string, unknown>,
            config_yaml: customConfig || undefined,
            pr: {
              repo: customRepo || "org/demo",
              number: Number(customPrNum) || 1,
              sha: "custom",
            },
            with_ai: customWithAi,
          }
        : {
            tf_text: trimmed,
            config_yaml: customConfig || undefined,
            pr: {
              repo: customRepo || "org/demo",
              number: Number(customPrNum) || 1,
              sha: "custom",
            },
            with_ai: customWithAi,
          };

      const res = await analyzeInfra(payload);
      await loadData();
      navigate(`/runs/${res.run_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed. Check HCL or JSON syntax.");
    } finally {
      setRunningId(null);
    }
  }

  const maxSpend = Math.max(metrics.totalSpend, 1);

  return (
    <div className="page-container">
      {error && (
        <div className="error-banner" role="alert">
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
            <AlertTriangle size={16} />
            {error}
          </span>
          <button className="btn btn-sm" onClick={() => void loadData()}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {/* Zentra-style Overview Header */}
      <div className="page-header-row" id="overview" style={{ scrollMarginTop: "88px" }}>
        <div className="page-title-group">
          <h1 className="page-title">Overview</h1>
          <span className="link-chip" title="Deterministic Terraform Gatekeeper">
            <Link2 size={14} />
          </span>
        </div>

        <div className="toolbar-pills">
          <span className="date-chip">
            <Calendar size={14} color="#64748b" />
            Rack It Up 2026
          </span>
          <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>mode</span>
          <span className="date-chip">Zero AWS Creds</span>
          <button
            className="btn btn-primary btn-sm"
            disabled={runningId !== null || demos.length === 0}
            onClick={() => void handleRunAllDemos()}
          >
            <Zap size={13} />
            {runningId === "all" ? "Running 3 Demos..." : "Run All 3 Demos"}
          </button>
        </div>
      </div>

      {/* Top Bento Row: Gatekeeper Funnel + Monthly Exposure */}
      <section className="bento-top" id="simulator">
        <div className="card">
          <div className="card-head">
            <h2 className="card-title">Security Gatekeeper</h2>
            <button
              className="icon-circle"
              title="Toggle custom Terraform analyzer"
              onClick={() => setShowCustom((v) => !v)}
            >
              <MoreHorizontal size={15} />
            </button>
          </div>

          <div className="funnel-stages" onMouseLeave={hideTip}>
            {funnelStages.map((stage, idx) => {
              const isHighlighted = activeStage === idx;
              return (
                <div
                  key={stage.label}
                  className={`funnel-col ${isHighlighted ? "highlighted" : ""}`}
                  onMouseEnter={(e) => {
                    setActiveStage(idx);
                    showTip(
                      e,
                      <>
                        <div style={{ fontWeight: 600 }}>{stage.label}</div>
                        <div>
                          <strong>{stage.value}</strong> · {stage.sub} ({stage.ratio}%)
                        </div>
                      </>
                    );
                  }}
                  onMouseMove={(e) =>
                    showTip(
                      e,
                      <>
                        <div style={{ fontWeight: 600 }}>{stage.label}</div>
                        <div>
                          <strong>{stage.value}</strong> · {stage.sub} ({stage.ratio}%)
                        </div>
                      </>
                    )
                  }
                  onClick={() => setActiveStage(idx)}
                >
                  <div className="funnel-stage-label">{stage.label}</div>
                  <div className="funnel-stage-val">
                    {loading ? "—" : stage.value.toLocaleString("en-IN")}
                  </div>

                  <div className="funnel-bar-track">
                    <div className="funnel-bar-cap" />
                    <div className="funnel-bar" style={{ height: `${stage.heightPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Scenario Prompt Box */}
          <div className="explore-box">
            <div className="explore-header">
              <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                <Sparkles size={13} color="var(--text-secondary)" />
                What would you like to simulate next?
              </span>
              <button className="btn btn-sm" onClick={() => setShowCustom((v) => !v)}>
                <Code2 size={13} /> {showCustom ? "Hide Custom .tf" : "Custom .tf / Plan"}
              </button>
            </div>

            <div className="explore-input-row" onMouseLeave={hideTip}>
              <span>Run pre-merge check on</span>
              {demos.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  className="scenario-chip"
                  disabled={runningId !== null}
                  onMouseMove={(e) =>
                    showTip(
                      e,
                      <>
                        <div style={{ fontWeight: 600, marginBottom: 2 }}>{demo.title}</div>
                        <div style={{ opacity: 0.85 }}>{demo.description}</div>
                      </>
                    )
                  }
                  onMouseLeave={hideTip}
                  onClick={() => {
                    hideTip();
                    void handleRunDemo(demo);
                  }}
                >
                  <Play size={10} />
                  {runningId === demo.id ? "running..." : `/${demo.id}`}
                </button>
              ))}
            </div>
          </div>

          {showCustom && (
            <div className="custom-analyzer">
              <div>
                <label
                  htmlFor="custom-tf"
                  style={{ display: "block", fontSize: "0.76rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}
                >
                  Terraform HCL (`.tf`) or `terraform show -json` Plan JSON
                </label>
                <textarea
                  id="custom-tf"
                  className="textarea-code"
                  placeholder='resource "aws_db_instance" "users" { publicly_accessible = true ... }'
                  value={customTf}
                  onChange={(e) => setCustomTf(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                <div>
                  <label
                    htmlFor="custom-cfg"
                    style={{ display: "block", fontSize: "0.76rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}
                  >
                    `preflight.yml` Policy & Runway Config
                  </label>
                  <textarea
                    id="custom-cfg"
                    className="textarea-code"
                    style={{ minHeight: "100px" }}
                    value={customConfig}
                    onChange={(e) => setCustomConfig(e.target.value)}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "0.45rem" }}>
                  <input
                    aria-label="Repository"
                    value={customRepo}
                    onChange={(e) => setCustomRepo(e.target.value)}
                    placeholder="org/repo"
                    style={{
                      background: "var(--bg-muted)",
                      border: "1px solid var(--border-strong)",
                      color: "var(--text-primary)",
                      borderRadius: "8px",
                      padding: "0.44rem 0.6rem",
                      fontSize: "0.8rem",
                    }}
                  />
                  <input
                    aria-label="PR Number"
                    value={customPrNum}
                    onChange={(e) => setCustomPrNum(e.target.value)}
                    placeholder="PR #"
                    style={{
                      background: "var(--bg-muted)",
                      border: "1px solid var(--border-strong)",
                      color: "var(--text-primary)",
                      borderRadius: "8px",
                      padding: "0.44rem 0.6rem",
                      fontSize: "0.8rem",
                    }}
                  />
                </div>

                <label style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  <input
                    type="checkbox"
                    checked={customWithAi}
                    onChange={(e) => setCustomWithAi(e.target.checked)}
                  />
                  Gemini patch + self-healing verifier
                </label>

                <button
                  className="btn btn-blue"
                  disabled={runningId !== null}
                  onClick={() => void handleRunCustom()}
                >
                  <Play size={13} /> {runningId === "custom" ? "Running..." : "Analyze & Gate PR"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Top Card: Monthly Spend Exposure */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div className="card-head" style={{ marginBottom: "0.4rem" }}>
              <h2 className="card-title">Monthly Exposure</h2>
              <span className="icon-circle">₹</span>
            </div>
            <div className="gross-value">
              {loading ? "—" : `₹${Math.round(metrics.blockedSpend).toLocaleString("en-IN")}`}
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "-0.9rem", marginBottom: "1.2rem" }}>
              Prevented across {metrics.blockedCount} blocked PR{metrics.blockedCount === 1 ? "" : "s"}
            </div>
          </div>

          <div onMouseLeave={hideTip}>
            <div
              className="hatched-metric"
              onMouseMove={(e) =>
                showTip(
                  e,
                  <>
                    <strong>Allowed Infra:</strong> {metrics.allowedCount} PR{metrics.allowedCount === 1 ? "" : "s"} ·{" "}
                    {metrics.totalSpend > 0 ? Math.round((metrics.allowedSpend / metrics.totalSpend) * 100) : 0}% of spend
                  </>
                )
              }
            >
              <div className="hatched-metric-top">
                <span>Allowed Infra</span>
                <span className="mono" style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  ₹{Math.round(metrics.allowedSpend).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="hatched-bar-track">
                <div
                  className="hatched-bar-fill fill-green"
                  style={{ width: `${Math.max(8, Math.round((metrics.allowedSpend / maxSpend) * 100))}%` }}
                />
              </div>
            </div>

            <div
              className="hatched-metric"
              onMouseMove={(e) =>
                showTip(
                  e,
                  <>
                    <strong>Total Evaluated:</strong> {metrics.totalRuns} PRs · avg{" "}
                    <strong>₹{metrics.totalRuns > 0 ? Math.round(metrics.totalSpend / metrics.totalRuns).toLocaleString("en-IN") : 0}</strong>/PR
                  </>
                )
              }
            >
              <div className="hatched-metric-top">
                <span>Total Evaluated</span>
                <span className="mono" style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  ₹{Math.round(metrics.totalSpend).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="hatched-bar-track">
                <div
                  className="hatched-bar-fill fill-blue"
                  style={{ width: `${metrics.totalSpend > 0 ? 100 : 12}%` }}
                />
              </div>
            </div>

            <div
              className="hatched-metric"
              style={{ marginBottom: 0 }}
              onMouseMove={(e) =>
                showTip(
                  e,
                  <>
                    <strong>Blocked Cost Traps:</strong> {metrics.blockedCount} blocked PR{metrics.blockedCount === 1 ? "" : "s"} ·{" "}
                    {metrics.totalSpend > 0 ? Math.round((metrics.blockedSpend / metrics.totalSpend) * 100) : 0}% of total
                  </>
                )
              }
            >
              <div className="hatched-metric-top">
                <span>Blocked Cost Traps</span>
                <span className="mono" style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  ₹{Math.round(metrics.blockedSpend).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="hatched-bar-track">
                <div
                  className="hatched-bar-fill fill-pink"
                  style={{ width: `${Math.max(8, Math.round((metrics.blockedSpend / maxSpend) * 100))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Middle Bento Row: 3 Analytical Cards */}
      <section className="bento-mid">
        {/* Card 1: Risk Score Step Area */}
        <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div className="card-head">
            <h3 className="card-title">Risk Score</h3>
            <span className="badge badge-neutral">Avg {metrics.avgRisk}/100</span>
          </div>

          <div
            style={{ position: "relative", paddingTop: "0.75rem" }}
            onMouseLeave={() => {
              setHoveredRiskIdx(null);
              hideTip();
            }}
          >
            <svg viewBox="0 0 260 96" style={{ width: "100%", height: "115px", overflow: "visible" }}>
              <defs>
                <linearGradient id="pinkArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ec4899" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#ec4899" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path d={riskSparkPoints.areaPath} fill="url(#pinkArea)" />
              <path d={riskSparkPoints.linePath} fill="none" stroke="#ec4899" strokeWidth="2.2" />
              <circle cx={riskSparkPoints.activeX} cy={riskSparkPoints.activeY} r="4.2" fill="#ec4899" stroke="#ffffff" strokeWidth="1.5" />
              {riskSparkPoints.points.map((pt) => (
                <rect
                  key={pt.idx}
                  x={pt.x1}
                  y={0}
                  width={pt.step}
                  height={96}
                  fill="transparent"
                  style={{ cursor: pt.run ? "pointer" : "default" }}
                  onMouseMove={(e) => {
                    setHoveredRiskIdx(pt.idx);
                    showTip(
                      e,
                      pt.run ? (
                        <>
                          PR <strong>#{pt.run.pr.number}</strong> ({pt.run.pr.repo}) ·{" "}
                          <strong>{pt.score}/100</strong> · {pt.run.verdict.decision.toUpperCase()}
                        </>
                      ) : (
                        <>
                          Sample step: <strong>{pt.score}/100</strong>
                        </>
                      )
                    );
                  }}
                  onClick={() => {
                    if (pt.run) {
                      hideTip();
                      navigate(`/runs/${pt.run.run_id}`);
                    }
                  }}
                />
              ))}
            </svg>
          </div>

          <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
            Hover any step to inspect PR risk score (click to open graph)
          </div>
        </div>

        {/* Card 2: Findings Dot Matrix */}
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", position: "relative" }}
        >
          <div className="card-head" style={{ marginBottom: "0.5rem" }}>
            <h3 className="card-title">Findings</h3>
            <span className="badge badge-neutral">
              {metrics.peakRun ? `Peak: PR #${metrics.peakRun.pr.number}` : "Ready"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "1rem", marginTop: "0.4rem", position: "relative" }}>
            <div>
              <div style={{ fontSize: "2.25rem", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1 }}>
                {loading ? "—" : metrics.totalRisks}
              </div>
              <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: "0.35rem" }}>
                across {metrics.totalRuns} PR check{metrics.totalRuns === 1 ? "" : "s"}
              </div>
            </div>

            <div className="dot-matrix" onMouseLeave={hideTip}>
              {Array.from({ length: 10 }).map((_, colIdx) => {
                const run = runs[colIdx];
                const dotsActive = run
                  ? Math.min(6, Math.max(1, run.findings_count))
                  : [1, 2, 1, 4, 6, 3, 2, 1, 2, 1][colIdx];
                const isPeak = run && metrics.peakRun?.run_id === run.run_id;
                return (
                  <div
                    key={colIdx}
                    className="dot-col"
                    onMouseMove={(e) => {
                      if (!run) return;
                      showTip(
                        e,
                        <>
                          PR <strong>#{run.pr.number}</strong> ·{" "}
                          <strong>{run.findings_count}</strong> finding(s) · ₹
                          {Math.round(run.cost.monthly_expected).toLocaleString("en-IN")}/mo
                        </>
                      );
                    }}
                    onClick={() => {
                      if (run) {
                        hideTip();
                        navigate(`/runs/${run.run_id}`);
                      }
                    }}
                  >
                    {Array.from({ length: 6 }).map((__, rowIdx) => {
                      const lit = rowIdx < dotsActive;
                      return (
                        <span
                          key={rowIdx}
                          className={`dot-cell ${lit ? (isPeak ? "peak" : "active") : ""}`}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Card 3: Gradient Insights Card */}
        <div className="insights-card">
          <div className="insights-pill">
            <Sparkles size={13} /> Insights
          </div>

          <div>
            <div className="insights-big">
              {metrics.totalRuns > 0 ? `${metrics.reductionPct}%` : "0 Creds"}
            </div>
            <div style={{ fontSize: "0.86rem", lineHeight: 1.42, color: "rgba(255,255,255,0.92)" }}>
              {metrics.totalRuns > 0
                ? "Verified risk reduction after re-running the deterministic engine on Gemini patches."
                : "Preflight gates Terraform PRs from plan JSON & HCL without any AWS credentials."}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Card: Pull Request History Table */}
      <section className="card" id="history">
        <div className="card-head">
          <div>
            <h2 className="card-title">Pull Request History</h2>
            <p style={{ margin: "0.2rem 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
              Click any run to inspect the interactive React Flow attack-path graph and verified patch
            </p>
          </div>
          <button className="btn btn-sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="empty-state">Loading PR analysis runs...</div>
        ) : runs.length === 0 ? (
          <div className="empty-state">
            <p style={{ marginBottom: "0.65rem" }}>No pull request analyses recorded yet.</p>
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Click <strong>Run All 3 Demos</strong> above or pick a scenario chip in the Security Gatekeeper card.
            </p>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="runs-table">
                <thead>
                  <tr>
                    <th>Pull Request</th>
                    <th>Verdict</th>
                    <th>Risk Score</th>
                    <th>Findings</th>
                    <th>Blast Radius</th>
                    <th>Est. Monthly Cost</th>
                    <th>Runway</th>
                    <th>Verified Fix</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => {
                    const scoreColor =
                      run.verdict.risk_score >= 60
                        ? "#ef4444"
                        : run.verdict.risk_score >= 25
                          ? "#f59e0b"
                          : "#10b981";
                    return (
                      <tr key={run.run_id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {run.pr.repo} <span className="mono">#{run.pr.number}</span>
                          </div>
                          <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                            {run.pr.sha.slice(0, 8)} · {run.run_id.slice(0, 8)}
                          </div>
                        </td>
                        <td>
                          <span className={`badge badge-${run.verdict.decision}`}>
                            {run.verdict.decision === "block" ? "BLOCKED" : "ALLOWED"}
                          </span>
                        </td>
                        <td>
                          <span className="score-bar-track">
                            <span
                              className="score-bar-fill"
                              style={{ width: `${run.verdict.risk_score}%`, background: scoreColor }}
                            />
                          </span>
                          <span className="mono" style={{ fontSize: "0.78rem" }}>
                            {run.verdict.risk_score}
                          </span>
                        </td>
                        <td className="mono">{run.findings_count}</td>
                        <td className="mono">{run.blast_radius} nodes</td>
                        <td className="mono">
                          ₹{Math.round(run.cost.monthly_expected).toLocaleString("en-IN")}/mo
                        </td>
                        <td className="mono" style={{ fontSize: "0.78rem" }}>
                          {run.cost.runway_months_before !== null && run.cost.runway_months_after !== null
                            ? `${run.cost.runway_months_before} → ${run.cost.runway_months_after} mo`
                            : "—"}
                        </td>
                        <td>
                          {run.verification ? (
                            run.verification.passed ? (
                              <span className="badge badge-verified">
                                <CheckCircle2 size={11} /> 0 risks
                              </span>
                            ) : (
                              <span className="badge badge-partial">
                                {run.verification.findings_before} → {run.verification.findings_after}
                              </span>
                            )
                          ) : (
                            <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>—</span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Link className="btn btn-sm" to={`/runs/${run.run_id}`}>
                            Graph <ArrowRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="runs-mobile-list">
              {runs.map((run) => (
                <div key={run.run_id} className="run-mobile-card">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                        {run.pr.repo} <span className="mono">#{run.pr.number}</span>
                      </div>
                      <div className="mono" style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                        {run.pr.sha.slice(0, 8)} · {run.run_id.slice(0, 8)}
                      </div>
                    </div>
                    <span className={`badge badge-${run.verdict.decision}`}>
                      {run.verdict.decision === "block" ? "BLOCKED" : "ALLOWED"}
                    </span>
                  </div>

                  <div className="run-mobile-grid">
                    <div className="run-mobile-kv">
                      <span className="run-mobile-k">Risk Score</span>
                      <span className="mono" style={{ fontWeight: 600 }}>{run.verdict.risk_score}/100</span>
                    </div>
                    <div className="run-mobile-kv">
                      <span className="run-mobile-k">Findings</span>
                      <span className="mono" style={{ fontWeight: 600 }}>{run.findings_count} ({run.blast_radius} nodes)</span>
                    </div>
                    <div className="run-mobile-kv">
                      <span className="run-mobile-k">Est. Cost</span>
                      <span className="mono" style={{ fontWeight: 600 }}>
                        ₹{Math.round(run.cost.monthly_expected).toLocaleString("en-IN")}/mo
                      </span>
                    </div>
                    <div className="run-mobile-kv">
                      <span className="run-mobile-k">Runway / Fix</span>
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {run.cost.runway_months_before !== null && run.cost.runway_months_after !== null
                          ? `${run.cost.runway_months_before}→${run.cost.runway_months_after}m`
                          : "—"}
                        {run.verification
                          ? ` · ${run.verification.findings_before}→${run.verification.findings_after}`
                          : ""}
                      </span>
                    </div>
                  </div>

                  <Link className="btn btn-sm btn-primary" to={`/runs/${run.run_id}`} style={{ width: "100%" }}>
                    Inspect Attack Graph <ArrowRight size={13} />
                  </Link>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <CursorTooltip tooltip={tooltip} />
    </div>
  );
}
