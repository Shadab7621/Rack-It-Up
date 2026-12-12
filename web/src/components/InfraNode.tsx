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
  if (verifiedSafe) return <ShieldCheck size={15} color="#059669" />;
  if (resourceType === "internet") return <Globe size={15} color="#0284c7" />;
  if (resourceType === "aws_db_instance" || resourceType === "aws_s3_bucket") {
    return <Database size={15} color="#db2777" />;
  }
  if (resourceType === "aws_lb") return <Waypoints size={15} color="#4f46e5" />;
  if (resourceType === "aws_security_group") return <ShieldAlert size={15} color="#d97706" />;
  if (resourceType.startsWith("aws_iam_")) return <KeyRound size={15} color="#9333ea" />;
  if (resourceType === "aws_nat_gateway" || resourceType === "aws_eip") {
    return <Network size={15} color="#ea580c" />;
  }
  if (resourceType === "aws_ebs_volume") return <HardDrive size={15} color="#64748b" />;
  return <Server size={15} color="#2563eb" />;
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
      <Handle type="target" position={Position.Left} style={{ background: "#94a3b8", width: 8, height: 8 }} />
      <div className="infra-node-top">
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.35rem",
            minWidth: 0,
            flex: 1,
            overflow: "hidden",
          }}
        >
          <span style={{ flexShrink: 0, display: "inline-flex" }}>
            <ResourceIcon resourceType={nodeData.resourceType} verifiedSafe={nodeData.verifiedSafe} />
          </span>
          <span className="infra-node-type" title={nodeData.resourceType}>
            {nodeData.resourceType.replace("aws_", "")}
          </span>
        </span>
        {nodeData.verifiedSafe ? (
          <span
            className="badge badge-verified"
            style={{ padding: "0.1rem 0.42rem", fontSize: "0.62rem", flexShrink: 0 }}
          >
            safe
          </span>
        ) : nodeData.risk !== "none" ? (
          <span
            className={`badge badge-${nodeData.risk}`}
            style={{ padding: "0.1rem 0.42rem", fontSize: "0.62rem", flexShrink: 0 }}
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
      <Handle type="source" position={Position.Right} style={{ background: "#94a3b8", width: 8, height: 8 }} />
    </div>
  );
}
