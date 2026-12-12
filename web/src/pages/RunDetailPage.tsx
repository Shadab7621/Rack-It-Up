import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { fetchRun, fetchRunReport, fetchVerifiedRun } from "../api";
import type { ThemeMode } from "../App";
import { CursorTooltip, type CursorTooltipState } from "../components/CursorTooltip";
import { InfraNode } from "../components/InfraNode";
import type { PreflightResult } from "../types";
import { buildFlowElements } from "../utils/graphLayout";

const nodeTypes: NodeTypes = {
  infraNode: InfraNode,
};

export function RunDetailPage({ theme = "light" }: { theme?: ThemeMode }) {
  const { runId = "" } = useParams();
  const [run, setRun] = useState<PreflightResult | null>(null);
  const [verifiedRun, setVerifiedRun] = useState<PreflightResult | null>(null);
  const [markdownReport, setMarkdownReport] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showVerifiedFix, setShowVerifiedFix] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nodeTooltip, setNodeTooltip] = useState<CursorTooltipState | null>(null);
  const [activeTab, setActiveTab] = useState<"ai" | "report">("ai");
  const [copiedPatch, setCopiedPatch] = useState(false);

  const loadRun = useCallback(async () => {
    if (!runId) return;
    setLoading(true);
    setError(null);
    try {
      const [mainData, verifiedData, reportText] = await Promise.all([
        fetchRun(runId),
        fetchVerifiedRun(runId),
        fetchRunReport(runId).catch(() => ""),
      ]);
      setRun(mainData);
      setVerifiedRun(verifiedData);
      setMarkdownReport(reportText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load run details.");
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    void loadRun();
  }, [loadRun]);

  const activeData = showVerifiedFix && verifiedRun ? verifiedRun : run;

  const { nodes, edges } = useMemo(() => {
    if (!activeData) return { nodes: [], edges: [] };
    return buildFlowElements(activeData.graph, activeData.findings, {
      verifiedMode: showVerifiedFix && Boolean(verifiedRun),
      selectedNodeId,
    });
  }, [activeData, showVerifiedFix, verifiedRun, selectedNodeId]);

  const visibleFindings = useMemo(() => {
    if (!activeData) return [];
    if (!selectedNodeId) return activeData.findings;
    return activeData.findings.filter(
      (f) => f.resources.includes(selectedNodeId) || f.path.includes(selectedNodeId)
    );
  }, [activeData, selectedNodeId]);

  function handleNodeHover(e: React.MouseEvent, nodeId: string) {
    if (!activeData) return;
    const node = activeData.graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const related = activeData.findings.filter(
      (f) => f.resources.includes(nodeId) || f.path.includes(nodeId)
    );
    const outgoing = activeData.graph.edges.filter((edge) => edge.from === nodeId).length;
    const incoming = activeData.graph.edges.filter((edge) => edge.to === nodeId).length;
    setNodeTooltip({
      x: e.clientX,
      y: e.clientY,
      content: (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", marginBottom: 4 }}>
            <strong className="mono" style={{ fontSize: "0.75rem" }}>{node.id}</strong>
            <span style={{ textTransform: "uppercase", fontSize: "0.66rem", fontWeight: 700, opacity: 0.85 }}>
              {showVerifiedFix && activeData.findings.length === 0 ? "safe" : node.risk}
            </span>
          </div>
          <div style={{ opacity: 0.8, marginBottom: 3 }}>
            {node.type} · {incoming} in / {outgoing} out
          </div>
          {related.length > 0 ? (
            <div style={{ fontSize: "0.72rem", color: theme === "dark" ? "#b91c1c" : "#fca5a5" }}>
              <strong>{related.length} finding(s):</strong> {related[0].why}
            </div>
          ) : (
            <div style={{ fontSize: "0.72rem", color: theme === "dark" ? "#047857" : "#6ee7b7" }}>
              No direct findings (click to filter)
            </div>
          )}
        </div>
      ),
    });
  }

  async function handleCopyPatch() {
    if (!run?.ai?.patch_tf) return;
    await navigator.clipboard.writeText(run.ai.patch_tf);
    setCopiedPatch(true);
    setTimeout(() => setCopiedPatch(false), 1800);
  }

  if (loading) {
    return (
      <div className="page-container">
        <div className="card empty-state">Loading attack-path graph and deterministic findings...</div>
      </div>
    );
  }

  if (error || !run || !activeData) {
    return (
      <div className="page-container">
        <div className="error-banner" role="alert">
          <span>{error || "Run not found."}</span>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button className="btn btn-sm" onClick={() => void loadRun()}>
              <RefreshCw size={13} /> Retry
            </button>
            <Link className="btn btn-sm" to="/overview">
              <ArrowLeft size={13} /> Back
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const canToggleVerified = Boolean(verifiedRun);
  const currency = activeData.cost.currency || "INR";

  return (
    <div className="page-container">
      {/* Header */}
      <div className="run-header">
        <div className="run-header-meta">
          <Link className="btn btn-sm" to="/overview">
            <ArrowLeft size={14} /> Overview
          </Link>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "1.3rem", letterSpacing: "-0.02em" }}>
                {run.pr.repo} <span className="mono">#{run.pr.number}</span>
              </h1>
              <span className={`badge badge-${activeData.verdict.decision}`}>
                {activeData.verdict.decision === "block" ? (
                  <>
                    <ShieldAlert size={12} /> BLOCKED
                  </>
                ) : (
                  <>
                    <ShieldCheck size={12} /> ALLOWED
                  </>
                )}
              </span>
              {showVerifiedFix && verifiedRun && (
                <span className="badge badge-verified">
                  <CheckCircle2 size={12} /> Verified Post-Fix State
                </span>
              )}
            </div>
            <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
              Run {run.run_id} · Commit {run.pr.sha}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          <div className="status-pill" title="Weighted deterministic score (High=35, Medium=15, Low=5, capped at 100)">
            Risk Score: <strong className="mono" style={{ color: "var(--text-primary)" }}>{activeData.verdict.risk_score}/100</strong>
          </div>
          <div className="status-pill" title="Number of infrastructure nodes reachable from the internet">
            Blast Radius: <strong className="mono" style={{ color: "var(--text-primary)" }}>{activeData.graph.blast_radius}</strong>
          </div>
          <div className="status-pill" title="Total deterministic findings detected in this state">
            Findings: <strong className="mono" style={{ color: "var(--text-primary)" }}>{activeData.findings.length}</strong>
          </div>
        </div>
      </div>

      {/* Interactive React Flow Graph */}
      <section className="graph-shell">
        <div className="graph-toolbar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <strong style={{ fontSize: "0.95rem" }}>Infrastructure & Attack-Path Graph</strong>
            {activeData.graph.choke_points.length > 0 && (
              <span
                className="badge badge-medium"
                title="Minimum edge cut: severing these connections breaks all internet-to-data attack paths"
              >
                Choke Point: {activeData.graph.choke_points.join(", ")}
              </span>
            )}
            {selectedNodeId && (
              <button className="btn btn-sm" onClick={() => setSelectedNodeId(null)}>
                Clear filter ({selectedNodeId})
              </button>
            )}
          </div>

          <button
            type="button"
            className={`fix-toggle-btn ${showVerifiedFix ? "active" : ""}`}
            disabled={!canToggleVerified}
            title={
              canToggleVerified
                ? "Toggle between pre-fix risky state and deterministic post-fix state"
                : "No Terraform patch was generated for this run"
            }
            onClick={() => setShowVerifiedFix((v) => !v)}
          >
            {showVerifiedFix ? <ToggleRight size={19} /> : <ToggleLeft size={19} />}
            <span>Show Verified Fix</span>
            {run.verification && (
              <span className="mono" style={{ fontSize: "0.75rem", opacity: 0.9 }}>
                ({run.verification.findings_before} → {run.verification.findings_after})
              </span>
            )}
          </button>
        </div>

        <div className="graph-canvas-wrap">
          {nodes.length === 0 ? (
            <div className="empty-state" style={{ paddingTop: "9rem" }}>
              No graph nodes extracted for this configuration.
            </div>
          ) : (
            <>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{ padding: 0.28 }}
                onNodeClick={(_, node) =>
                  setSelectedNodeId((prev) => (prev === node.id ? null : node.id))
                }
                onNodeMouseEnter={(e, node) => handleNodeHover(e, node.id)}
                onNodeMouseMove={(e, node) => handleNodeHover(e, node.id)}
                onNodeMouseLeave={() => setNodeTooltip(null)}
                proOptions={{ hideAttribution: true }}
              >
                <Background color={theme === "dark" ? "#1e293b" : "#cbd5e1"} gap={20} size={1.2} />
                <Controls />
                <MiniMap
                  position="top-right"
                  pannable
                  zoomable
                  maskColor={theme === "dark" ? "rgba(2, 6, 23, 0.55)" : "rgba(15, 23, 42, 0.08)"}
                  nodeStrokeWidth={2}
                  nodeStrokeColor={(n) => {
                    const d = n.data as { verifiedSafe?: boolean; risk?: string };
                    if (d?.verifiedSafe) return "#047857";
                    if (d?.risk === "high") return "#b91c1c";
                    if (d?.risk === "medium") return "#b45309";
                    return "#475569";
                  }}
                  nodeColor={(n) => {
                    const d = n.data as { verifiedSafe?: boolean; risk?: string };
                    if (d?.verifiedSafe) return "#10b981";
                    if (d?.risk === "high") return "#ef4444";
                    if (d?.risk === "medium") return "#f59e0b";
                    return "#64748b";
                  }}
                  style={{
                    width: 148,
                    height: 92,
                    borderRadius: 12,
                    background: theme === "dark" ? "#111827" : "#f8fafc",
                    border: theme === "dark" ? "1px solid rgba(148,163,184,0.22)" : "1px solid rgba(15,23,42,0.14)",
                    boxShadow: "0 6px 18px rgba(15, 23, 42, 0.08)",
                  }}
                />
              </ReactFlow>

              <div className="graph-legend">
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: "#ef4444" }} /> Attack Path
                </span>
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: "#f59e0b" }} /> Choke Point
                </span>
                <span className="legend-item">
                  <span className="legend-swatch" style={{ background: "#10b981" }} /> Verified Safe
                </span>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Lower Details Grid */}
      <div className="detail-grid">
        {/* Left: Deterministic Findings */}
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 className="card-title">Deterministic Findings ({visibleFindings.length})</h2>
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Click any graph node to filter
            </span>
          </div>

          {visibleFindings.length === 0 ? (
            <div
              className="finding-item"
              style={{ borderColor: "var(--green-border)", background: "var(--green-bg)" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--green-text)", fontWeight: 600 }}>
                <CheckCircle2 size={16} />
                {showVerifiedFix
                  ? "Verified Clean: All attack paths and policy violations resolved."
                  : "No security, secret, or cost findings detected."}
              </div>
            </div>
          ) : (
            visibleFindings.map((f) => (
              <div key={f.id} className="finding-item">
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span className="mono" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    {f.id}
                  </span>
                  <span className={`badge badge-${f.severity}`}>{f.severity}</span>
                  <span className="mono" style={{ fontSize: "0.76rem", color: "var(--accent-blue)" }}>
                    {f.rule}
                  </span>
                </div>
                <div style={{ fontSize: "0.86rem", lineHeight: 1.48 }}>{f.why}</div>
                {f.path.length > 0 && (
                  <div className="path-chain">
                    {f.path.map((hop, idx) => (
                      <span
                        key={`${f.id}-${hop}-${idx}`}
                        style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}
                      >
                        {idx > 0 && (
                          <span style={{ color: "var(--text-muted)", fontWeight: 700 }}>→</span>
                        )}
                        <span className="proof-hop danger">{hop}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </section>

        {/* Right: Cost/Runway + AI Explanation & Verified Patch */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
          <section className="card">
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.9rem" }}>
              <IndianRupee size={16} color="#059669" />
              <h2 className="card-title">Cost & Startup Runway</h2>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.65rem", marginBottom: "0.9rem" }}>
              <div style={{ background: "var(--bg-muted)", padding: "0.75rem", borderRadius: "12px", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>LOW ({currency}/mo)</div>
                <div className="mono" style={{ fontSize: "1rem", fontWeight: 700, marginTop: "0.2rem" }}>
                  ₹{Math.round(activeData.cost.monthly_low).toLocaleString("en-IN")}
                </div>
              </div>
              <div style={{ background: "#eff6ff", padding: "0.75rem", borderRadius: "12px", border: "1px solid rgba(37, 99, 235, 0.2)" }}>
                <div style={{ fontSize: "0.68rem", color: "#1d4ed8", fontWeight: 600 }}>EXPECTED</div>
                <div className="mono" style={{ fontSize: "1rem", fontWeight: 700, marginTop: "0.2rem", color: "#1e3a8a" }}>
                  ₹{Math.round(activeData.cost.monthly_expected).toLocaleString("en-IN")}
                </div>
              </div>
              <div style={{ background: "var(--bg-muted)", padding: "0.75rem", borderRadius: "12px", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>HIGH ({currency}/mo)</div>
                <div className="mono" style={{ fontSize: "1rem", fontWeight: 700, marginTop: "0.2rem" }}>
                  ₹{Math.round(activeData.cost.monthly_high).toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            {activeData.cost.runway_months_before !== null && activeData.cost.runway_months_after !== null && (
              <div
                style={{
                  background: "var(--bg-muted)",
                  border: "1px solid var(--border-subtle)",
                  padding: "0.75rem 0.9rem",
                  borderRadius: "12px",
                  marginBottom: "0.75rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>Runway Impact</span>
                <span className="mono" style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                  {activeData.cost.runway_months_before} mo → {activeData.cost.runway_months_after} mo
                </span>
              </div>
            )}

            {activeData.cost.assumptions.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
                {activeData.cost.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="tabs">
              <button
                className={`tab-btn ${activeTab === "ai" ? "active" : ""}`}
                onClick={() => setActiveTab("ai")}
              >
                <Sparkles size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                AI Explanation & Patch
              </button>
              <button
                className={`tab-btn ${activeTab === "report" ? "active" : ""}`}
                onClick={() => setActiveTab("report")}
              >
                <FileText size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                GitHub PR Comment
              </button>
            </div>

            {activeTab === "ai" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                {run.verification && (
                  <div
                    className={`badge ${run.verification.passed ? "badge-verified" : "badge-partial"}`}
                    style={{ alignSelf: "flex-start" }}
                  >
                    {run.verification.passed ? (
                      <CheckCircle2 size={12} />
                    ) : (
                      <AlertTriangle size={12} />
                    )}
                    {run.verification.passed ? "VERIFIED FIX (0 remaining risks)" : "PARTIALLY FIXED"} ·{" "}
                    {run.verification.findings_before} → {run.verification.findings_after} findings ·{" "}
                    {run.verification.cost_delta_monthly >= 0 ? "+" : ""}
                    {Math.round(run.verification.cost_delta_monthly).toLocaleString("en-IN")} {currency}/mo
                  </div>
                )}

                <p style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.55, color: "var(--text-primary)" }}>
                  {run.ai?.explanation || "No AI explanation generated for this run."}
                </p>

                {run.ai?.patch_tf ? (
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: "0.4rem",
                      }}
                    >
                      <span style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>
                        Verified Terraform Patch (`.tf`)
                      </span>
                      <button className="btn btn-sm" onClick={() => void handleCopyPatch()}>
                        {copiedPatch ? <Check size={12} /> : <Copy size={12} />}
                        {copiedPatch ? "Copied" : "Copy .tf"}
                      </button>
                    </div>
                    <pre className="code-block">{run.ai.patch_tf}</pre>
                  </div>
                ) : (
                  <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    No Terraform HCL patch attached (plan-only run without `GEMINI_API_KEY` or already clean).
                  </div>
                )}
              </div>
            ) : (
              <pre className="code-block">{markdownReport || "PR comment preview unavailable."}</pre>
            )}
          </section>
        </div>
      </div>

      <CursorTooltip tooltip={nodeTooltip} />
    </div>
  );
}
