import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Moon, Shield, Sun } from "lucide-react";
import { checkHealth, getApiBase } from "./api";
import { OverviewPage } from "./pages/OverviewPage";
import { RunDetailPage } from "./pages/RunDetailPage";

type TabId = "overview" | "simulator" | "history" | "graph";
export type ThemeMode = "light" | "dark";

function TopNav({
  apiOnline,
  theme,
  onToggleTheme,
}: {
  apiOnline: boolean | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const isRunPage = location.pathname.startsWith("/runs/");

  const [selectedOverviewTab, setSelectedOverviewTab] = useState<"overview" | "simulator" | "history">("overview");
  const activeTab: TabId = isRunPage ? "graph" : selectedOverviewTab;

  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const [pillStyle, setPillStyle] = useState<{ x: number; width: number; ready: boolean }>({
    x: 0,
    width: 0,
    ready: false,
  });

  useEffect(() => {
    if (!isRunPage) {
      if (location.hash === "#simulator") setSelectedOverviewTab("simulator");
      else if (location.hash === "#history") setSelectedOverviewTab("history");
    }
  }, [isRunPage, location.hash]);

  useLayoutEffect(() => {
    const updatePill = () => {
      const el = tabRefs.current[activeTab];
      if (!el) return;
      setPillStyle({
        x: el.offsetLeft,
        width: el.offsetWidth,
        ready: true,
      });
    };
    updatePill();

    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updatePill);
    ro.observe(navEl);
    return () => ro.disconnect();
  }, [activeTab, isRunPage]);

  function handleTabClick(tab: "overview" | "simulator" | "history") {
    setSelectedOverviewTab(tab);
    if (isRunPage) {
      navigate(tab === "overview" ? "/" : `/#${tab}`);
      if (tab === "overview") {
        setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 40);
      } else {
        setTimeout(() => document.getElementById(tab)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
      }
      return;
    }

    if (tab === "overview") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      document.getElementById(tab)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link
          to="/"
          className="brand"
          onClick={() => {
            setSelectedOverviewTab("overview");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <div className="brand-mark">
            <Shield size={17} strokeWidth={2.4} />
          </div>
          <span className="brand-title">preflight</span>
        </Link>

        <nav ref={navRef} className="nav-pills" aria-label="Primary">
          <span
            className="nav-pill-indicator"
            aria-hidden="true"
            style={{
              width: pillStyle.width,
              transform: `translate3d(${pillStyle.x}px, 0, 0)`,
              opacity: pillStyle.ready ? 1 : 0,
            }}
          />
          <button
            type="button"
            ref={(el) => {
              tabRefs.current.overview = el;
            }}
            className={`nav-pill ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => handleTabClick("overview")}
          >
            Overview
          </button>
          <button
            type="button"
            ref={(el) => {
              tabRefs.current.simulator = el;
            }}
            className={`nav-pill ${activeTab === "simulator" ? "active" : ""}`}
            onClick={() => handleTabClick("simulator")}
          >
            Simulator
          </button>
          <button
            type="button"
            ref={(el) => {
              tabRefs.current.history = el;
            }}
            className={`nav-pill ${activeTab === "history" ? "active" : ""}`}
            onClick={() => handleTabClick("history")}
          >
            PR History
          </button>
          {isRunPage && (
            <button
              type="button"
              ref={(el) => {
                tabRefs.current.graph = el;
              }}
              className={`nav-pill ${activeTab === "graph" ? "active" : ""}`}
            >
              Attack Graph
            </button>
          )}
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            className="theme-toggle"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <div className="status-pill" title={`API: ${getApiBase()}`}>
            <span
              className={`status-dot ${
                apiOnline === null ? "" : apiOnline ? "online" : "offline"
              }`}
            />
            <span>
              {apiOnline === null ? "Checking API..." : apiOnline ? "API Online" : "API Offline"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

export function App() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("preflight-theme") : null;
    return saved === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("preflight-theme", theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const ok = await checkHealth();
      if (active) setApiOnline(ok);
    };
    void poll();
    const timer = setInterval(() => void poll(), 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <BrowserRouter>
      <div className="app-shell">
        <TopNav
          apiOnline={apiOnline}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
        />

        <main style={{ flex: 1 }}>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/runs/:runId" element={<RunDetailPage theme={theme} />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;
