import type { DemoScenario, PreflightResult, RunSummary } from "./types";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, "") || "http://localhost:8000";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The free Render API sleeps when idle and can take ~30-50 s to wake. GET requests
// retry on network errors and 502/503/504 so the first visit shows data, not an error.
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isGet = !init?.method || init.method === "GET";
  const attempts = isGet ? 8 : 1;
  let lastErr: Error = new Error("Request failed");
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers || {}),
        },
        ...init,
      });
      if (!res.ok) {
        if (isGet && [502, 503, 504].includes(res.status) && i < attempts - 1) {
          await sleep(4000);
          continue;
        }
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
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      const network = lastErr instanceof TypeError;
      if (isGet && network && i < attempts - 1) {
        await sleep(4000);
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

// Fire-and-forget request that wakes the free-tier API and keeps it from idling out
// (it sleeps after ~15 min without traffic). Errors are ignored on purpose.
export function warmApi(): void {
  fetch(`${API_BASE}/demos`, { cache: "no-store" }).catch(() => undefined);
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
