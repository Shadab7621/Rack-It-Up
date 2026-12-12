import type { DemoScenario, PreflightResult, RunSummary } from "./types";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, "") || "http://localhost:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // ignore JSON parse error on error response
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export function getApiBase(): string {
  return API_BASE;
}

export async function checkHealth(): Promise<boolean> {
  try {
    // /demos is small and always served; /health is blocked by some browser extensions
    await request<unknown>("/demos");
    return true;
  } catch {
    return false;
  }
}

export async function fetchRuns(): Promise<RunSummary[]> {
  const data = await request<{ runs: RunSummary[] }>("/runs");
  return data.runs;
}

export async function fetchRun(runId: string): Promise<PreflightResult> {
  return request<PreflightResult>(`/runs/${encodeURIComponent(runId)}`);
}

export async function fetchVerifiedRun(runId: string): Promise<PreflightResult | null> {
  try {
    return await request<PreflightResult>(`/runs/${encodeURIComponent(runId)}/verified`);
  } catch {
    return null;
  }
}

export async function fetchRunReport(runId: string): Promise<string> {
  const data = await request<{ markdown_report: string }>(`/runs/${encodeURIComponent(runId)}/report`);
  return data.markdown_report;
}

export async function fetchDemos(): Promise<DemoScenario[]> {
  const data = await request<{ demos: DemoScenario[] }>("/demos");
  return data.demos;
}

export interface AnalyzePayload {
  plan?: Record<string, unknown>;
  tf_text?: string;
  pr?: { repo: string; number: number; sha: string };
  config_yaml?: string;
  with_ai?: boolean;
}

export async function analyzeInfra(payload: AnalyzePayload): Promise<PreflightResult> {
  return request<PreflightResult>("/analyze", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
