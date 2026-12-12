import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowRight, Boxes, Coins, FileSearch, ShieldAlert, ShieldCheck } from "lucide-react";
import { fetchRuns, getApiBase } from "@/api";
import type { RunSummary } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, State } from "@/components/ui/card";
import { BarList, CountUp, Delta, Donut, PairBars, RangeBars, Sparkline } from "@/components/charts";
import { PipelineStrip } from "@/components/Pipeline";
import { ago, inr, months } from "@/lib/format";

type Filter = "all" | "block" | "allow";
const short = (n: number) => (n >= 100000 ? `${(n / 100000).toFixed(1)}L` : n >= 1000 ? `${(n / 1000).toFixed(0)}k` : `${Math.round(n)}`);

function Kpi({ i, label, children, sub, delta, spark, tone }: { i: number; label: string; children: React.ReactNode; sub: string; delta?: React.ReactNode; spark: number[]; tone?: "ink" | "bad" | "good" | "warn" }) {
  return (
    <Card className="rise flex flex-col p-4 transition-colors duration-150 hover:border-ink/25" style={{ ["--i" as string]: i }}>
      <div className="flex items-center justify-between text-[12px] text-t3"><span>{label}</span>{delta}</div>
      <div className="tnum mt-2 whitespace-nowrap text-[28px] font-semibold leading-none tracking-tight">{children}</div>
      <div className="mt-1.5 text-[12px] text-t2">{sub}</div>
      <div className="mt-3"><Sparkline data={spark} tone={tone} label={label} /></div>
    </Card>
  );
}

export function Overview() {
  const nav = useNavigate();
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    fetchRuns().then(setRuns).catch((e: Error) => setError(e.message));
  }, []);

  const d = useMemo(() => {
    // charts and KPIs count each pull request once (its latest run); the table below lists every run
    const latest = new Map<string, RunSummary>();
    for (const r of runs ?? []) {
      const k = `${r.pr.repo}#${r.pr.number}`;
      const cur = latest.get(k);
      if (!cur || (r.created_at ?? "") > (cur.created_at ?? "")) latest.set(k, r);
    }
    const all = [...latest.values()].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    const chrono = [...all].reverse().slice(-12);
    const blocked = all.filter((r) => r.verdict.decision === "block");
    const verified = all.filter((r) => r.verification?.passed);
    const saved = (r: RunSummary) => (r.verification?.passed && (r.verification.cost_delta_monthly ?? 0) < 0 ? -(r.verification.cost_delta_monthly ?? 0) : 0);
    const sev = { high: 0, medium: 0, low: 0 };
    const rules: Record<string, number> = {};
    for (const r of all) {
      sev.high += r.severity_counts?.high ?? 0;
      sev.medium += r.severity_counts?.medium ?? 0;
      sev.low += r.severity_counts?.low ?? 0;
      for (const [k, v] of Object.entries(r.rules ?? {})) rules[k] = (rules[k] ?? 0) + v;
    }
    const last = chrono[chrono.length - 1], prev = chrono[chrono.length - 2];
    return {
      all, chrono, last, prev,
      total: all.length, blocked: blocked.length, verified: verified.length,
      risks: all.reduce((s, r) => s + r.findings_count, 0),
      savedTotal: all.reduce((s, r) => s + saved(r), 0),
      savedSeries: chrono.map(saved),
      sev,
      topRules: Object.entries(rules).sort((a, b) => b[1] - a[1]).slice(0, 6),
    };
  }, [runs]);

  const rows = (runs ?? []).filter((r) => filter === "all" || r.verdict.decision === filter);
  const label = (r: RunSummary) => `#${r.pr.number}`;
  const rw = d.last?.cost.runway_months_after, rb = d.last?.cost.runway_months_before;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-[13px] text-t2">What Obex stopped, what it found, and what it saved.</p>
        </div>
        <Button asChild size="sm"><Link to="/try">Run a demo <ArrowRight size={14} /></Link></Button>
      </div>

      {error ? (
        <Card><State kind="error">Cannot reach the API at <span className="mono">{getApiBase()}</span>. {error}</State></Card>
      ) : runs === null ? (
        <Card><State kind="loading" /></Card>
      ) : runs.length === 0 ? (
        <Card><State kind="empty"><div><p>No runs yet.</p><Button asChild size="sm" variant="secondary" className="mt-3"><Link to="/try">Analyse a demo</Link></Button></div></State></Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi i={0} label="Pull requests blocked" tone="bad" sub={`of ${d.total} analysed`} spark={d.chrono.map((r) => r.verdict.risk_score)}><CountUp value={d.blocked} /></Kpi>
            <Kpi i={1} label="Risks caught" tone="ink" sub="findings across all runs" spark={d.chrono.map((r) => r.findings_count)} delta={<Delta now={d.last?.findings_count ?? 0} prev={d.prev?.findings_count} invert />}><CountUp value={d.risks} /></Kpi>
            <Kpi i={2} label="Saved per month" tone="good" sub="by verified cost fixes" spark={d.savedSeries} delta={<span className="tnum rounded-control bg-sunk px-1.5 py-0.5 text-[11px] text-t2">last PR {inr(d.savedSeries[d.savedSeries.length - 1] ?? 0)}</span>}>INR <CountUp value={d.savedTotal} /></Kpi>
            <Kpi i={3} label="Runway, latest run" tone="warn" sub={rb != null ? `from ${months(rb)} before this change` : "set cash and burn in the config"} spark={d.chrono.map((r) => r.cost.runway_months_after ?? 0)} delta={rw != null && rb != null ? <Delta now={rw} prev={rb} unit=" mo" /> : undefined}>{rw != null ? months(rw) : "n/a"}</Kpi>
          </div>

          <Card>
            <CardHeader title="How the pipeline performed" aside={<span className="text-[12px] text-t3">across {d.total} analysed pull requests</span>} />
            <div className="p-4">
              <PipelineStrip stages={[
                { name: "Plans analysed", value: `${d.total}`, note: "terraform plan JSON in", fill: 1, icon: <FileSearch size={14} /> },
                { name: "Findings raised", value: `${d.risks}`, note: `${d.total ? (d.risks / d.total).toFixed(1) : 0} per pull request`, fill: 1, icon: <Boxes size={14} /> },
                { name: "Blocked", value: `${d.blocked}`, note: `${d.total ? Math.round((d.blocked / d.total) * 100) : 0}% of pull requests`, fill: d.total ? d.blocked / d.total : 0, tone: "bad", icon: <ShieldAlert size={14} /> },
                { name: "Fixes verified", value: `${d.verified}`, note: "re-checked to zero findings", fill: d.total ? d.verified / d.total : 0, tone: "good", icon: <ShieldCheck size={14} /> },
                { name: "Saved per month", value: inr(d.savedTotal), note: "from verified fixes", fill: d.savedTotal > 0 ? 1 : 0, tone: "warn", icon: <Coins size={14} /> },
              ]} />
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader title="Findings by severity" />
              <div className="p-4">
                <Donut center={`${d.sev.high + d.sev.medium + d.sev.low}`} sub="findings" parts={[
                  { label: "High", value: d.sev.high, color: "var(--bad)" },
                  { label: "Medium", value: d.sev.medium, color: "var(--warn)" },
                  { label: "Low", value: d.sev.low, color: "var(--t3)" },
                ]} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Most common findings" />
              <div className="p-4">{d.topRules.length ? <BarList rows={d.topRules.map(([label, value]) => ({ label, value }))} /> : <State kind="empty">No findings yet.</State>}</div>
            </Card>
            <Card>
              <CardHeader title="Recent activity" />
              <ul>
                {d.all.slice(0, 5).map((r) => (
                  <li key={r.run_id} className="border-b border-line last:border-0">
                    <Link to={`/runs/${r.run_id}`} className="block px-4 py-2.5 transition-colors duration-150 hover:bg-sunk">
                      <div className="flex items-center justify-between gap-2 text-[13px]"><span>PR #{r.pr.number} {r.verdict.decision === "block" ? "blocked" : "allowed"}</span><span className="text-[12px] text-t3">{ago(r.created_at)}</span></div>
                      <div className="mt-0.5 text-[12px] text-t2">{r.findings_count} findings{r.verification?.passed ? `, fix verified (${r.verification.findings_before} → ${r.verification.findings_after})` : ""}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Monthly cost exposure" aside={<span className="text-[12px] text-t3">low to high, expected marked</span>} />
              <div className="p-4"><RangeBars fmt={(n) => `INR ${short(n)}`} items={d.chrono.map((r) => ({ label: label(r), low: r.monthly_low ?? r.cost.monthly_expected, exp: r.cost.monthly_expected, high: r.monthly_high ?? r.cost.monthly_expected }))} /></div>
            </Card>
            <Card>
              <CardHeader title="Runway impact" aside={<span className="text-[12px] text-t3">months of cash</span>} />
              <div className="p-4"><PairBars beforeLabel="Before" afterLabel="After this change" fmt={(n) => `${n.toFixed(1)}`} items={d.chrono.filter((r) => r.cost.runway_months_before != null).map((r) => ({ label: label(r), before: r.cost.runway_months_before ?? 0, after: r.cost.runway_months_after ?? 0 }))} /></div>
            </Card>
          </div>

          <Card className="min-w-0">
            <CardHeader
              title="Pull requests"
              aside={
                <Tabs.Root value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                  <Tabs.List className="flex gap-1 text-[12px]" aria-label="Filter runs">
                    {(["all", "block", "allow"] as const).map((f) => (
                      <Tabs.Trigger key={f} value={f} className="cursor-pointer rounded-control px-2.5 py-1 text-t2 transition-colors duration-150 hover:text-ink data-[state=active]:bg-sunk data-[state=active]:text-ink">
                        {f === "all" ? "All" : f === "block" ? "Blocked" : "Allowed"}
                      </Tabs.Trigger>
                    ))}
                  </Tabs.List>
                </Tabs.Root>
              }
            />
            {rows.length === 0 ? (
              <State kind="empty">No runs match this filter.</State>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] whitespace-nowrap text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-[12px] text-t3">
                      {["Pull request", "Verdict", "Score", "Findings", "Cost / mo", "Runway", "Fix", "When"].map((h) => (<th key={h} className="px-4 py-2 font-normal">{h}</th>))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.run_id} tabIndex={0} onClick={() => nav(`/runs/${r.run_id}`)} onKeyDown={(e) => e.key === "Enter" && nav(`/runs/${r.run_id}`)} className="cursor-pointer border-b border-line transition-colors duration-150 last:border-0 hover:bg-sunk">
                        <td className="px-4 py-3"><span className="mono text-[12px]">{r.pr.repo}</span> <span className="text-t3">#{r.pr.number}</span></td>
                        <td className="px-4 py-3">{r.verdict.decision === "block" ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Allowed</Badge>}</td>
                        <td className="tnum px-4 py-3">{r.verdict.risk_score}</td>
                        <td className="tnum px-4 py-3">{r.findings_count}</td>
                        <td className="tnum px-4 py-3">{inr(r.cost.monthly_expected)}</td>
                        <td className="tnum px-4 py-3 text-t2">{r.cost.runway_months_before != null ? `${months(r.cost.runway_months_before)} → ${months(r.cost.runway_months_after)}` : "n/a"}</td>
                        <td className="px-4 py-3">{r.verification ? (r.verification.passed ? <Badge tone="good">Verified</Badge> : <Badge tone="warn">Partial</Badge>) : <span className="text-t3">none</span>}</td>
                        <td className="px-4 py-3 text-t3">{ago(r.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
