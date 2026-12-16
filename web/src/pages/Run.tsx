import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, FileCode2, GitBranch, Gavel, ScanSearch, ShieldCheck, Wand2 } from "lucide-react";
import * as Switch from "@radix-ui/react-switch";
import { AnimatePresence, motion } from "motion/react";
import { CountUp } from "@/components/charts";
import { fetchRun, fetchRunReport, fetchVerifiedRun } from "@/api";
import type { Finding, PreflightResult } from "@/types";
import { ObexGraph } from "@/components/graph/ObexGraph";
import { graphHeight, plainHeight, usesGrid } from "@/utils/graphLayout";
import { PrTimeline } from "@/components/PrTimeline";
import { useTheme } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, State } from "@/components/ui/card";
import { inr, months } from "@/lib/format";

const SEV = { high: "bad", medium: "warn", low: "neutral" } as const;

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "bad" | "good" }) {
  return (
    <div>
      <div className="text-[13px] text-t3">{label}</div>
      <div className={`tnum mt-1 text-[26px] font-semibold tracking-tight transition-colors duration-500 ${tone === "bad" ? "text-bad" : tone === "good" ? "text-good" : ""}`}>{value}</div>
    </div>
  );
}

function CostBar({ low, exp, high }: { low: number; exp: number; high: number }) {
  const max = Math.max(high, 1);
  const pct = (n: number) => `${(n / max) * 100}%`;
  return (
    <div>
      <div className="relative h-2 rounded-full bg-sunk" role="img" aria-label={`Monthly cost between ${inr(low)} and ${inr(high)}, expected ${inr(exp)}`}>
        <div className="absolute inset-y-0 rounded-full bg-warn/30" style={{ left: pct(low), width: `${((high - low) / max) * 100}%` }} />
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-warn" style={{ left: pct(exp) }} />
      </div>
      <div className="tnum mt-2 flex justify-between text-[13px] text-t2"><span>low {inr(low)}</span><span className="text-ink">expected {inr(exp)}</span><span>high {inr(high)}</span></div>
    </div>
  );
}

function Trace({ run }: { run: PreflightResult }) {
  const sev = { high: 0, medium: 0, low: 0 };
  run.findings.forEach((f) => { sev[f.severity] += 1; });
  const v = run.verification;
  const patchLines = run.ai?.patch_tf ? run.ai.patch_tf.split("\n").filter((l) => l.trim()).length : 0;
  const steps = [
    { icon: FileCode2, title: "Plan parsed", detail: `${Math.max(0, run.graph.nodes.length - 1)} resources read`, tone: "ink" },
    { icon: GitBranch, title: "Graph built", detail: `${run.graph.edges.length} edges, blast radius ${run.graph.blast_radius}`, tone: "ink" },
    { icon: ScanSearch, title: "Analyzers ran", detail: `${run.findings.length} findings: ${sev.high} high, ${sev.medium} medium, ${sev.low} low`, tone: run.findings.length ? "bad" : "good" },
    { icon: Gavel, title: run.verdict.decision === "block" ? "Verdict: blocked" : "Verdict: allowed", detail: `risk ${run.verdict.risk_score}/100, decided by rules`, tone: run.verdict.decision === "block" ? "bad" : "good" },
    ...(run.ai?.patch_tf?.trim() ? [{ icon: Wand2, title: "Fix drafted", detail: `${patchLines} lines of Terraform from Gemini`, tone: "ink" }] : []),
    ...(v ? [{ icon: ShieldCheck, title: v.passed ? "Fix verified" : "Fix partial", detail: `${v.findings_before} → ${v.findings_after} findings${v.resources_before ? `, ${v.resources_after}/${v.resources_before} resources kept` : ""}`, tone: v.passed ? "good" : "warn" }] : []),
  ];
  const STEP = 0.32;
  return (
    <ol className="relative p-5">
      <span className="absolute left-[33px] top-9 w-px bg-line" style={{ height: `calc(100% - 4.5rem)` }} />
      <motion.span className="absolute left-[33px] top-9 w-px origin-top bg-ink" style={{ height: `calc(100% - 4.5rem)` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: STEP * (steps.length - 1), ease: "linear", delay: 0.15 }} />
      {steps.map((st, i) => {
        const c = st.tone === "bad" ? "var(--bad)" : st.tone === "good" ? "var(--good)" : st.tone === "warn" ? "var(--warn)" : "var(--ink)";
        const last = i === steps.length - 1;
        return (
          <motion.li key={st.title} className="relative flex gap-3.5 pb-5 last:pb-0" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.15 + i * STEP, ease: [0.2, 0, 0, 1] }}>
            <motion.span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-surface" style={{ color: c }} initial={{ borderColor: "var(--line)", scale: 0.7 }} animate={{ borderColor: c, scale: 1 }} transition={{ duration: 0.35, delay: 0.15 + i * STEP }}>
              <st.icon size={15} strokeWidth={1.75} />
              {last && <span className="absolute inset-0 animate-ping rounded-full border opacity-40" style={{ borderColor: c, animationDuration: "2.4s" }} />}
            </motion.span>
            <div className="min-w-0 pt-0.5"><div className="text-[15px] font-semibold">{st.title}</div><div className="text-[13.5px] text-t2">{st.detail}</div></div>
          </motion.li>
        );
      })}
    </ol>
  );
}

// Rules that come from the team policy in preflight.yml, not from the built-in analyzers.
const POLICY_RULES = new Set(["region-not-allowed", "missing-required-tags", "encryption-required"]);

export function RunPage() {
  const { runId = "" } = useParams();
  const [theme] = useTheme();
  const [run, setRun] = useState<PreflightResult | null>(null);
  const [verified, setVerified] = useState<PreflightResult | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFix, setShowFix] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    // `live` drops responses that arrive after the user has already moved to another run.
    let live = true;
    setRun(null); setVerified(null); setReport(null); setError(null); setShowFix(false); setSelected(null);
    fetchRun(runId).then((r) => live && setRun(r)).catch((e: Error) => live && setError(e.message));
    fetchVerifiedRun(runId).then((r) => live && setVerified(r));
    fetchRunReport(runId).then((r) => live && setReport(r)).catch(() => live && setReport(null));
    return () => { live = false; };
  }, [runId]);

  if (error) return <State kind="error">{error}</State>;
  if (!run) return <State kind="loading" />;

  const v = run.verification;
  const active = showFix && verified ? verified : run;
  const findings: Finding[] = active.findings;
  const blocked = run.verdict.decision === "block";
  const noPath = !run.findings.some((f) => f.path.length > 2);
  const selectedFindings = selected ? run.findings.filter((f) => f.resources.includes(selected) || f.path.includes(selected)) : [];

  return (
    <div className="space-y-4">
      <Link to="/overview" className="inline-flex items-center gap-1.5 text-[14.5px] text-t2 hover:text-ink"><ArrowLeft size={14} /> Overview</Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[26px] font-semibold tracking-tight"><span className="mono text-[19px]">{run.pr.repo}</span> <span className="text-t3">#{run.pr.number}</span></h1>
            <AnimatePresence mode="wait" initial={false}><motion.span key={String(!blocked || (showFix && !!verified))} initial={{ opacity: 0, scale: 0.8, y: 4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.2 }}>{showFix && verified ? <Badge tone="good"><Check size={12} /> Verified</Badge> : blocked ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Allowed</Badge>}</motion.span></AnimatePresence>
          </div>
          <p className="mono mt-1 text-[13px] text-t3">{run.pr.sha} · {run.run_id.slice(0, 8)}</p>
        </div>
        <div className="flex gap-8">
          <Stat label="Risk score" value={<><CountUp value={showFix && verified ? verified.verdict.risk_score : run.verdict.risk_score} />/100</>} tone={showFix && verified ? (verified.verdict.decision === "block" ? "bad" : "good") : blocked ? "bad" : "good"} />
          <Stat label="Findings" value={<CountUp value={findings.length} />} tone={showFix && verified && findings.length === 0 ? "good" : undefined} />
          <Stat label="Blast radius" value={`${run.graph.blast_radius}`} />
        </div>
      </div>

      <PrTimeline repo={run.pr.repo} number={run.pr.number} runId={run.run_id} />

      <Card>
        <CardHeader
          title={run.findings.some((f) => f.path.length > 2) ? "Attack path" : "Resource graph"}
          aside={
            <label className="flex items-center gap-2 text-[13px] text-t2">
              <span className={!verified ? "text-t3" : ""}>Show verified fix</span>
              <Switch.Root checked={showFix} onCheckedChange={setShowFix} disabled={!verified} className="relative h-5 w-9 cursor-pointer rounded-full bg-line transition-colors duration-150 data-[state=checked]:bg-good disabled:cursor-not-allowed disabled:opacity-50" aria-label="Show verified fix">
                <Switch.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-surface transition-transform duration-150 data-[state=checked]:translate-x-[18px]" />
              </Switch.Root>
            </label>
          }
        />
        <div className="relative overflow-hidden" style={{ height: usesGrid(run.graph, run.findings) ? plainHeight(run.graph) : graphHeight(run.graph, verified?.graph) }}>
          <AnimatePresence>
            <motion.div key={String(showFix)} className="pointer-events-none absolute inset-y-0 z-10 w-24" style={{ background: `linear-gradient(90deg, transparent, color-mix(in srgb, ${showFix ? "var(--good)" : "var(--bad)"} 22%, transparent), transparent)` }} initial={{ left: "-10%", opacity: 1 }} animate={{ left: "110%", opacity: 0.9 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: [0.4, 0, 0.2, 1] }} />
          </AnimatePresence>
          <ObexGraph graph={active.graph} baseGraph={run.graph} baseFindings={run.findings} findings={findings} verified={showFix && !!verified} selected={selected} onSelect={setSelected} theme={theme} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-[13px] text-t2">
          {noPath ? (
            <span className="text-t3">No attack path in this plan. The tags show the cost and hygiene findings on each resource{showFix && verified ? "; green means the fix cleared it." : "."}</span>
          ) : run.graph.choke_points.length > 0 ? (
            <><span className="text-t3">Cut here:</span>{run.graph.choke_points.slice(0, 3).map((c) => <span key={c} className="mono rounded-control bg-warn/10 px-2 py-0.5 text-warn">{c}</span>)}</>
          ) : <span className="text-t3">No single edge cuts the path.</span>}
          {showFix && verified && !noPath && <span className="ml-auto flex items-center gap-2 text-t3"><i className="inline-block h-0 w-5 border-t border-dashed border-t3" aria-hidden />route removed by the fix</span>}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Card className="flex min-w-0 flex-col lg:h-[430px]">
          <CardHeader title={selected ? `Findings touching ${selected}` : "Findings"} aside={selected ? <button className="cursor-pointer text-[13px] text-t2 hover:text-ink" onClick={() => setSelected(null)}>Clear</button> : <span className="tnum text-[13px] text-t3">{run.findings.length}</span>} />
          {(selected ? selectedFindings : run.findings).length === 0 ? (
            <State kind="empty">No findings.</State>
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {(selected ? selectedFindings : run.findings).map((f, i) => (
                <li key={f.id} className="rise border-b border-line px-5 py-3.5 transition-colors duration-150 last:border-0 hover:bg-sunk/60" style={{ ["--i" as string]: i }}>
                  <div className="flex items-center gap-2">
                    <Badge tone={SEV[f.severity]}>{f.severity}</Badge>
                    <span className="mono text-[13px] text-t2">{f.rule}</span>
                    {POLICY_RULES.has(f.rule) && <span className="rounded-control border border-line px-1.5 py-px text-[12px] text-t3" title="Set by the team policy in preflight.yml">team policy</span>}
                    <span className="mono ml-auto text-[12px] text-t3">{f.id}</span>
                  </div>
                  <p className="mt-2 text-[15px] leading-relaxed">{f.why}</p>
                  {f.path.length > 1 && <p className="mono mt-1.5 break-words text-[12px] text-t3">{f.path.join(" → ")}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex min-w-0 flex-col lg:h-[430px]">
          <CardHeader title="Pipeline trace" aside={<span className="text-[13px] text-t3">what ran, in order</span>} />
          <div className="min-h-0 flex-1 overflow-y-auto"><Trace run={run} /></div>
        </Card>

        {v && (
          <Card>
            <CardHeader title="Verified fix" aside={v.passed ? <Badge tone="good"><Check size={12} /> Verified</Badge> : <Badge tone="warn">Partial</Badge>} />
            <div className="space-y-4 p-5">
              <div className="flex gap-10">
                <Stat label="Findings" value={`${v.findings_before} → ${v.findings_after}`} tone={v.passed ? "good" : undefined} />
                <Stat label="Cost change / mo" value={`${v.cost_delta_monthly > 0 ? "+" : ""}${inr(v.cost_delta_monthly)}`} />
              </div>
              {v.resources_before ? (
                v.resources_removed?.length ? (
                  <p className="text-[14.5px] text-bad">Rejected: the patch deleted <span className="mono">{v.resources_removed.join(", ")}</span>.</p>
                ) : (
                  <p className="text-[14.5px] text-t2">Resources preserved: <span className="tnum text-ink">{v.resources_before}/{v.resources_before}</span>{(v.resources_after ?? 0) > v.resources_before ? <span className="text-t3"> (+{(v.resources_after ?? 0) - v.resources_before} added by the fix)</span> : null}</p>
                )
              ) : null}
            </div>
          </Card>
        )}

        <Card className={v ? "" : "lg:col-span-2"}>
          <CardHeader title="Cost and runway" />
          <div className="space-y-5 p-5">
            <CostBar low={run.cost.monthly_low} exp={run.cost.monthly_expected} high={run.cost.monthly_high} />
            <div className="flex gap-10">
              <Stat label="Runway before" value={months(run.cost.runway_months_before)} />
              <Stat label="Runway after" value={months(run.cost.runway_months_after)} tone={run.cost.runway_months_after != null && run.cost.runway_months_before != null && run.cost.runway_months_after < run.cost.runway_months_before ? "bad" : undefined} />
            </div>
            <p className="text-[13px] text-t3">{run.cost.assumptions[0]}</p>
          </div>
        </Card>
      </div>

      {run.ai?.explanation && (
        <Card>
          <CardHeader title="Explanation" aside={<span className="text-[13px] text-t3">written by Gemini, decided by rules</span>} />
          <p className="max-w-3xl p-4 text-[15px] leading-relaxed">{run.ai.explanation}</p>
        </Card>
      )}

      {run.ai?.patch_tf?.trim() && (
        <Card>
          <CardHeader title="Proposed patch (.tf)" />
          <pre className="mono max-h-[420px] overflow-auto p-4 text-[13px] leading-relaxed">{run.ai.patch_tf}</pre>
        </Card>
      )}

      {report && (
        <Card>
          <CardHeader title="Pull request comment" aside={<span className="text-[13px] text-t3">markdown, as posted by the Action</span>} />
          <pre className="mono max-h-[360px] overflow-auto whitespace-pre-wrap p-4 text-[13px] leading-relaxed text-t2">{report}</pre>
        </Card>
      )}
    </div>
  );
}
