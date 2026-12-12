import { cn } from "@/lib/utils";

/** Card with a faint pointer-following spotlight (the SpotlightCard idea from React Bits, in plain CSS). */
export function Card({ className, children, onMouseMove, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("spot rounded-card border border-line bg-surface", className)}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
        onMouseMove?.(e);
      }}
      {...p}
    >
      {children}
    </div>
  );
}
export function CardHeader({ title, aside }: { title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      {aside}
    </div>
  );
}
export function State({ kind, children }: { kind: "loading" | "empty" | "error"; children?: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-40 items-center justify-center px-6 py-10 text-center text-[14px]", kind === "error" ? "text-bad" : "text-t3")}>
      {kind === "loading" ? <span className="animate-pulse">Loading…</span> : children}
    </div>
  );
}
