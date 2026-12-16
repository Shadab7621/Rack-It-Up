import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Background, Controls, EdgeLabelRenderer, getBezierPath, Handle, Position, ReactFlow, type EdgeProps, type NodeProps } from "@xyflow/react";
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

/** Bezier edge whose label sits in the gap before the target, so it never lands on a node it passes behind. */
function ObexEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, style, data }: EdgeProps) {
  const d = data as InfraEdgeData;
  const [path, midX, midY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const ref = useRef<SVGPathElement>(null);
  const [pos, setPos] = useState({ x: midX, y: midY });
  useLayoutEffect(() => {
    const el = ref.current;
    // An edge that skips a column passes behind the node in between: put its label just before the target.
    if (!el) return;
    if (targetX - sourceX < COL_SPACING * 1.4) {
      // Short edge: a little nearer the source than the middle, so the label clears the arrowhead.
      const p = el.getPointAtLength(el.getTotalLength() * 0.44);
      setPos({ x: p.x, y: p.y });
      return;
    }
    const wantX = targetX - (COL_SPACING - 200) / 2 - 6;
    let lo = 0, hi = el.getTotalLength();
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (el.getPointAtLength(m).x < wantX) lo = m; else hi = m; }
    const p = el.getPointAtLength(hi);
    setPos({ x: p.x, y: p.y });
  }, [path, midX, midY, sourceX, targetX]);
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
  const rf = useRef<((o: { padding: number; maxZoom: number; minZoom?: number; duration: number }) => void) | null>(null);
  // Re-frame (animated) when the set of nodes changes, e.g. when the verified fix adds one.
  const shape = nodes.map((n) => n.id).join("|");
  useEffect(() => { rf.current?.({ padding: 0.08, maxZoom: 1.3, minZoom: isNarrow() ? MOBILE_ZOOM : undefined, duration: 450 }); }, [shape]);
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.08, maxZoom: 1.3 }}
      onInit={(inst) => { rf.current = (o) => { void inst.fitView(o); }; setTimeout(() => inst.fitView({ padding: 0.08, maxZoom: 1.3, minZoom: isNarrow() ? MOBILE_ZOOM : undefined }), 60); }}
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
  );
}
