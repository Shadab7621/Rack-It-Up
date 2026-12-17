import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Background, Controls, EdgeLabelRenderer, getBezierPath, Handle, Position, ReactFlow, useNodes, type EdgeProps, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Database, Globe, HardDrive, KeyRound, Network, Server, ShieldCheck, Waypoints } from "lucide-react";
import type { Finding, GraphData } from "@/types";
import { buildFlowElements, COL_SPACING, isNarrow, MOBILE_ZOOM, type InfraEdgeData, type InfraNodeData, type Palette } from "@/utils/graphLayout";

function Icon({ type, safe }: { type: string; safe: boolean }) {
  const p = { size: 14, strokeWidth: 1.5 };
  if (safe) return <ShieldCheck {...p} />;
  if (type === "internet") return <Globe {...p} />;
  if (type === "aws_db_instance" || type === "aws_s3_bucket") return <Database {...p} />;
  if (type === "aws_lb" || type === "aws_security_group") return <Waypoints {...p} />;
  if (type.startsWith("aws_iam_")) return <KeyRound {...p} />;
  if (type === "aws_nat_gateway" || type === "aws_eip") return <Network {...p} />;
  if (type === "aws_ebs_volume") return <HardDrive {...p} />;
  return <Server {...p} />;
}

function ObexNode({ data }: NodeProps) {
  const d = data as InfraNodeData;
  const tone = d.removed
    ? "border-dashed border-t3 opacity-70"
    : d.verifiedSafe
    ? "border-good"
    : d.risk === "high"
      ? "border-bad"
      : d.risk === "medium"
        ? "border-warn"
        : "border-[var(--node)]";
  const iconTone = d.verifiedSafe ? "text-good" : d.risk === "high" ? "text-bad" : d.risk === "medium" ? "text-warn" : "text-t3";
  return (
    <div style={{ transitionDelay: `${d.col * 110}ms`, ["--i" as string]: d.col }} className={`rise w-[200px] rounded-[12px] border-[1.5px] bg-surface px-3.5 py-2.5 shadow-[0_2px_8px_rgb(0_0_0/0.07)] transition-[border-color,box-shadow,transform] duration-500 ${tone} ${d.selected ? "ring-2 ring-[var(--focus)]" : ""}`}>
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !border-0 !bg-t3" />
      <div className={`flex items-center gap-1.5 ${iconTone}`}>
        <Icon type={d.resourceType} safe={d.verifiedSafe} />
        <span className="mono truncate text-[12px] text-t2">{d.resourceType.replace("aws_", "")}</span>
      </div>
      <div className={`mono mt-1 truncate text-[14px] font-semibold ${d.removed ? "text-t3 line-through" : "text-ink"}`} title={d.address}>{d.label}</div>
      {d.chips.length > 0 && (
        <div className="mt-1.5 flex items-center gap-1.5 overflow-hidden">
          {d.chips.map((c) => (
            <span key={c.text} className={`mono truncate rounded-[4px] px-1.5 py-px text-[11px] font-medium ${c.tone === "warn" ? "bg-warn/10 text-warn" : c.tone === "good" ? "bg-good/10 text-good" : "text-t3"}`}>
              {c.text}
            </span>
          ))}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-1.5 !w-1.5 !border-0 !bg-t3" />
    </div>
  );
}

/** An edge that skips a column would run behind the boxes in between, so it arcs over them instead. */
const SKIP = COL_SPACING * 0.9; // gap between handles: one column apart is ~120, skipping one is ~440
const NODE_W = 200;

/** Bezier edge. Short edges label near the source; long edges arc over the boxes and label the top of the arc. */
function ObexEdge({ source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, style, data }: EdgeProps) {
  const d = data as InfraEdgeData;
  const nodes = useNodes();
  const long = targetX - sourceX >= SKIP;
  let path: string, midX: number, midY: number;
  if (long) {
    // Top of the arc: above every box the edge passes over, plus a gap.
    const between = nodes.filter((n) => n.id !== source && n.id !== target && n.position.x + NODE_W > sourceX && n.position.x < targetX);
    const top = Math.min(sourceY - 48, targetY - 48, ...between.map((n) => n.position.y));
    const peak = top - 34;
    const c = (sourceY + targetY) / 2 + (peak - (sourceY + targetY) / 2) / 0.75; // control height that puts the curve's top at `peak`
    const bend = Math.min(150, (targetX - sourceX) * 0.28);
    path = `M ${sourceX},${sourceY} C ${sourceX + bend},${c} ${targetX - bend},${c} ${targetX},${targetY}`;
    midX = (sourceX + targetX) / 2;
    midY = peak;
  } else {
    [path, midX, midY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  }
  const ref = useRef<SVGPathElement>(null);
  const [pos, setPos] = useState({ x: midX, y: midY });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (long) { setPos({ x: midX, y: midY }); return; }
    // Short edge: a little nearer the source than the middle, so the label clears the arrowhead.
    const p = el.getPointAtLength(el.getTotalLength() * 0.44);
    setPos({ x: p.x, y: p.y });
  }, [path, midX, midY, long]);
  return (
    <>
      <path ref={ref} d={path} fill="none" className="react-flow__edge-path" style={style} markerEnd={markerEnd} />
      <EdgeLabelRenderer>
        <div
          className="mono pointer-events-none absolute rounded-[4px] bg-surface px-1.5 py-0.5 text-[11px] font-medium"
          style={{ transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px)`, color: d.color, textDecoration: d.cut ? "line-through" : undefined, opacity: d.cut ? 0.75 : 1, transition: "transform 300ms cubic-bezier(0.2, 0, 0, 1), color 300ms" }}
        >
          {d.label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { obexNode: ObexNode };
const edgeTypes = { obex: ObexEdge };

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return { bad: v("--bad"), good: v("--good"), warn: v("--warn"), line: v("--line"), t2: v("--t2"), t3: v("--t3"), surface: v("--surface") };
}

export function ObexGraph({
  graph, baseGraph, baseFindings, findings, verified, selected, onSelect, theme,
}: {
  graph: GraphData; baseGraph?: GraphData; baseFindings?: Finding[]; findings: Finding[]; verified: boolean; selected: string | null; onSelect: (id: string | null) => void; theme: string;
}) {
  const { nodes, edges } = useMemo(
    () => buildFlowElements(graph, findings, { verifiedMode: verified, selectedNodeId: selected, palette: readPalette(), baseGraph, baseFindings }),
    // theme is a dependency so colours re-read after a theme switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph, baseGraph, baseFindings, findings, verified, selected, theme],
  );
  const hasArc = useMemo(() => {
    const x = new Map(nodes.map((n) => [n.id, n.position.x]));
    return edges.some((e) => (x.get(e.target) ?? 0) - (x.get(e.source) ?? 0) >= COL_SPACING * 1.5);
  }, [nodes, edges]);
  const pad = hasArc ? 0.2 : 0.08;
  const rf = useRef<((o: { padding: number; maxZoom: number; minZoom?: number; duration: number }) => void) | null>(null);
  const padRef = useRef(pad);
  padRef.current = pad;
  const wrap = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  // The first fit can run while the page is still sliding in or its font is loading, which frames the graph too small.
  // Fit again as soon as the box settles, and whenever its size changes.
  const refit = (duration: number) => rf.current?.({ padding: padRef.current, maxZoom: 1.3, minZoom: isNarrow() ? MOBILE_ZOOM : undefined, duration });
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let t = 0;
    const ro = new ResizeObserver(() => { window.clearTimeout(t); t = window.setTimeout(() => refit(0), 120); });
    ro.observe(el);
    return () => { ro.disconnect(); window.clearTimeout(t); timers.current.forEach((x) => window.clearTimeout(x)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Re-frame (animated) when the set of nodes changes, e.g. when the verified fix adds one.
  const shape = nodes.map((n) => n.id).join("|");
  useEffect(() => { rf.current?.({ padding: pad, maxZoom: 1.3, minZoom: isNarrow() ? MOBILE_ZOOM : undefined, duration: 450 }); }, [shape, pad]);
  return (
    <div ref={wrap} className="h-full w-full">
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: pad, maxZoom: 1.3 }}
      onInit={(inst) => { rf.current = (o) => { void inst.fitView(o); }; timers.current = [60, 350, 900].map((ms) => window.setTimeout(() => refit(0), ms)); }}
      minZoom={0.2}
      zoomOnScroll={false}
      preventScrolling={false}
      nodesConnectable={false}
      nodesDraggable={false}
      onNodeClick={(_, n) => onSelect(n.id === selected ? null : n.id)}
      onPaneClick={() => onSelect(null)}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={22} size={1.2} color="var(--line)" />
      <Controls showInteractive={false} position="bottom-right" />
    </ReactFlow>
    </div>
  );
}
