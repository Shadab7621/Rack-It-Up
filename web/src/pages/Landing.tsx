import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CurtainLink } from "@/components/Curtain";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { ArrowRight, Check, Minus } from "lucide-react";
import { Wordmark } from "@/components/Logo";
import { Reveal } from "@/components/Reveal";
import { CountUp } from "@/components/charts";
import { motion, useInView } from "motion/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CHAIN } from "@/components/hero/chain";
import { ThemeToggle } from "@/components/ThemeToggle";

gsap.registerPlugin(ScrollTrigger);
const Scene = lazy(() => import("@/components/hero/AttackPathScene").then((m) => ({ default: m.AttackPathScene })));

let lenisRef: Lenis | null = null;
function goTo(e: React.MouseEvent, id: string) {
  e.preventDefault();
  const el = document.querySelector(id) as HTMLElement | null;
  if (!el) return;
  if (lenisRef) lenisRef.scrollTo(el, { offset: -56, duration: 1.2, easing: (t: number) => 1 - Math.pow(1 - t, 4) });
  else el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function useHeroMode(): "scene" | "static" {
  const [mode] = useState<"scene" | "static">(() => {
    if (typeof window === "undefined") return "static";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const narrow = window.innerWidth < 900;
    let webgl = false;
    try {
      webgl = !!document.createElement("canvas").getContext("webgl2");
    } catch {
      webgl = false;
    }
    return reduced || narrow || !webgl ? "static" : "scene";
  });
  return mode;
}

function StaticChain({ fixed }: { fixed: boolean }) {
  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:items-stretch" aria-label="Attack path">
      {CHAIN.map((n, i) => (
        <li key={n.id} className="flex flex-1 items-center gap-2 sm:flex-col sm:items-stretch">
          <div className={`flex-1 rounded-card border px-3 py-2 transition-colors duration-200 ${i === 0 ? "border-line bg-surface" : fixed ? "border-good/40 bg-good/10" : "border-bad/40 bg-bad/10"}`}>
            <div className="mono text-[12.5px] font-medium text-ink">{n.label}</div>
            <div className="mono text-[11.5px] text-t3">{n.sub}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

const STEPS = [
  ["01", "Read the plan", "A GitHub Action runs terraform plan with dummy credentials and sends the plan JSON. Obex never sees your cloud."],
  ["02", "Trace the path", "A graph of network, compute and IAM edges. Every route from the internet to a database or bucket is ranked by how exploitable it is."],
  ["03", "Decide, deterministically", "Rules, not a model, set the verdict and the score. The same PR always gets the same answer."],
  ["04", "Prove the fix", "Gemini drafts a patch. Obex re-runs the analyzers on it and only calls it fixed at zero findings with no resources deleted."],
] as const;

function Pips({ n }: { n: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: "-80px" });
  return (
    <div ref={ref} className="mt-4 flex items-center gap-1.5" aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <motion.span key={i} className="h-2 flex-1 rounded-full" initial={{ backgroundColor: "var(--bad)" }} animate={seen ? { backgroundColor: "var(--good)" } : {}} transition={{ duration: 0.4, delay: 0.5 + i * 0.18 }} />
      ))}
    </div>
  );
}

const DEMOS = [
  { n: 4, id: "demo1-attack-path", title: "Public ALB to admin role to database", stat: "Score 90, 4 findings to 0", note: "One admin policy turns a web server into a path to your data." },
  { n: 6, id: "demo2-cost-trap", title: "NAT gateway and an oversized instance", stat: "INR 11,513 a month saved", note: "Runway shrinks before the first bill arrives. The fix keeps every resource." },
  { n: 5, id: "demo3-ai-generated", title: "AI-written Terraform with a quiet mistake", stat: "Score 93, 5 findings to 0", note: "Reads fine in review: hard-coded password, open SSH, public bucket." },
] as const;

const ROWS: [string, string, string, string, string][] = [
  ["Runs on the pull request", "Yes", "Yes", "Mostly after deploy", "Yes"],
  ["Needs cloud credentials", "No", "No", "Yes, read access", "No"],
  ["Attack-path reasoning", "No", "No", "Yes", "Yes"],
  ["Cost and runway impact", "No", "Cost only", "No", "Yes"],
  ["Fix that re-checks itself", "No", "No", "No", "Yes"],
];

const BENCH: [string, string, string, string, string, string][] = [
  ["Public ALB to admin role to database", "29", "14", "4", "3,422", "3,096"],
  ["NAT gateway and an oversized instance", "9", "5", "6", "16,784", "19,691"],
  ["AI-written Terraform", "20", "20", "5", "1,312", "1,055"],
];

const FEATURES = [
  ["Modules and for_each", "Obex reads the terraform plan JSON, so module.network.aws_lb.web and for_each instances are traced like any other resource. Tested on a real three-module plan."],
  ["Team policy", "preflight.yml sets allowed regions, required tags, mandatory encryption and rules to ignore. Edit it live on the Try page."],
  ["40 built-in rules", "Attack paths, open ports, public buckets, IAM and role trust, privilege escalation, Aurora, DynamoDB, Redshift and fleets, cost traps, open resource policies, Lambda URLs without auth, public EKS, KMS hygiene, and plans that destroy or replace a database or bucket."],
  ["Commit-by-commit timeline", "Every push to a pull request is a run. The run page lines them up so you can watch the risk fall."],
] as const;

const HERO_STATS = [
  { value: 15, suffix: "", vs: "vs 58", label: "findings, not a wall of checks", sub: "Obex against Checkov on the same three pull requests" },
  { value: 3, suffix: " of 3", vs: "", label: "fixes re-checked to zero findings", sub: "Checkov and tfsec list problems; neither verifies a fix" },
  { value: 20, suffix: "%", vs: "", label: "monthly cost, against Infracost", sub: "Within 20% on all three demos: -9%, +17%, -20%", prefix: "±" },
] as const;

function HeroNumbers() {
  return (
    <div className="border-t border-line bg-canvas">
      <div className="mx-auto grid max-w-6xl grid-cols-3 gap-4 px-5 py-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-center md:gap-8">
        {HERO_STATS.map((st, i) => (
          <motion.div key={st.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.9 + i * 0.12, ease: [0.2, 0, 0, 1] }}>
            <div className="tnum flex items-baseline gap-2 text-[28px] font-semibold leading-none tracking-tight text-ink sm:text-[36px]">
              <span>{"prefix" in st ? st.prefix : ""}<CountUp value={st.value} />{st.suffix}</span>
              {st.vs && <span className="text-[15px] font-normal text-t3">{st.vs}</span>}
            </div>
            <div className="mt-1.5 text-[13px] font-medium leading-snug text-ink sm:text-[14px]">{st.label}</div>
            <div className="mt-0.5 hidden text-[12.5px] leading-snug text-t3 [@media(min-width:768px)_and_(min-height:820px)]:block">{st.sub}</div>
          </motion.div>
        ))}
        <a href="#measured" onClick={(e) => goTo(e, "#measured")} className="hidden items-center gap-1.5 whitespace-nowrap text-[14px] text-t2 hover:text-ink md:inline-flex">See the table <ArrowRight size={14} /></a>
      </div>
    </div>
  );
}

function Stage({ i, on }: { i: number; on: boolean }) {
  const ease = [0.2, 0, 0, 1] as const;
  if (i === 0)
    return (
      <div className="space-y-1.5">
        {[0.8, 0.55, 0.9, 0.4].map((w, k) => (
          <motion.div key={k} className="h-2 origin-left rounded-full bg-t3/50" style={{ width: `${w * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: on ? 1 : 0 }} transition={{ duration: 0.5, delay: 0.2 + k * 0.15, ease }} />
        ))}
        <motion.div className="mono whitespace-nowrap pt-1 text-[11.5px] text-t3" initial={{ opacity: 0 }} animate={{ opacity: on ? 1 : 0 }} transition={{ delay: 1 }}>plan.json</motion.div>
      </div>
    );
  if (i === 1)
    return (
      <svg viewBox="0 0 220 64" className="w-full" aria-hidden="true">
        <motion.path d="M14 32 H70 L110 12 H150 L190 32" fill="none" stroke="var(--bad)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: on ? 1 : 0 }} transition={{ duration: 1.1, delay: 0.2, ease }} />
        {[[14, 32], [70, 32], [110, 12], [150, 12], [190, 32]].map(([x, y], k) => (
          <motion.circle key={k} cx={x} cy={y} r="5" fill="var(--surface)" stroke="var(--bad)" strokeWidth="2.5" initial={{ scale: 0 }} animate={{ scale: on ? 1 : 0 }} transition={{ delay: 0.2 + k * 0.22, type: "spring", stiffness: 400, damping: 16 }} style={{ transformOrigin: `${x}px ${y}px` }} />
        ))}
      </svg>
    );
  if (i === 2)
    return (
      <div className="flex h-full items-center gap-3">
        <motion.div className="mono rounded-control border-2 border-bad px-3 py-1.5 text-[15px] font-bold tracking-widest text-bad" initial={{ scale: 2.2, opacity: 0, rotate: -10 }} animate={on ? { scale: 1, opacity: 1, rotate: -4 } : { scale: 2.2, opacity: 0, rotate: -10 }} transition={{ type: "spring", stiffness: 380, damping: 18, delay: 0.3 }}>BLOCKED</motion.div>
        <div className="mono text-[13px] text-t2">risk <span className="tnum text-ink">{on ? <CountUp value={90} /> : 0}</span></div>
      </div>
    );
  return (
    <div className="mono space-y-1.5 text-[13px]">
      <motion.div className="relative text-t3" initial={{ opacity: 0 }} animate={{ opacity: on ? 1 : 0 }} transition={{ delay: 0.2 }}>
        <span className="text-bad">- Action = "*"</span>
        <motion.span className="absolute left-0 top-1/2 h-px bg-bad" initial={{ width: 0 }} animate={{ width: on ? "100%" : 0 }} transition={{ delay: 0.7, duration: 0.4, ease }} />
      </motion.div>
      <motion.div className="text-good" initial={{ opacity: 0, x: -8 }} animate={{ opacity: on ? 1 : 0, x: on ? 0 : -8 }} transition={{ delay: 1.1, duration: 0.4, ease }}>+ s3:GetObject</motion.div>
      <motion.div className="flex items-center gap-1.5 text-good" initial={{ opacity: 0 }} animate={{ opacity: on ? 1 : 0 }} transition={{ delay: 1.6 }}><Check size={14} /> 4 → 0 findings</motion.div>
    </div>
  );
}

function StepCard({ i, n, t, d }: { i: number; n: string; t: string; d: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const on = useInView(ref, { once: true, margin: "-120px" });
  return (
    <motion.div ref={ref} className="group relative flex flex-col rounded-card border border-line bg-surface p-6 transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-ink/30" initial={{ opacity: 0, y: 36 }} animate={on ? { opacity: 1, y: 0 } : {}} transition={{ duration: 0.6, delay: i * 0.12, ease: [0.2, 0, 0, 1] }}>
      <div className="flex items-center justify-between"><span className="mono text-[13px] text-t3">{n}</span>
        <motion.span className="h-2 w-2 rounded-full bg-good" initial={{ scale: 0 }} animate={{ scale: on ? [0, 1.8, 1] : 0 }} transition={{ delay: 1.8 + i * 0.12, duration: 0.5 }} />
      </div>
      <div className="my-5 flex h-[84px] items-center rounded-control bg-sunk px-4"><div className="w-full"><Stage i={i} on={on} /></div></div>
      <h3 className="text-[18px] font-semibold">{t}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-t2">{d}</p>
      {i < 3 && (
        <motion.span className="absolute -right-[18px] top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-t2 md:flex" animate={{ x: [0, 4, 0] }} transition={{ repeat: Infinity, duration: 1.8, delay: i * 0.3, ease: "easeInOut" }}><ArrowRight size={13} /></motion.span>
      )}
    </motion.div>
  );
}

function StepsTrack() {
  return (
    <div className="mt-14 grid gap-8 md:grid-cols-4 md:gap-9">
      {STEPS.map(([n, t, d], i) => <StepCard key={n} i={i} n={n} t={t} d={d} />)}
    </div>
  );
}

export function Landing() {
  const mode = useHeroMode();
  const hero = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [fixed, setFixed] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.075, wheelMultiplier: 0.9 });
    lenisRef = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (mode !== "scene" || !hero.current) return;
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: hero.current,
        start: "top top",
        end: "+=1500",
        pin: true,
        scrub: 0.8,
        onUpdate: (s) => {
          progress.current = s.progress;
          setFixed(s.progress > 0.62);
        },
      });
    }, hero);
    return () => ctx.revert();
  }, [mode]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <Link to="/" aria-label="Obex home"><Wordmark /></Link>
          <nav className="hidden items-center gap-6 text-[14.5px] text-t2 md:flex">
            <a href="#how" onClick={(e) => goTo(e, "#how")} className="nav-link">How it works</a>
            <a href="#proof" onClick={(e) => goTo(e, "#proof")} className="nav-link">Proof</a>
            <a href="#measured" onClick={(e) => goTo(e, "#measured")} className="nav-link">Measured</a>
            <a href="#compare" onClick={(e) => goTo(e, "#compare")} className="nav-link">Compare</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild size="sm"><CurtainLink to="/overview">Open dashboard</CurtainLink></Button>
          </div>
        </div>
      </header>

      <section ref={hero} className="relative overflow-hidden border-b border-line" aria-labelledby="hero-title">
        <div className="mx-auto grid min-h-[calc(100vh-3.5rem-7.5rem)] max-w-6xl items-center gap-8 px-5 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <Badge className="mb-5">Terraform pull request gatekeeper</Badge>
            <h1 id="hero-title" className="text-[40px] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[56px] lg:text-[64px]">
              {["Stop", "the", "breach", "before", "the"].map((w, i) => (
                <motion.span key={i} className="mr-[0.25em] inline-block" initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 + i * 0.07, ease: [0.2, 0, 0, 1] }}>{w}</motion.span>
              ))}
              <motion.span className="sheen inline-block" initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.5, ease: [0.2, 0, 0, 1] }}>merge.</motion.span>
            </h1>
            <p className="mt-5 max-w-md text-[16px] leading-relaxed text-t2">
              Obex reads the Terraform in your pull request, traces how an attacker would reach your data, and blocks the merge until a fix is verified. No cloud credentials.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button asChild size="lg"><CurtainLink to="/try">Run it on a demo <ArrowRight size={16} /></CurtainLink></Button>
              <Button asChild size="lg" variant="secondary"><CurtainLink to="/overview">Open dashboard</CurtainLink></Button>
            </div>
            <div className="mt-8 flex items-center gap-3 text-[14.5px]" aria-live="polite">
              {fixed ? <Badge tone="good">VERIFIED</Badge> : <Badge tone="bad">BLOCKED</Badge>}
              <span className="mono text-t2 tnum">
                {fixed ? "4 → 0 findings · 10/10 resources preserved" : "risk 90 · 4 findings · admin role reaches the database"}
              </span>
            </div>
            {mode === "scene" ? (
              <p className="mt-3 text-[13px] text-t3">Scroll to cut the path and apply the verified fix.</p>
            ) : (
              <Button variant="secondary" size="sm" className="mt-4" onClick={() => setFixed((v) => !v)}>
                {fixed ? "Show the blocked state" : "Apply the verified fix"}
              </Button>
            )}
          </div>

          <div className="relative h-[320px] sm:h-[420px] lg:h-[520px]">
            {mode === "scene" ? (
              <Suspense fallback={<div className="h-full" />}>
                <Scene progress={progress} />
              </Suspense>
            ) : (
              <div className="flex h-full items-center"><div className="w-full"><StaticChain fixed={fixed} /></div></div>
            )}
          </div>
        </div>
        <HeroNumbers />
      </section>

      <section id="how" className="mx-auto max-w-6xl px-5 py-24">
        <Reveal><h2 className="max-w-xl text-[36px] font-semibold leading-tight tracking-tight">Four steps, one blocking check on the PR.</h2></Reveal>
        <StepsTrack />
      </section>

      <section id="proof" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <Reveal><h2 className="max-w-xl text-[36px] font-semibold leading-tight tracking-tight">Three pull requests, three different ways to get hurt.</h2></Reveal>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {DEMOS.map((d, i) => (
              <Reveal key={d.id} i={i} className="flex">
              <CurtainLink to={`/try?demo=${d.id}`} className="group flex w-full flex-col rounded-card border border-line bg-canvas p-6 transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-ink/30">
                <h3 className="text-[15px] font-medium">{d.title}</h3>
                <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-t2">{d.note}</p>
                <div className="mono mt-5 text-[13px] text-good tnum">{d.stat}</div>
                <Pips n={d.n} />
                <div className="mt-3 inline-flex items-center gap-1 text-[14.5px] text-t2 group-hover:text-ink">Run it <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1" /></div>
              </CurtainLink>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="measured" className="mx-auto max-w-6xl px-5 py-24">
        <Reveal><h2 className="max-w-xl text-[36px] font-semibold leading-tight tracking-tight">Measured on the same three pull requests.</h2></Reveal>
        <Reveal className="mt-10"><div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left text-[14.5px]">
            <thead>
              <tr className="border-b border-line text-t3">
                <th className="px-4 py-3 font-normal">Pull request</th>
                <th className="px-4 py-3 text-right font-normal">Checkov checks failed</th>
                <th className="px-4 py-3 text-right font-normal">tfsec findings</th>
                <th className="px-4 py-3 text-right font-medium text-ink">Obex findings</th>
                <th className="px-4 py-3 text-right font-normal">Infracost INR/mo</th>
                <th className="px-4 py-3 text-right font-medium text-ink">Obex INR/mo</th>
              </tr>
            </thead>
            <tbody>
              {BENCH.map((r) => (
                <tr key={r[0]} className="border-b border-line transition-colors duration-150 last:border-0 hover:bg-sunk">
                  <td className="px-4 py-3 text-t2">{r[0]}</td>
                  {r.slice(1).map((c, i) => <td key={i} className={`tnum mono px-4 py-3 text-right ${i === 2 || i === 4 ? "font-medium text-ink" : "text-t2"}`}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div></Reveal>
        <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-t3">Checkov and tfsec list more individual checks and cover far more resource types. Obex returns the one chain that matters, a verdict and a re-checked fix, and its prices come from a static table, so Infracost stays the price authority. <a className="underline underline-offset-2 hover:text-ink" href="https://github.com/Shadab7621/Rack-It-Up/blob/main/docs/BENCHMARK.md" target="_blank" rel="noreferrer">Method and gaps</a>.</p>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <Reveal><h2 className="max-w-xl text-[36px] font-semibold leading-tight tracking-tight">Built for real repositories.</h2></Reveal>
          <dl className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {FEATURES.map(([t, d], i) => (
              <Reveal key={t} i={i}>
                <dt className="text-[15px] font-medium">{t}</dt>
                <dd className="mt-1.5 text-[14.5px] leading-relaxed text-t2">{d}</dd>
              </Reveal>
            ))}
          </dl>
        </div>
      </section>

      <section id="compare" className="mx-auto max-w-6xl px-5 py-24">
        <Reveal><h2 className="max-w-xl text-[36px] font-semibold leading-tight tracking-tight">Where it sits next to the tools you know.</h2></Reveal>
        <Reveal className="mt-10"><div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[640px] text-left text-[14.5px]">
            <thead>
              <tr className="border-b border-line text-t3">
                <th className="px-4 py-3 font-normal"> </th>
                <th className="px-4 py-3 font-normal">Checkov, tfsec</th>
                <th className="px-4 py-3 font-normal">Infracost</th>
                <th className="px-4 py-3 font-normal">Wiz-style platforms</th>
                <th className="px-4 py-3 font-medium text-ink">Obex</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r[0]} className="border-b border-line transition-colors duration-150 last:border-0 hover:bg-sunk">
                  <td className="px-4 py-3 text-t2">{r[0]}</td>
                  {r.slice(1).map((c, i) => (
                    <td key={i} className={`px-4 py-3 ${i === 3 ? "font-medium text-ink" : "text-t2"}`}>
                      <span className="inline-flex items-center gap-1.5">
                        {c === "Yes" ? <Check size={14} className="text-good" /> : c === "No" ? <Minus size={14} className="text-t3" /> : null}
                        {c}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div></Reveal>
        <p className="mt-3 text-[13px] text-t3">Summarised from each tool's public documentation.</p>
      </section>

      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-28 text-center">
          <Reveal><h2 className="mx-auto max-w-2xl text-[44px] font-semibold leading-[1.08] tracking-tight sm:text-[56px]">Block the next risky <span className="sheen">pull request.</span></h2></Reveal>
          <Reveal i={1}><p className="mx-auto mt-5 max-w-md text-[17px] text-t2">Paste a plan, or run a demo. It takes a few seconds and needs no cloud account.</p></Reveal>
          <Reveal i={2} className="mt-9 flex justify-center gap-3">
            <Button asChild size="lg" className="group"><CurtainLink to="/try">Run a demo <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" /></CurtainLink></Button>
            <Button asChild size="lg" variant="secondary"><CurtainLink to="/overview">Open dashboard</CurtainLink></Button>
          </Reveal>
        </div>
      </section>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[14.5px] text-t3">
          <Wordmark className="text-ink" />
          <span>Stop risky Terraform before it merges.</span>
        </div>
      </footer>
    </div>
  );
}
