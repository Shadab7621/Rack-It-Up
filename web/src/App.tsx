import { useEffect, useState } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Shield } from "lucide-react";
import { checkHealth, getApiBase } from "./api";
import { OverviewPage } from "./pages/OverviewPage";
import { RunDetailPage } from "./pages/RunDetailPage";

export function App() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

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
        <header className="topbar">
          <Link to="/" className="brand">
            <div className="brand-mark">
              <Shield size={18} strokeWidth={2.4} />
            </div>
            <div>
              <div className="brand-title">Preflight</div>
              <div className="brand-sub">Pre-Merge Cloud Gatekeeper · Zero Creds</div>
            </div>
          </Link>

          <div className="topbar-right">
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
        </header>

        <main style={{ flex: 1 }}>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/runs/:runId" element={<RunDetailPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
export default App;
