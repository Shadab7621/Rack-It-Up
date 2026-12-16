import { lazy, Suspense, useEffect, useState } from "react";
import { motion, MotionConfig } from "motion/react";
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { FlaskConical, LayoutDashboard } from "lucide-react";
import { checkHealth, getApiBase, warmApi } from "./api";
import { LogoMark } from "./components/Logo";
import { ThemeToggle } from "./components/ThemeToggle";
import { CurtainProvider } from "./components/Curtain";
import { Landing } from "./pages/Landing";
import { Overview } from "./pages/Overview";
const RunPage = lazy(() => import("./pages/Run").then((m) => ({ default: m.RunPage })));
import { TryPage } from "./pages/Try";

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

const NAV = [
  { to: "/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/try", label: "Try it", icon: FlaskConical },
];

function Shell() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 2500);
    checkHealth().then((ok) => { clearTimeout(t); setSlow(false); setOnline(ok); });
    return () => clearTimeout(t);
  }, []);
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-canvas md:grid md:grid-cols-[72px_1fr]">
      <aside className="z-20 border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-4 py-3 md:h-full md:flex-col md:justify-start md:gap-8 md:px-0 md:py-5">
          <Link to="/" aria-label="Obex home" className="transition-transform duration-300 hover:rotate-[-8deg] hover:scale-110"><LogoMark size={26} /></Link>
          <nav className="flex gap-2 md:flex-col" aria-label="Main">
            {NAV.map(({ to, label, icon: I }) => {
              const active = pathname.startsWith(to) || (to === "/overview" && pathname.startsWith("/runs"));
              return (
                <NavLink key={to} to={to} aria-label={label} className={`group relative flex h-11 w-11 items-center justify-center rounded-[12px] transition-colors duration-150 ${active ? "text-ink" : "text-t3 hover:text-ink"}`}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-[12px] bg-sunk" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                  <I size={20} strokeWidth={1.6} className="relative transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />
                  <span className="pointer-events-none absolute left-full z-30 ml-3 hidden -translate-x-1 whitespace-nowrap rounded-control bg-ink px-2.5 py-1 text-[13px] font-medium text-canvas opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100 md:block">{label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="flex h-14 items-center justify-end gap-3 px-5 md:px-10">
          {online === null && slow && <span className="flex items-center gap-1.5 text-[13px] text-t2" role="status"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />Waking the server, up to 30 s on the free tier</span>}
          {online === false && <span className="flex items-center gap-1.5 text-[13px] text-bad" title={`No answer from ${getApiBase()}`}><span className="h-1.5 w-1.5 rounded-full bg-bad" />API offline</span>}
          <ThemeToggle />
        </div>
        <main className="px-5 pb-10 md:px-10">
          {/* Enter-only: an exit animation around <Outlet/> plays on the NEW route's content, which made pages flash out and back in. */}
          <motion.div key={pathname} className="mx-auto max-w-[1180px]" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}>
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}

const WARM_EVERY_MS = 4 * 60 * 1000;

export function App() {
  // Wake the API as soon as any page opens (the landing page makes no API call itself),
  // then ping every 4 minutes so it never idles out while a tab is open.
  useEffect(() => {
    warmApi();
    const id = setInterval(warmApi, WARM_EVERY_MS);
    return () => clearInterval(id);
  }, []);
  return (
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <CurtainProvider>
      <ScrollTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route element={<Shell />}>
          <Route path="/overview" element={<Overview />} />
          <Route path="/runs/:runId" element={<Suspense fallback={<div className="py-20 text-center text-[14.5px] text-t3">Loading…</div>}><RunPage /></Suspense>} />
          <Route path="/try" element={<TryPage />} />
        </Route>
      </Routes>
      </CurtainProvider>
    </BrowserRouter>
    </MotionConfig>
  );
}
