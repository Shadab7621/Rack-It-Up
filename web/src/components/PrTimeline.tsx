import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import { fetchRuns } from "@/api";
import type { RunSummary } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { ago, inr } from "@/lib/format";

/** Every Obex run for one pull request, oldest first, so a fix commit reads as a story. */
export function PrTimeline({ repo, number, runId }: { repo: string; number: number; runId: string }) {
  const [runs, setRuns] = useState<RunSummary[]>([]);

  useEffect(() => {
    let live = true;
    fetchRuns()
      .then((all) => {
        if (!live) return;
        const sorted = all
          .filter((r) => r.pr.repo === repo && r.pr.number === number)
          .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
        // One entry per commit: re-running the same sha (e.g. on the Try page) keeps only the latest run.
        const bySha = new Map<string, RunSummary>();
        for (const r of sorted) bySha.set(r.pr.sha, r);
        setRuns([...bySha.values()]);
      })
      .catch(() => live && setRuns([]));
    return () => {
      live = false;
    };
  }, [repo, number]);

  if (runs.length < 2) return null;

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}>
    <Card>
      <CardHeader title="Pull request timeline" aside={<span className="tnum text-[13px] text-t3">{runs.length} commits checked</span>} />
      <ol className="flex flex-col gap-3 p-5 md:flex-row md:items-stretch md:gap-2 md:overflow-x-auto">
        {runs.map((r, i) => {
          const blocked = r.verdict.decision === "block";
          const here = r.run_id === runId;
          const prev = i > 0 ? runs[i - 1] : null;
          const dropped = prev ? prev.verdict.risk_score - r.verdict.risk_score : 0;
          return (
            <li key={r.run_id} className="flex min-w-0 flex-1 flex-col gap-3 md:min-w-[200px] md:flex-row md:items-center">
              <Link
                to={`/runs/${r.run_id}`}
                aria-current={here ? "page" : undefined}
                className={`block min-w-0 flex-1 rounded-card border p-4 transition-colors duration-150 hover:bg-sunk/60 ${here ? "border-ink" : "border-line"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="mono text-[13px] text-t2">{r.pr.sha.slice(0, 7)}</span>
                  <Badge tone={blocked ? "bad" : "good"}>{blocked ? "Blocked" : "Allowed"}</Badge>
                </div>
                <div className={`tnum mt-2 text-[26px] font-semibold tracking-tight ${blocked ? "text-bad" : "text-good"}`}>{r.verdict.risk_score}/100</div>
                <div className="tnum mt-1 text-[13.5px] text-t2">
                  {r.findings_count} {r.findings_count === 1 ? "finding" : "findings"} · {inr(r.cost.monthly_expected)}/mo
                </div>
                <div className="mt-1 text-[12.5px] text-t3">
                  {i === 0 ? "first commit" : dropped > 0 ? `risk down ${dropped}` : dropped < 0 ? `risk up ${-dropped}` : "no change"}
                  {r.created_at ? ` · ${ago(r.created_at)}` : ""}
                </div>
              </Link>
              {i < runs.length - 1 && <ArrowRight size={16} className="mx-auto shrink-0 rotate-90 text-t3 md:rotate-0" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </Card>
    </motion.div>
  );
}
