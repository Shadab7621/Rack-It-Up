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

export function buildFlowElements(
  graph: GraphData,
  findings: Finding[],
  options: {
    verifiedMode: boolean;
    selectedNodeId: string | null;
    palette: Palette;
  }
): { nodes: Node<InfraNodeData>[]; edges: Edge[] } {
  const { verifiedMode, selectedNodeId, palette } = options;
  const attackEdgeKeys = computeAttackEdgeSet(findings);
  const attackNodeSet = computeAttackNodeSet(findings);
  const chokeSet = new Set(graph.choke_points);
  const allClean = verifiedMode && findings.length === 0;

  const columns = new Map<number, GraphNodeData[]>();
  for (const node of graph.nodes) {
    const col = getColumnForNode(node);
    const list = columns.get(col) || [];
    list.push(node);
    columns.set(col, list);
  }

  const colSpacingX = 262;
  const rowSpacingY = 96;

  const flowNodes: Node<InfraNodeData>[] = [];
  const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);

  for (const col of sortedCols) {
    const colNodes = columns.get(col) || [];
    const totalHeight = (colNodes.length - 1) * rowSpacingY;
    const startY = -totalHeight / 2;

    colNodes.forEach((node, idx) => {
      const effectiveRisk: RiskLevel = allClean ? "none" : node.risk;
      flowNodes.push({
        id: node.id,
        type: "obexNode",
        position: { x: col * colSpacingX, y: startY + idx * rowSpacingY },
        data: {
          label: node.label,
          address: node.id,
          resourceType: node.type,
          risk: effectiveRisk,
          verifiedSafe: allClean,
          inAttackPath: !allClean && attackNodeSet.has(node.id),
          selected: selectedNodeId === node.id,
          col,
        },
      });
    });
  }

  const flowEdges: Edge[] = graph.edges.map((edge: GraphEdgeData, index: number) => {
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
      id: `e-${index}-${edge.from}-${edge.to}`,
      source: edge.from,
      target: edge.to,
      label: isChoke ? `${edge.label || edge.kind} (choke)` : edge.label || edge.kind,
      animated: false,
      zIndex: 20,
      style: {
        stroke,
        strokeWidth: isAttackEdge ? 2.5 : 1.75,
      },
      labelStyle: {
        fill: isAttackEdge ? palette.bad : allClean ? palette.good : palette.t3,
        fontSize: 11,
        fontFamily: "JetBrains Mono Variable, monospace",
        fontWeight: 500,
      },
      labelBgStyle: { fill: palette.surface, fillOpacity: 1 },
      labelBgPadding: [6, 3],
      labelBgBorderRadius: 4,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: stroke,
        width: 14,
        height: 14,
      },
    };
  });

  return { nodes: flowNodes, edges: flowEdges };
}
