import { MarkerType, type Edge, type Node } from "@xyflow/react";
import type { Finding, GraphData, GraphEdgeData, GraphNodeData, RiskLevel } from "../types";

export interface Palette { bad: string; good: string; warn: string; line: string; t2: string; t3: string; surface: string }

export interface InfraNodeData extends Record<string, unknown> {
  label: string;
  address: string;
  resourceType: string;
  risk: RiskLevel;
  verifiedSafe: boolean;
  inAttackPath: boolean;
  selected: boolean;
  col: number;
  /** short tags under the label, used when a run has no attack path to draw */
  chips: Chip[];
  /** resource the fix deletes: drawn as a ghost */
  removed: boolean;
}

export interface Chip { text: string; tone: "warn" | "good" | "muted" }

const MONEY = /INR\s?([\d,]+(?:\.\d+)?)\s*\/\s*mo/i;

function inr(why: string): string | null {
  const m = MONEY.exec(why);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? `INR ${Math.round(n).toLocaleString("en-IN")}/mo` : null;
}

/** The tidy grid is for plans with nothing connected. When resources are linked, columns keep the edge labels readable. */
export function usesGrid(graph: GraphData, findings: Finding[]): boolean {
  return isPlainRun(findings) && graph.edges.length === 0;
}

/** A run with no route to draw: only cost and hygiene findings. */
export function isPlainRun(findings: Finding[]): boolean {
  return !findings.some((f) => f.path.length > 2);
}

function nodeChips(id: string, now: Finding[], before: Finding[], verifiedMode: boolean, removed: boolean, added: boolean): Chip[] {
  const touching = (list: Finding[]) => list.filter((f) => f.resources.includes(id));
  const was = touching(before);
  if (removed) return [{ text: "removed by the fix", tone: "good" }];
  if (added) return [{ text: "added by the fix", tone: "good" }];
  if (verifiedMode) {
    const left = touching(now);
    if (was.length > 0 && left.length === 0) return [{ text: `cleared ${was.length} ${was.length === 1 ? "finding" : "findings"}`, tone: "good" }];
    if (left.length === 0) return [];
  }
  const list = verifiedMode ? touching(now) : was;
  if (list.length === 0) return [];
  const first = list.find((f) => inr(f.why)) ?? list[0];
  const chips: Chip[] = [{ text: inr(first.why) ?? first.rule, tone: "warn" }];
  if (list.length > 1) chips.push({ text: `+${list.length - 1} more`, tone: "muted" });
  return chips;
}

function getColumnForNode(node: GraphNodeData): number {
  if (node.id === "internet" || node.type === "internet") return 0;
  if (node.type === "aws_security_group" || node.type === "aws_lb") return 1;
  if (
    node.type === "aws_instance" ||
    node.type === "aws_nat_gateway" ||
    node.type === "aws_eip" ||
    node.type === "aws_ebs_volume"
  ) {
    return 2;
  }
  if (node.type.startsWith("aws_iam_")) return 3;
  if (node.type === "aws_db_instance" || node.type === "aws_s3_bucket") return 4;
  return 2;
}

function computeAttackEdgeSet(findings: Finding[]): Set<string> {
  const edgeKeys = new Set<string>();
  for (const f of findings) {
    if (f.path.length >= 2) {
      for (let i = 0; i < f.path.length - 1; i++) {
        edgeKeys.add(`${f.path[i]}->${f.path[i + 1]}`);
      }
    }
  }
  return edgeKeys;
}

function computeAttackNodeSet(findings: Finding[]): Set<string> {
  const nodes = new Set<string>();
  for (const f of findings) {
    for (const step of f.path) nodes.add(step);
  }
  return nodes;
}

export const COL_SPACING = 320;
const PLAIN_COL_X = 250;
const PLAIN_ROW_Y = 112;
const plainColumns = () => (isNarrow() ? 2 : 3);

/** Height of the grid used when a run has no routes: the base graph without an unconnected Internet box. */
export function plainHeight(graph: GraphData): number {
  const linked = new Set(graph.edges.flatMap((e) => [e.from, e.to]));
  const n = graph.nodes.filter((x) => !(x.id === "internet" && !linked.has("internet"))).length;
  const rows = Math.max(1, Math.ceil(n / plainColumns()));
  return Math.min(620, Math.max(300, rows * PLAIN_ROW_Y + 110));
}
/** On a phone the graph is framed at a readable zoom and panned sideways instead of shrunk to fit. */
export const MOBILE_ZOOM = 0.55;
export const isNarrow = () => typeof window !== "undefined" && window.innerWidth < 640;
const ROW_SPACING = 96;

/** Height that fits the graph at the zoom it will be framed at, for the tallest of the graphs shown (so toggling the fix never resizes the box). */
export function graphHeight(...graphs: (GraphData | null | undefined)[]): number {
  let need = 300;
  for (const g of graphs) {
    if (!g || g.nodes.length === 0) continue;
    const per = new Map<number, number>();
    for (const n of g.nodes) per.set(getColumnForNode(n), (per.get(getColumnForNode(n)) ?? 0) + 1);
    const cols = per.size, rows = Math.max(...per.values());
    const width = (cols - 1) * COL_SPACING + 200;
    const zoom = isNarrow() ? MOBILE_ZOOM : Math.min(1.3, 1100 / width);
    need = Math.max(need, ((rows - 1) * ROW_SPACING + 76) * zoom + 170);
  }
  return Math.min(620, Math.round(need));
}

export interface InfraEdgeData extends Record<string, unknown> {
  label: string;
  color: string;
  /** edge that exists before the fix and is gone after it */
  cut: boolean;
}

export function buildFlowElements(
  graph: GraphData,
  findings: Finding[],
  options: {
    verifiedMode: boolean;
    selectedNodeId: string | null;
    palette: Palette;
    /** the run's own graph; in verified mode its edges missing from `graph` are drawn as cut */
    baseGraph?: GraphData;
    /** the run's own findings, so the fixed view can say what was fixed */
    baseFindings?: Finding[];
  }
): { nodes: Node<InfraNodeData>[]; edges: Edge[] } {
  const { verifiedMode, selectedNodeId, palette, baseGraph } = options;
  const baseFindings = options.baseFindings ?? findings;
  const plain = isPlainRun(baseFindings);
  const grid = plain && (baseGraph ?? graph).edges.length === 0 && graph.edges.length === 0;
  // With no routes to draw, show cost findings on the resources they hit, and show what the fix removed.
  const have = new Set(graph.nodes.map((n) => n.id));
  const ghosts = plain && verifiedMode && baseGraph ? baseGraph.nodes.filter((n) => !have.has(n.id)) : [];
  const ghostIds = new Set(ghosts.map((n) => n.id));
  const baseIds = new Set((baseGraph?.nodes ?? []).map((n) => n.id));
  const linked = new Set<string>();
  for (const e of [...graph.edges, ...(baseGraph?.edges ?? [])]) { linked.add(e.from); linked.add(e.to); }
  // The Internet box means nothing when nothing connects to it.
  const layoutNodes = [...graph.nodes, ...ghosts].filter((n) => !(plain && n.id === "internet" && !linked.has("internet")));
  const attackEdgeKeys = computeAttackEdgeSet(findings);
  const attackNodeSet = computeAttackNodeSet(findings);
  const chokeSet = new Set(graph.choke_points);
  const allClean = verifiedMode && findings.length === 0;

  const columns = new Map<number, GraphNodeData[]>();
  for (const node of layoutNodes) {
    const col = getColumnForNode(node);
    const list = columns.get(col) || [];
    list.push(node);
    columns.set(col, list);
  }

  const colSpacingX = COL_SPACING;
  const rowSpacingY = plain ? ROW_SPACING + 12 : ROW_SPACING;

  const flowNodes: Node<InfraNodeData>[] = [];
  const chipsFor = (node: GraphNodeData) => (plain ? nodeChips(node.id, findings, baseFindings, verifiedMode, ghostIds.has(node.id), verifiedMode && !!baseGraph && !baseIds.has(node.id)) : []);
  const dataFor = (node: GraphNodeData, col: number): InfraNodeData => {
    const effectiveRisk: RiskLevel = allClean || ghostIds.has(node.id) ? "none" : node.risk;
    return {
      label: node.label,
      address: node.id,
      resourceType: node.type,
      risk: effectiveRisk,
      verifiedSafe: allClean,
      inAttackPath: !allClean && attackNodeSet.has(node.id),
      selected: selectedNodeId === node.id,
      col,
      chips: chipsFor(node),
      removed: ghostIds.has(node.id),
    };
  };

  if (grid) {
    // No routes to draw: a tidy grid, in the order the plan lists the resources (stable between before and after the fix).
    const order = new Map((baseGraph ?? graph).nodes.map((n, i) => [n.id, i]));
    const cols = plainColumns();
    [...layoutNodes].sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999)).forEach((node, i) => {
      const col = i % cols;
      flowNodes.push({ id: node.id, type: "obexNode", position: { x: col * PLAIN_COL_X, y: Math.floor(i / cols) * PLAIN_ROW_Y }, data: dataFor(node, col) });
    });
  } else {
    const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);
    // Empty columns are skipped, so a 3-column graph is not stretched across 5 columns.
    sortedCols.forEach((colKey, ordinal) => {
      const col = ordinal;
      const colNodes = columns.get(colKey) || [];
      const totalHeight = (colNodes.length - 1) * rowSpacingY;
      const startY = -totalHeight / 2;
      colNodes.forEach((node, idx) => {
        flowNodes.push({ id: node.id, type: "obexNode", position: { x: col * colSpacingX, y: startY + idx * rowSpacingY }, data: dataFor(node, col) });
      });
    });
  }

  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const present = new Set(graph.edges.map((e) => `${e.from}->${e.to}`));
  const cutEdges: GraphEdgeData[] =
    verifiedMode && baseGraph
      ? baseGraph.edges.filter((e) => !present.has(`${e.from}->${e.to}`) && nodeIds.has(e.from) && nodeIds.has(e.to))
      : [];

  const cutFlow: Edge[] = cutEdges.map((edge) => ({
    id: `cut-${edge.from}->${edge.to}`,
    type: "obex",
    source: edge.from,
    target: edge.to,
    style: { stroke: palette.t2, strokeWidth: 1.75, strokeDasharray: "6 5", opacity: 0.9 },
    data: { label: edge.label || edge.kind, color: palette.t2, cut: true } satisfies InfraEdgeData,
  }));

  const flowEdges: Edge[] = graph.edges.map((edge: GraphEdgeData) => {
    const key = `${edge.from}->${edge.to}`;
    const isAttackEdge = !allClean && attackEdgeKeys.has(key);
    const isChoke = !allClean && chokeSet.has(`${edge.from} -> ${edge.to}`);

    const stroke = allClean
      ? palette.good
      : isAttackEdge
        ? palette.bad
        : isChoke
          ? palette.warn
          : palette.t3;

    return {
      id: `e-${edge.from}->${edge.to}`,
      type: "obex",
      source: edge.from,
      target: edge.to,
      style: {
        stroke,
        strokeWidth: isAttackEdge ? 2.5 : 1.75,
      },
      data: { label: edge.label || edge.kind, color: isAttackEdge ? palette.bad : allClean ? palette.good : isChoke ? palette.warn : palette.t3, cut: false } satisfies InfraEdgeData,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: stroke,
        width: 14,
        height: 14,
      },
    };
  });

  return { nodes: flowNodes, edges: [...cutFlow, ...flowEdges] };
}
