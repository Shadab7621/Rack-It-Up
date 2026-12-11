import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Flame,
  IndianRupee,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { analyzeInfra, fetchDemos, fetchRuns } from "../api";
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

  const stats = useMemo(() => {
    const blocked = runs.filter((r) => r.verdict.decision === "block");
    const totalRisks = runs.reduce((acc, r) => acc + r.findings_count, 0);
    const inrFlagged = blocked.reduce((acc, r) => acc + (r.cost.monthly_expected || 0), 0);
    const verifiedCount = runs.filter((r) => r.verification?.passed).length;
    return {
      totalRuns: runs.length,
      blockedCount: blocked.length,
      totalRisks,
      inrFlagged,
      verifiedCount,
    };
  }, [runs]);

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

      {/* KPI Strip */}
      <section className="kpi-grid" aria-label="Key Metrics">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>PRs Analyzed</span>
            <ShieldCheck size={16} color="#818cf8" />
          </div>
          <div className="kpi-value">{loading ? "—" : stats.totalRuns}</div>
          <div className="kpi-sub">Zero cloud credentials used</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>PRs Blocked</span>
            <ShieldAlert size={16} color="#ef4444" />
          </div>
          <div className="kpi-value" style={{ color: stats.blockedCount > 0 ? "#fca5a5" : undefined }}>
            {loading ? "—" : stats.blockedCount}
          </div>
          <div className="kpi-sub">Deterministic verdict gate</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Risks Caught</span>
            <Flame size={16} color="#f59e0b" />
          </div>
          <div className="kpi-value">{loading ? "—" : stats.totalRisks}</div>
          <div className="kpi-sub">{stats.verifiedCount} verified 0-risk patches</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Blocked Monthly Spend</span>
            <IndianRupee size={16} color="#10b981" />
          </div>
          <div className="kpi-value" style={{ color: "#6ee7b7" }}>
            {loading ? "—" : `₹${Math.round(stats.inrFlagged).toLocaleString("en-IN")}`}
          </div>
          <div className="kpi-sub">Monthly exposure prevented</div>
        </div>
      </section>

      {/* Interactive Demo Launcher */}
      <section className="card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Live PR Simulator</h2>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
              Trigger one of the 3 scripted Terraform PRs or paste your own `.tf` / `plan.json` to inspect the attack-path graph and verified fix.
            </p>
          </div>
          <button className="btn btn-sm" onClick={() => setShowCustom((v) => !v)}>
            <Code2 size={14} /> {showCustom ? "Hide Custom Input" : "Analyze Custom Terraform"}
          </button>
        </div>

        <div className="demo-grid">
          {demos.map((demo) => (
            <div key={demo.id} className="demo-card">
              <div>
                <h4>{demo.title}</h4>
                <p>{demo.description}</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                <span className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                  PR #{demo.pr.number}
                </span>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={runningId !== null}
                  onClick={() => void handleRunDemo(demo)}
                >
                  <Play size={13} />
                  {runningId === demo.id ? "Analyzing..." : "Run Scenario"}
                </button>
              </div>
            </div>
          ))}
        </div>

        {showCustom && (
          <div className="custom-analyzer">
            <div>
              <label
                htmlFor="custom-tf"
                style={{ display: "block", fontSize: "0.78rem", color: "var(--text-secondary)", marginBottom: "0.4rem" }}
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

            <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
              <div>
                <label
                  htmlFor="custom-cfg"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--text-secondary)", marginBottom: "0.4rem" }}
                >
                  `preflight.yml` Policy & Runway Config
                </label>
                <textarea
                  id="custom-cfg"
                  className="textarea-code"
                  style={{ minHeight: "105px" }}
                  value={customConfig}
                  onChange={(e) => setCustomConfig(e.target.value)}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "0.5rem" }}>
                <input
                  aria-label="Repository"
                  value={customRepo}
                  onChange={(e) => setCustomRepo(e.target.value)}
                  placeholder="org/repo"
                  style={{
                    background: "var(--bg-canvas)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-primary)",
                    borderRadius: "7px",
                    padding: "0.45rem 0.6rem",
                    fontSize: "0.8rem",
                  }}
                />
                <input
                  aria-label="PR Number"
                  value={customPrNum}
                  onChange={(e) => setCustomPrNum(e.target.value)}
                  placeholder="PR #"
                  style={{
                    background: "var(--bg-canvas)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-primary)",
                    borderRadius: "7px",
                    padding: "0.45rem 0.6rem",
                    fontSize: "0.8rem",
                  }}
                />
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                <input
                  type="checkbox"
                  checked={customWithAi}
                  onChange={(e) => setCustomWithAi(e.target.checked)}
                />
                Generate Gemini explanation & run self-healing verifier
              </label>

              <button
                className="btn btn-primary"
                disabled={runningId !== null}
                onClick={() => void handleRunCustom()}
              >
                <Play size={14} /> {runningId === "custom" ? "Running Preflight..." : "Run Preflight Gatekeeper"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* PR Run History */}
      <section className="card">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "0.85rem",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Pull Request History</h2>
          <button className="btn btn-sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="empty-state">Loading PR analysis runs...</div>
        ) : runs.length === 0 ? (
          <div className="empty-state">
            <p style={{ marginBottom: "0.75rem" }}>No pull request analyses recorded yet.</p>
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Click any scenario in the <strong>Live PR Simulator</strong> above to see Preflight block an attack path and verify the fix.
            </p>
          </div>
        ) : (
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
        )}
      </section>
    </div>
  );
}
