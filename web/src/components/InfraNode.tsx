import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Database,
  Globe,
  HardDrive,
  KeyRound,
  Network,
  Server,
  ShieldAlert,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import type { InfraNodeData } from "../utils/graphLayout";

function ResourceIcon({ resourceType, verifiedSafe }: { resourceType: string; verifiedSafe: boolean }) {
  if (verifiedSafe) return <ShieldCheck size={15} color="#10b981" />;
  if (resourceType === "internet") return <Globe size={15} color="#38bdf8" />;
  if (resourceType === "aws_db_instance" || resourceType === "aws_s3_bucket") {
    return <Database size={15} color="#f472b6" />;
  }
  if (resourceType === "aws_lb") return <Waypoints size={15} color="#818cf8" />;
  if (resourceType === "aws_security_group") return <ShieldAlert size={15} color="#fbbf24" />;
  if (resourceType.startsWith("aws_iam_")) return <KeyRound size={15} color="#c084fc" />;
  if (resourceType === "aws_nat_gateway" || resourceType === "aws_eip") {
    return <Network size={15} color="#fb923c" />;
  }
  if (resourceType === "aws_ebs_volume") return <HardDrive size={15} color="#94a3b8" />;
  return <Server size={15} color="#60a5fa" />;
}

export function InfraNode({ data }: NodeProps) {
  const nodeData = data as InfraNodeData;
  const riskClass = nodeData.verifiedSafe
    ? "verified-safe"
    : nodeData.risk === "high"
      ? "risk-high"
      : nodeData.risk === "medium"
        ? "risk-medium"
        : "";
  const selectedClass = nodeData.selected ? "selected" : "";

  return (
    <div className={`infra-node ${riskClass} ${selectedClass}`}>
      <Handle type="target" position={Position.Left} style={{ background: "#64748b", width: 8, height: 8 }} />
      <div className="infra-node-top">
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <ResourceIcon resourceType={nodeData.resourceType} verifiedSafe={nodeData.verifiedSafe} />
          <span className="infra-node-type">{nodeData.resourceType.replace("aws_", "")}</span>
        </span>
        {nodeData.verifiedSafe ? (
          <span className="badge badge-verified" style={{ padding: "0.1rem 0.42rem", fontSize: "0.62rem" }}>
            safe
          </span>
        ) : nodeData.risk !== "none" ? (
          <span
            className={`badge badge-${nodeData.risk}`}
            style={{ padding: "0.1rem 0.42rem", fontSize: "0.62rem" }}
          >
            {nodeData.risk}
          </span>
        ) : null}
      </div>
      <div className="infra-node-label" title={nodeData.label}>
        {nodeData.label}
      </div>
      <div className="infra-node-addr" title={nodeData.address}>
        {nodeData.address}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: "#64748b", width: 8, height: 8 }} />
    </div>
  );
}
