import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { ArrowRight, Check, Minus } from "lucide-react";
import { Wordmark } from "@/components/Logo";
import { Reveal } from "@/components/Reveal";
import { motion, useInView, useScroll, useTransform, type MotionValue } from "motion/react";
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

function Dot({ p, at }: { p: MotionValue<number>; at: number }) {
  const on = useTransform(p, [at - 0.04, at + 0.02], [0, 1]);
  const bg = useTransform(on, [0, 1], ["var(--surface)", "var(--ink)"]);
  const bd = useTransform(on, [0, 1], ["var(--line)", "var(--ink)"]);
  const sc = useTransform(on, [0, 0.6, 1], [1, 1.35, 1]);
  return <motion.span className="relative z-10 block h-4 w-4 rounded-full border-2" style={{ backgroundColor: bg, borderColor: bd, scale: sc }} />;
}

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

function StepsTrack() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.55"] });
  return (
    <div ref={ref} className="relative mt-14">
      <div className="absolute left-2 right-2 top-[7px] hidden h-0.5 bg-line md:block" />
      <motion.div className="absolute left-2 right-2 top-[7px] hidden h-0.5 origin-left bg-ink md:block" style={{ scaleX: scrollYProgress }} />
      <div className="grid gap-6 md:grid-cols-4">
        {STEPS.map(([n, t, d], i) => (
          <motion.div key={n} className="group" initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay: i * 0.1, ease: [0.2, 0, 0, 1] }}>
            <div className="hidden md:block"><Dot p={scrollYProgress} at={i / 3 * 0.9} /></div>
            <div className="mt-5 rounded-card border border-line bg-surface p-6 transition-[transform,border-color] duration-200 group-hover:-translate-y-1 group-hover:border-ink/30">
              <div className="mono text-[13px] text-t3">{n}</div>
              <h3 className="mt-3 text-[18px] font-semibold">{t}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-t2">{d}</p>
            </div>
          </motion.div>
        ))}
      </div>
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
            <a href="#compare" onClick={(e) => goTo(e, "#compare")} className="nav-link">Compare</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild size="sm"><Link to="/overview">Open dashboard</Link></Button>
          </div>
        </div>
      </header>

      <section ref={hero} className="relative overflow-hidden border-b border-line" aria-labelledby="hero-title">
        <div className="mx-auto grid min-h-[calc(100vh-3.5rem)] max-w-6xl items-center gap-8 px-5 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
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
              <Button asChild size="lg"><Link to="/try">Run it on a demo <ArrowRight size={16} /></Link></Button>
              <Button asChild size="lg" variant="secondary"><Link to="/overview">Open dashboard</Link></Button>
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
              <Link to={`/try?demo=${d.id}`} className="group flex w-full flex-col rounded-card border border-line bg-canvas p-6 transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-ink/30">
                <h3 className="text-[15px] font-medium">{d.title}</h3>
                <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-t2">{d.note}</p>
                <div className="mono mt-5 text-[13px] text-good tnum">{d.stat}</div>
                <Pips n={d.n} />
                <div className="mt-3 inline-flex items-center gap-1 text-[14.5px] text-t2 group-hover:text-ink">Run it <ArrowRight size={14} className="transition-transform duration-200 group-hover:translate-x-1" /></div>
              </Link>
              </Reveal>
            ))}
          </div>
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
        <p className="mt-3 text-[13px] text-t3">Summarised from each tool's public documentation. Our own side-by-side benchmark on the three demo PRs is in progress.</p>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[14.5px] text-t3">
          <Wordmark className="text-ink" />
          <span>Stop risky Terraform before it merges.</span>
          <Link to="/overview" className="text-t2 hover:text-ink">Open dashboard</Link>
        </div>
      </footer>
    </div>
  );
}
