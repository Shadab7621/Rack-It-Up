import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate } from "motion";

/* ---------- shared bits ---------- */
type Tip = { x: number; y: number; body: ReactNode } | null;

function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  const ref = useRef<HTMLDivElement>(null);
  const show = (e: React.MouseEvent, body: ReactNode) => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, body });
  };
  const view = tip && (
    <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-control border border-line bg-surface px-2.5 py-1.5 text-[13px] shadow-[0_6px_20px_rgb(0_0_0/0.10)]" style={{ left: tip.x, top: tip.y - 10 }}>
      {tip.body}
    </div>
  );
  return { ref, show, hide: () => setTip(null), view };
}

export function CountUp({ value, format = (n: number) => Math.round(n).toLocaleString("en-IN") }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    const c = animate(from.current, value, { duration: 0.7, ease: [0.2, 0, 0, 1], onUpdate: (v) => { from.current = v; setShown(v); } });
    return () => c.stop();
  }, [value]);
  return <>{format(shown)}</>;
}

export function Delta({ now, prev, invert = false, unit = "" }: { now: number; prev: number | undefined; invert?: boolean; unit?: string }) {
  if (prev === undefined) return null;
  const d = now - prev;
  if (Math.abs(d) < 0.005) return <span className="tnum rounded-control bg-sunk px-1.5 py-0.5 text-[12.5px] text-t2">no change</span>;
  const good = invert ? d < 0 : d > 0;
  return (
    <span className={`tnum rounded-control px-1.5 py-0.5 text-[12.5px] font-medium ${good ? "bg-good/10 text-good" : "bg-bad/10 text-bad"}`}>
      {d > 0 ? "▲" : "▼"} {Math.abs(Math.round(d * 10) / 10).toLocaleString("en-IN")}{unit}
    </span>
  );
}

/* ---------- Sparkline ---------- */
type Pt = readonly [number, number];

/** Smooth path through the points that never overshoots them (monotone cubic), so a line never leaves the chart. */
function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = Math.hypot(a, b);
    if (h > 3) { t[i] = (3 * a * m[i]) / h; t[i + 1] = (3 * b * m[i]) / h; }
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const k = dx[i] / 3;
    d += ` C${(pts[i][0] + k).toFixed(1)} ${(pts[i][1] + t[i] * k).toFixed(1)} ${(pts[i + 1][0] - k).toFixed(1)} ${(pts[i + 1][1] - t[i + 1] * k).toFixed(1)} ${pts[i + 1][0].toFixed(1)} ${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

export function Sparkline({ data, tone = "ink", height = 48, label }: { data: number[]; tone?: "ink" | "bad" | "good" | "warn"; height?: number; label: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const measure = useRef<SVGPathElement>(null);
  const [w, setW] = useState(200);
  const [cur, setCur] = useState<{ x: number; y: number; i: number } | null>(null);
  // Draw in real pixels (no stretched viewBox) so dots stay round and strokes stay crisp.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(80, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(80, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  if (data.length < 2) return <div style={{ height }} />;
  const padX = 6, padY = 8;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts: Pt[] = data.map((v, i) => [padX + (i / (data.length - 1)) * (w - 2 * padX), padY + (1 - (v - min) / span) * (height - 2 * padY)] as const);
  const line = monotonePath(pts);
  const last = pts[pts.length - 1];
  const gid = `sg-${label.replace(/\W/g, "")}`;
  const color = `var(--${tone === "ink" ? "t2" : tone})`;

  // Follow the cursor along the curve itself: x is the cursor, y is read off the path, the value shown is the nearest point.
  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current?.getBoundingClientRect();
    const el = measure.current;
    if (!r || !el) return;
    const x = Math.min(last[0], Math.max(pts[0][0], e.clientX - r.left));
    let lo = 0, hi = el.getTotalLength();
    for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2; if (el.getPointAtLength(mid).x < x) lo = mid; else hi = mid; }
    const y = el.getPointAtLength(hi).y;
    let i = 0, best = Infinity;
    pts.forEach((p, k) => { const dd = Math.abs(p[0] - x); if (dd < best) { best = dd; i = k; } });
    setCur({ x, y, i });
  };

  return (
    <div ref={wrap} className="relative touch-pan-y" style={{ height }} onPointerMove={onMove} onPointerLeave={() => setCur(null)}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={`${label}: ${data.join(", ")}`} className="block overflow-visible">
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.26" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        <path d={`${line} L${last[0]} ${height} L${pts[0][0]} ${height} Z`} fill={`url(#${gid})`} style={{ animation: "fade-in 700ms var(--ease) 250ms both" }} />
        <path ref={measure} d={line} fill="none" stroke="none" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} style={{ ["--len" as string]: 1, animation: "draw 900ms var(--ease) 150ms both" }} />
        {cur && <line x1={cur.x} x2={cur.x} y1={0} y2={height} stroke={color} strokeWidth="1" strokeDasharray="3 3" opacity="0.5" pointerEvents="none" />}
        <circle cx={last[0]} cy={last[1]} r="3.5" fill={color} stroke="var(--surface)" strokeWidth="2" style={{ opacity: cur ? 0.35 : 1, transition: "opacity 150ms" }} />
        {cur && <circle cx={cur.x} cy={cur.y} r="5" fill={color} stroke="var(--surface)" strokeWidth="2.5" pointerEvents="none" />}
      </svg>
      <div
        className="pointer-events-none absolute left-0 top-0 z-10 whitespace-nowrap rounded-control border border-line bg-surface px-2.5 py-1.5 text-[13px] shadow-[0_6px_20px_rgb(0_0_0/0.10)]"
        style={{ transform: `translate(${cur?.x ?? 0}px, ${(cur?.y ?? 0) - 12}px) translate(${(cur?.x ?? 0) < w * 0.3 ? "-12%" : (cur?.x ?? 0) > w * 0.7 ? "-88%" : "-50%"}, -100%)`, opacity: cur ? 1 : 0, transition: "opacity 120ms var(--ease), transform 90ms var(--ease)" }}
        aria-hidden="true"
      >
        {cur && <span className="tnum">{label}: <b>{data[cur.i].toLocaleString("en-IN")}</b></span>}
      </div>
    </div>
  );
}

/* ---------- Donut (severity mix) ---------- */
export function Donut({ parts, center, sub }: { parts: { label: string; value: number; color: string }[]; center: string; sub: string }) {
  const { ref, show, hide, view } = useTip();
  const [hov, setHov] = useState<string | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 52, C = 2 * Math.PI * R, gap = 3;
  let acc = 0;
  return (
    <div ref={ref} className="relative flex items-center gap-6" onMouseLeave={() => { hide(); setHov(null); }}>
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={`${sub}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--sunk)" strokeWidth="12" />
        {total > 0 && parts.map((p) => {
          const len = (p.value / total) * C;
          const el = (
            <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth={hov === p.label ? 17 : 12} opacity={hov && hov !== p.label ? 0.3 : 1} strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" strokeLinecap="round" className="cursor-pointer" style={{ transition: "stroke-width 200ms, opacity 200ms", animation: "draw 800ms var(--ease) both", ["--len" as string]: C }} onMouseMove={(e) => { setHov(p.label); show(e, <span className="tnum">{p.label}: <b>{p.value}</b> ({Math.round((p.value / total) * 100)}%)</span>); }} />
          );
          acc += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" className="tnum" fontSize="24" fontWeight="600" fill="var(--ink)">{hov ? parts.find((q) => q.label === hov)?.value : center}</text>
        <text x="70" y="86" textAnchor="middle" fontSize="11.5" fill="var(--t3)">{hov ?? sub}</text>
      </svg>
      <ul className="space-y-2 text-[14.5px]">
        {parts.map((p) => (
          <li key={p.label} onMouseEnter={() => setHov(p.label)} onMouseLeave={() => setHov(null)} className={`flex cursor-default items-center gap-2 rounded-control px-2 py-1 transition-all duration-200 ${hov === p.label ? "bg-sunk" : hov ? "opacity-40" : ""}`}><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} /><span className="text-t2">{p.label}</span><span className="tnum ml-auto pl-4 font-medium">{p.value}</span></li>
        ))}
      </ul>
      {view}
    </div>
  );
}

/* ---------- Ranked horizontal bars ---------- */
export function BarList({ rows, unit = "" }: { rows: { label: string; value: number; tone?: "bad" | "warn" | "neutral" }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const [hv, setHv] = useState<string | null>(null);
  return (
    <ul className="space-y-3" onMouseLeave={() => setHv(null)}>
      {rows.map((r) => (
        <li key={r.label} onMouseEnter={() => setHv(r.label)} className={`rounded-control transition-all duration-200 ${hv === r.label ? "-translate-y-0.5" : hv ? "opacity-40" : ""}`}>
          <div className="mb-1.5 flex items-center justify-between text-[14px]"><span className="mono truncate text-t2">{r.label}</span><span className="tnum font-medium">{r.value}{unit}</span></div>
          <div className="h-2.5 rounded-full bg-sunk"><div className={`gx h-full rounded-full transition-[filter,box-shadow] duration-200 ${hv === r.label ? "brightness-110 shadow-[0_0_0_3px_color-mix(in_srgb,currentColor_12%,transparent)]" : ""}`} style={{ ["--i" as string]: rows.indexOf(r), width: `${(r.value / max) * 100}%`, background: r.tone === "warn" ? "var(--warn)" : r.tone === "neutral" ? "var(--t3)" : "var(--bad)" }} /></div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Range bars: low..high with an expected tick, one per run ---------- */
export function RangeBars({ items, fmt }: { items: { label: string; low: number; exp: number; high: number }[]; fmt: (n: number) => string }) {
  const { ref, show, hide, view } = useTip();
  const [hc, setHc] = useState<number | null>(null);
  const W = 560, H = 190, L = 64, B = 24, T = 8;
  const max = Math.max(1, ...items.map((i) => i.high)) * 1.08;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const step = (W - L) / items.length;
  const ticks = [0, 0.5, 1].map((t) => t * max);
  return (
    <div ref={ref} className="relative" onMouseLeave={() => { hide(); setHc(null); }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Monthly cost range per run, low to high, with expected marked">
        {ticks.map((t) => (
          <g key={t}><line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" /><text x={L - 8} y={y(t) + 3} textAnchor="end" fontSize="11.5" fill="var(--t3)" className="tnum">{fmt(t)}</text></g>
        ))}
        {items.map((it, i) => {
          const cx = L + step * i + step / 2, bw = Math.min(18, step * 0.5);
          return (
            <g key={i} style={{ opacity: hc !== null && hc !== i ? 0.35 : 1, transition: "opacity 200ms" }} onMouseMove={(e) => { setHc(i); show(e, <div className="tnum"><div className="font-medium">{it.label}</div><div className="text-t2">low {fmt(it.low)}</div><div>expected <b>{fmt(it.exp)}</b></div><div className="text-t2">high {fmt(it.high)}</div></div>); }}>
              <rect x={cx - step / 2} y={T} width={step} height={H - T - B} rx="8" fill={hc === i ? "var(--sunk)" : "transparent"} style={{ transition: "fill 200ms" }} />
              <rect x={cx - bw / 2} y={y(it.high)} width={bw} height={Math.max(2, y(it.low) - y(it.high))} rx={bw / 2} fill="var(--warn)" opacity="0.3" className="gy" style={{ ["--i" as string]: i }} />
              <rect x={cx - bw / 2 - 3} y={y(it.exp) - 2} width={bw + 6} height="4" rx="2" fill="var(--warn)" />
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11.5" fill="var(--t3)" className="mono">{it.label}</text>
            </g>
          );
        })}
      </svg>
      {view}
    </div>
  );
}

/* ---------- Paired bars: before vs after per run ---------- */
export function PairBars({ items, fmt, beforeLabel, afterLabel }: { items: { label: string; before: number; after: number }[]; fmt: (n: number) => string; beforeLabel: string; afterLabel: string }) {
  const { ref, show, hide, view } = useTip();
  const [hc, setHc] = useState<number | null>(null);
  const W = 560, H = 190, L = 64, B = 24, T = 8;
  const max = Math.max(1, ...items.map((i) => Math.max(i.before, i.after))) * 1.1;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const step = (W - L) / items.length;
  return (
    <div ref={ref} className="relative" onMouseLeave={() => { hide(); setHc(null); }}>
      <div className="mb-2 flex gap-4 text-[13px] text-t2"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-t3" />{beforeLabel}</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-bad" />{afterLabel}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${beforeLabel} versus ${afterLabel} per run`}>
        {[0, 0.5, 1].map((t) => (<g key={t}><line x1={L} x2={W} y1={y(t * max)} y2={y(t * max)} stroke="var(--line)" /><text x={L - 8} y={y(t * max) + 3} textAnchor="end" fontSize="11.5" fill="var(--t3)" className="tnum">{fmt(t * max)}</text></g>))}
        {items.map((it, i) => {
          const cx = L + step * i + step / 2, bw = Math.min(10, step * 0.28);
          return (
            <g key={i} style={{ opacity: hc !== null && hc !== i ? 0.35 : 1, transition: "opacity 200ms" }} onMouseMove={(e) => { setHc(i); show(e, <div className="tnum"><div className="font-medium">{it.label}</div><div className="text-t2">{beforeLabel} {fmt(it.before)}</div><div>{afterLabel} <b>{fmt(it.after)}</b></div></div>); }}>
              <rect x={cx - step / 2} y={T} width={step} height={H - T - B} rx="8" fill={hc === i ? "var(--sunk)" : "transparent"} style={{ transition: "fill 200ms" }} />
              <rect x={cx - bw - 1} y={y(it.before)} width={bw} height={Math.max(2, y(0) - y(it.before))} rx={bw / 2} fill="var(--t3)" opacity="0.5" className="gy" style={{ ["--i" as string]: i }} />
              <rect x={cx + 1} y={y(it.after)} width={bw} height={Math.max(2, y(0) - y(it.after))} rx={bw / 2} fill="var(--bad)" className="gy" style={{ ["--i" as string]: i }} />
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11.5" fill="var(--t3)" className="mono">{it.label}</text>
            </g>
          );
        })}
      </svg>
      {view}
    </div>
  );
}
