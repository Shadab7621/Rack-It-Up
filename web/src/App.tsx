import { lazy, Suspense, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { FlaskConical, LayoutDashboard } from "lucide-react";
import { checkHealth, getApiBase } from "./api";
import { Wordmark } from "./components/Logo";
import { ThemeToggle } from "./components/ThemeToggle";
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
  useEffect(() => { checkHealth().then(setOnline); }, []);
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-canvas md:grid md:grid-cols-[216px_1fr]">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-4 px-4 py-3 md:flex-col md:items-stretch md:gap-6 md:p-4 md:h-full">
          <Link to="/" aria-label="Obex home"><Wordmark /></Link>
          <nav className="flex gap-1 md:flex-1 md:flex-col" aria-label="Main">
            {NAV.map(({ to, label, icon: I }) => {
              const active = pathname.startsWith(to) || (to === "/overview" && pathname.startsWith("/runs"));
              return (
                <NavLink key={to} to={to} className={`relative flex items-center gap-2.5 rounded-control px-3 py-2 text-[15px] transition-colors duration-150 ${active ? "text-ink" : "text-t2 hover:text-ink"}`}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-control bg-sunk" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <I size={17} strokeWidth={1.5} className="relative" /><span className="relative">{label}</span>
                </NavLink>
              );
            })}
          </nav>
          <div className="flex items-center gap-3 md:justify-between">
            {online === false ? (
              <span className="flex items-center gap-1.5 text-[13px] text-bad" title={`No answer from ${getApiBase()}`}><span className="h-1.5 w-1.5 rounded-full bg-bad" />API offline</span>
            ) : <span />}
            <ThemeToggle />
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 md:px-10">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={pathname} className="mx-auto max-w-[1180px]" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}>
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ScrollTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route element={<Shell />}>
          <Route path="/overview" element={<Overview />} />
          <Route path="/runs/:runId" element={<Suspense fallback={<div className="py-20 text-center text-[14.5px] text-t3">Loading…</div>}><RunPage /></Suspense>} />
          <Route path="/try" element={<TryPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
