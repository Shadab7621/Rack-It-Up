import { cn } from "@/lib/utils";

const tone = {
  bad: "text-bad bg-bad/10",
  good: "text-good bg-good/10",
  warn: "text-warn bg-warn/10",
  neutral: "text-t2 bg-sunk",
} as const;

export function Badge({ tone: t = "neutral", className, children }: { tone?: keyof typeof tone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-control px-2 py-0.5 text-xs font-medium", tone[t], className)}>{children}</span>;
}
