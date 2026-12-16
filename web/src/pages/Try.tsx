import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { analyzeInfra, fetchDemos, getApiBase } from "@/api";
import type { DemoScenario } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, State } from "@/components/ui/card";

const EXAMPLE_POLICY = `allowed_regions: [ap-south-1]
required_tags: [owner, env]
require_encryption: true
`;

// Append the example policy keys that are not already present.
function withPolicy(cfg: string): string {
  const keep = EXAMPLE_POLICY.split("\n").filter((l) => l && !new RegExp(`^${l.split(":")[0]}:`, "m").test(cfg));
  return keep.length ? `${cfg.replace(/\s*$/, "\n")}${keep.join("\n")}\n` : cfg;
}

export function TryPage() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [demos, setDemos] = useState<DemoScenario[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tf, setTf] = useState("");
  const [cfg, setCfg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = demos?.find((d) => d.id === params.get("demo")) ?? demos?.[0];

  useEffect(() => {
    fetchDemos().then(setDemos).catch((e: Error) => setLoadError(e.message));
  }, []);
  useEffect(() => {
    if (selected) {
      setTf(selected.tf_text);
      setCfg(selected.config_yaml);
    }
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await analyzeInfra({ tf_text: tf, pr: selected.pr, config_yaml: cfg, with_ai: true });
      nav(`/runs/${res.run_id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-[26px] font-semibold tracking-tight">Try it</h1>
      <p className="mt-1 max-w-xl text-[14.5px] text-t2">Pick a scripted pull request or edit the Terraform. Obex analyses it, drafts a fix and re-checks the fix.</p>

      {loadError ? (
        <Card className="mt-6"><State kind="error">Cannot reach the API at <span className="mono">{getApiBase()}</span>. {loadError}</State></Card>
      ) : !demos ? (
        <Card className="mt-6"><State kind="loading" /></Card>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-[300px_1fr]">
          <div className="space-y-2" role="radiogroup" aria-label="Demo pull requests">
            {demos.map((d) => (
              <button key={d.id} role="radio" aria-checked={d.id === selected?.id} onClick={() => setParams({ demo: d.id })} className={`block w-full cursor-pointer rounded-card border p-4 text-left transition-colors duration-150 ${d.id === selected?.id ? "border-ink bg-surface" : "border-line bg-surface hover:border-ink/30"}`}>
                <div className="text-[14.5px] font-medium">{d.title.replace(/^Demo \d: /, "")}</div>
                <p className="mt-1 text-[13px] leading-relaxed text-t2">{d.description}</p>
              </button>
            ))}
          </div>
          <Card className="min-w-0">
            <CardHeader title="main.tf" aside={<span className="mono text-[12.5px] text-t3">{selected?.pr.repo} #{selected?.pr.number}</span>} />
            <textarea value={tf} onChange={(e) => setTf(e.target.value)} spellCheck={false} aria-label="Terraform source" className="mono block h-[420px] w-full resize-y bg-transparent p-4 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" />
            <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
              <p className={`text-[13px] ${error ? "text-bad" : "text-t3"}`} aria-live="polite">{error ?? (busy ? "Analysing and verifying the fix. This can take up to 30 seconds." : "Runs on the server. No cloud credentials involved.")}</p>
              <Button onClick={run} disabled={busy || !tf.trim()}>{busy ? "Analysing…" : "Analyse"}</Button>
            </div>
            <div className="border-t border-line">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
                <div>
                  <h2 className="text-[14px] font-medium">preflight.yml</h2>
                  <p className="text-[13px] text-t3">Team policy and budget. Keys: allowed_regions, required_tags, require_encryption, ignore_rules, monthly_budget, block_on.</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setCfg((c) => withPolicy(c))} disabled={busy}>Add example policy</Button>
                  <Button variant="secondary" onClick={() => selected && setCfg(selected.config_yaml)} disabled={busy || cfg === selected?.config_yaml}>Reset</Button>
                </div>
              </div>
              <textarea value={cfg} onChange={(e) => setCfg(e.target.value)} spellCheck={false} aria-label="preflight.yml policy" className="mono block h-[168px] w-full resize-y bg-transparent p-4 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" />
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
