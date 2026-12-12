import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowRight } from "lucide-react";
import { fetchRuns, getApiBase } from "@/api";
import type { RunSummary } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, State } from "@/components/ui/card";
import { ago, inr, months } from "@/lib/format";

type Filter = "all" | "block" | "allow";

function Kpi({ label, value, sub, i }: { label: string; value: string; sub: string; i: number }) {
  return (
    <Card className="rise p-4" style={{ ["--i" as string]: i }}>
      <div className="text-[12px] text-t3">{label}</div>
      <div className="tnum mt-2 whitespace-nowrap text-[26px] font-semibold leading-none tracking-tight">{value}</div>
      <div className="mt-2 text-[12px] text-t2">{sub}</div>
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

  const stats = useMemo(() => {
    const r = runs ?? [];
    const blocked = r.filter((x) => x.verdict.decision === "block");
    const saved = r.reduce((s, x) => s + (x.verification?.passed && (x.verification.cost_delta_monthly ?? 0) < 0 ? -(x.verification.cost_delta_monthly ?? 0) : 0), 0);
    const withRunway = r.find((x) => x.cost.runway_months_before != null && x.cost.runway_months_after != null);
    return { total: r.length, blocked: blocked.length, risks: blocked.reduce((s, x) => s + x.findings_count, 0), saved, withRunway };
  }, [runs]);

  const rows = (runs ?? []).filter((r) => filter === "all" || r.verdict.decision === filter);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-[13px] text-t2">What Obex stopped, and what it saved.</p>
        </div>
        <Button asChild size="sm"><Link to="/try">Run a demo <ArrowRight size={14} /></Link></Button>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi i={0} label="Pull requests blocked" value={`${stats.blocked}`} sub={`of ${stats.total} analysed`} />
        <Kpi i={1} label="Risks caught" value={`${stats.risks}`} sub="findings on blocked pull requests" />
        <Kpi i={2} label="Saved per month" value={inr(stats.saved)} sub="by verified cost fixes" />
        <Kpi i={3} label="Runway, latest run" value={stats.withRunway ? `${months(stats.withRunway.cost.runway_months_before)} → ${months(stats.withRunway.cost.runway_months_after)}` : "n/a"} sub="before and after this change" />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[1fr_300px]">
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
          {error ? (
            <State kind="error">Cannot reach the API at <span className="mono">{getApiBase()}</span>. {error}</State>
          ) : runs === null ? (
            <State kind="loading" />
          ) : rows.length === 0 ? (
            <State kind="empty">
              <div>
                <p>No runs here yet.</p>
                <Button asChild size="sm" variant="secondary" className="mt-3"><Link to="/try">Analyse a demo</Link></Button>
              </div>
            </State>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] whitespace-nowrap text-left text-[13px]">
                <thead>
                  <tr className="border-b border-line text-[12px] text-t3">
                    {["Pull request", "Verdict", "Score", "Findings", "Cost / mo", "Runway", "Fix", "When"].map((h) => (
                      <th key={h} className="px-4 py-2 font-normal">{h}</th>
                    ))}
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

        <Card className="h-fit">
          <CardHeader title="Recent activity" />
          {runs === null || error ? (
            <State kind={error ? "error" : "loading"}>{error ? "Unavailable" : null}</State>
          ) : runs.length === 0 ? (
            <State kind="empty">Nothing yet</State>
          ) : (
            <ul>
              {runs.slice(0, 6).map((r) => (
                <li key={r.run_id} className="border-b border-line last:border-0">
                  <Link to={`/runs/${r.run_id}`} className="block px-4 py-3 transition-colors duration-150 hover:bg-sunk">
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span>PR #{r.pr.number} {r.verdict.decision === "block" ? "blocked" : "allowed"}</span>
                      <span className="text-[12px] text-t3">{ago(r.created_at)}</span>
                    </div>
                    <div className="mt-0.5 text-[12px] text-t2">{r.findings_count} findings{r.verification?.passed ? `, fix verified (${r.verification.findings_before} → ${r.verification.findings_after})` : ""}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
