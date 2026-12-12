import { cn } from "@/lib/utils";

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-card border border-line bg-surface", className)} {...p}>{children}</div>;
}
export function CardHeader({ title, aside }: { title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-line px-4 py-3">
      <h2 className="text-[13px] font-medium text-ink">{title}</h2>
      {aside}
    </div>
  );
}
export function State({ kind, children }: { kind: "loading" | "empty" | "error"; children?: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-40 items-center justify-center px-6 py-10 text-center text-[13px]", kind === "error" ? "text-bad" : "text-t3")}>
      {kind === "loading" ? <span className="animate-pulse">Loading…</span> : children}
    </div>
  );
}
