import { lazy, Suspense, useEffect, useState } from "react";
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
  const link = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 rounded-control px-2.5 py-1.5 text-[13px] transition-colors duration-150 ${isActive ? "bg-sunk text-ink" : "text-t2 hover:bg-sunk hover:text-ink"}`;
  return (
    <div className="min-h-screen bg-canvas md:grid md:grid-cols-[216px_1fr]">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-4 px-4 py-3 md:flex-col md:items-stretch md:gap-6 md:p-4 md:h-full">
          <Link to="/" aria-label="Obex home"><Wordmark /></Link>
          <nav className="flex gap-1 md:flex-1 md:flex-col" aria-label="Main">
            {NAV.map(({ to, label, icon: I }) => (
              <NavLink key={to} to={to} className={link}><I size={16} strokeWidth={1.5} />{label}</NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3 md:justify-between">
            <span className="flex items-center gap-1.5 text-[12px] text-t3" title={getApiBase()}>
              <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-good" : online === false ? "bg-bad" : "bg-t3"}`} />
              {online ? "API online" : online === false ? "API offline" : "Checking"}
            </span>
            <ThemeToggle />
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 md:px-10"><div className="mx-auto max-w-[1180px]"><Outlet /></div></main>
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
          <Route path="/runs/:runId" element={<Suspense fallback={<div className="py-20 text-center text-[13px] text-t3">Loading…</div>}><RunPage /></Suspense>} />
          <Route path="/try" element={<TryPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
