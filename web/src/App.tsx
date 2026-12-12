import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Lenis from "lenis";
import { Moon, Shield, Sun } from "lucide-react";
import { checkHealth, getApiBase } from "./api";
import { useScrollProgress } from "./hooks/useScrollEffects";
import { HomePage } from "./pages/HomePage";
import { OverviewPage } from "./pages/OverviewPage";
import { RunDetailPage } from "./pages/RunDetailPage";

type TabId = "home" | "overview" | "simulator" | "history" | "graph";
export type ThemeMode = "light" | "dark";

function TopNav({
  apiOnline,
  theme,
  onToggleTheme,
  lenisRef,
}: {
  apiOnline: boolean | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  lenisRef: MutableRefObject<Lenis | null>;
}) {
  const scrollProgress = useScrollProgress();
  const location = useLocation();
  const navigate = useNavigate();
  const isRunPage = location.pathname.startsWith("/runs/");
  const isOverviewPage = location.pathname === "/overview";

  const [overviewSubTab, setOverviewSubTab] = useState<"overview" | "simulator" | "history">("overview");

  const activeTab: TabId = isRunPage
    ? "graph"
    : isOverviewPage
      ? overviewSubTab
      : "home";

  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const [pillStyle, setPillStyle] = useState<{ x: number; width: number; ready: boolean }>({
    x: 0,
    width: 0,
    ready: false,
  });

  useEffect(() => {
    if (isOverviewPage) {
      if (location.hash === "#simulator") setOverviewSubTab("simulator");
      else if (location.hash === "#history") setOverviewSubTab("history");
      else setOverviewSubTab("overview");
    }
  }, [isOverviewPage, location.hash]);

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
  }, [activeTab, isRunPage, isOverviewPage]);

  function smoothScrollTo(target: number | string) {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, {
        offset: typeof target === "string" ? -88 : 0,
        duration: 1.0,
      });
      return;
    }
    if (typeof target === "number") {
      window.scrollTo({ top: target, behavior: "smooth" });
    } else {
      document.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleTabClick(tab: "home" | "overview" | "simulator" | "history") {
    if (tab === "home") {
      if (location.pathname !== "/") {
        navigate("/");
      } else {
        smoothScrollTo(0);
      }
      return;
    }

    setOverviewSubTab(tab);
    if (!isOverviewPage) {
      navigate(tab === "overview" ? "/overview" : `/overview#${tab}`);
      if (tab !== "overview") {
        setTimeout(() => smoothScrollTo(`#${tab}`), 120);
      }
      return;
    }

    if (tab === "overview") {
      smoothScrollTo(0);
    } else {
      smoothScrollTo(`#${tab}`);
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link
          to="/"
          className="brand"
          onClick={() => {
            if (location.pathname === "/") smoothScrollTo(0);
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
              tabRefs.current.home = el;
            }}
            className={`nav-pill ${activeTab === "home" ? "active" : ""}`}
            onClick={() => handleTabClick("home")}
          >
            Home
          </button>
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

      <div
        className="scroll-progress-bar"
        aria-hidden="true"
        style={{ transform: `scaleX(${scrollProgress})` }}
      />
    </header>
  );
}

function AnimatedRoutes({
  theme,
  lenisRef,
}: {
  theme: ThemeMode;
  lenisRef: MutableRefObject<Lenis | null>;
}) {
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) {
      if (lenisRef.current) {
        lenisRef.current.scrollTo(0, { immediate: true });
      } else {
        window.scrollTo(0, 0);
      }
    }
  }, [location.pathname, location.hash, lenisRef]);

  return (
    <div key={location.pathname} className="route-transition">
      <Routes location={location}>
        <Route path="/" element={<HomePage />} />
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/runs/:runId" element={<RunDetailPage theme={theme} />} />
      </Routes>
    </div>
  );
}

export function App() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("preflight-theme") : null;
    return saved === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("preflight-theme", theme);
  }, [theme]);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      prevent: (node) =>
        Boolean(
          node.closest?.(".react-flow") ||
            node.closest?.("textarea") ||
            node.closest?.("pre")
        ),
    });
    lenisRef.current = lenis;

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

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
          lenisRef={lenisRef}
        />

        <main style={{ flex: 1 }}>
          <AnimatedRoutes theme={theme} lenisRef={lenisRef} />
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;
