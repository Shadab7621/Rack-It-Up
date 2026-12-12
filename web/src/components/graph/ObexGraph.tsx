import { useMemo } from "react";
import { Background, Controls, Handle, Position, ReactFlow, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Database, Globe, HardDrive, KeyRound, Network, Server, ShieldCheck, Waypoints } from "lucide-react";
import type { Finding, GraphData } from "@/types";
import { buildFlowElements, type InfraNodeData, type Palette } from "@/utils/graphLayout";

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
  const tone = d.verifiedSafe
    ? "border-good"
    : d.risk === "high"
      ? "border-bad"
      : d.risk === "medium"
        ? "border-warn"
        : "border-[var(--node)]";
  const iconTone = d.verifiedSafe ? "text-good" : d.risk === "high" ? "text-bad" : d.risk === "medium" ? "text-warn" : "text-t3";
  return (
    <div style={{ transitionDelay: `${d.col * 110}ms` }} className={`w-[200px] rounded-[12px] border-[1.5px] bg-surface px-3.5 py-2.5 shadow-[0_2px_8px_rgb(0_0_0/0.07)] transition-[border-color,box-shadow,transform] duration-500 ${tone} ${d.selected ? "ring-2 ring-[var(--focus)]" : ""}`}>
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !border-0 !bg-t3" />
      <div className={`flex items-center gap-1.5 ${iconTone}`}>
        <Icon type={d.resourceType} safe={d.verifiedSafe} />
        <span className="mono truncate text-[12px] text-t2">{d.resourceType.replace("aws_", "")}</span>
      </div>
      <div className="mono mt-1 truncate text-[14px] font-semibold text-ink" title={d.address}>{d.label}</div>
      <Handle type="source" position={Position.Right} className="!h-1.5 !w-1.5 !border-0 !bg-t3" />
    </div>
  );
}

const nodeTypes = { obexNode: ObexNode };

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return { bad: v("--bad"), good: v("--good"), warn: v("--warn"), line: v("--line"), t2: v("--t2"), t3: v("--t3"), surface: v("--surface") };
}

export function ObexGraph({
  graph, findings, verified, selected, onSelect, theme,
}: {
  graph: GraphData; findings: Finding[]; verified: boolean; selected: string | null; onSelect: (id: string | null) => void; theme: string;
}) {
  const { nodes, edges } = useMemo(
    () => buildFlowElements(graph, findings, { verifiedMode: verified, selectedNodeId: selected, palette: readPalette() }),
    // theme is a dependency so colours re-read after a theme switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph, findings, verified, selected, theme],
  );
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.03, maxZoom: 1.5 }}
      onInit={(rf) => { setTimeout(() => rf.fitView({ padding: 0.03, maxZoom: 1.5 }), 60); }}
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
