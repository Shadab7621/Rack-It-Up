export type RiskLevel = "none" | "low" | "medium" | "high";
export type Severity = "low" | "medium" | "high";
export type Decision = "allow" | "block";

export interface PRMetadata {
  repo: string;
  number: number;
  sha: string;
}

export interface GraphNodeData {
  id: string;
  type: string;
  label: string;
  risk: RiskLevel;
}

export interface GraphEdgeData {
  from: string;
  to: string;
  kind: string;
  label: string;
}

export interface GraphData {
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
  choke_points: string[];
  blast_radius: number;
}

export interface Finding {
  id: string;
  rule: string;
  severity: Severity;
  resources: string[];
  path: string[];
  why: string;
  exploitability?: number;
}

export interface CostEstimate {
  monthly_low: number;
  monthly_expected: number;
  monthly_high: number;
  currency: string;
  assumptions: string[];
  runway_months_before: number | null;
  runway_months_after: number | null;
}

export interface Verdict {
  decision: Decision;
  risk_score: number;
  reasons: string[];
}

export interface AIExplanation {
  explanation: string;
  patch_tf: string;
}

export interface VerificationResult {
  findings_before: number;
  findings_after: number;
  cost_delta_monthly: number;
  passed: boolean;
  resources_before?: number;
  resources_after?: number;
  resources_removed?: string[];
}

export interface PreflightResult {
  run_id: string;
  pr: PRMetadata;
  graph: GraphData;
  findings: Finding[];
  cost: CostEstimate;
  verdict: Verdict;
  ai: AIExplanation | null;
  verification: VerificationResult | null;
  markdown_report?: string;
}

export interface RunSummary {
  run_id: string;
  created_at: string | null;
  pr: PRMetadata;
  verdict: {
    decision: Decision;
    risk_score: number;
  };
  findings_count: number;
  cost: {
    monthly_expected: number;
    currency: string;
    runway_months_before: number | null;
    runway_months_after: number | null;
  };
  blast_radius: number;
  verification: {
    passed: boolean;
    findings_before: number | null;
    findings_after: number | null;
    cost_delta_monthly: number | null;
  } | null;
  has_verified_graph: boolean;
  severity_counts?: { high: number; medium: number; low: number };
  rules?: Record<string, number>;
  monthly_low?: number;
  monthly_high?: number;
  resources?: number;
  has_patch?: boolean;
  resources_removed?: string[];
}

export interface DemoScenario {
  id: string;
  title: string;
  description: string;
  pr: PRMetadata;
  tf_text: string;
  config_yaml: string;
}
