import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";

export type Stage = { name: string; value: string; note: string; fill: number; tone?: "bad" | "good" | "warn" | "ink"; icon: ReactNode };

/** Horizontal pipeline: each stage is a card with its real count and a bar scaled to the first stage. */
export function PipelineStrip({ stages }: { stages: Stage[] }) {
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Analysis pipeline">
      {stages.map((s, i) => {
        const c = s.tone === "bad" ? "var(--bad)" : s.tone === "good" ? "var(--good)" : s.tone === "warn" ? "var(--warn)" : "var(--ink)";
        return (
          <li key={s.name} className="rise relative rounded-card border border-line bg-canvas p-3.5" style={{ ["--i" as string]: i }}>
            <div className="flex items-center gap-2 text-[12px] text-t2"><span style={{ color: c }}>{s.icon}</span>{s.name}</div>
            <div className="tnum mt-2 text-[24px] font-semibold leading-none tracking-tight">{s.value}</div>
            <div className="mt-1 text-[11px] text-t3">{s.note}</div>
            <div className="mt-3 h-1 rounded-full bg-sunk"><div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(4, Math.min(100, s.fill * 100))}%`, background: c }} /></div>
            {i < stages.length - 1 && <ArrowRight size={14} className="absolute -right-2.5 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-surface text-t3 lg:block" />}
          </li>
        );
      })}
    </ol>
  );
}
