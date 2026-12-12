import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export type Theme = "light" | "dark";
const KEY = "obex-theme";

export function initTheme() {
  const t = (localStorage.getItem(KEY) as Theme | null) ?? "light";
  document.documentElement.classList.toggle("dark", t === "dark");
}
export function useTheme(): [Theme, () => void] {
  const [t, setT] = useState<Theme>(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"));
  useEffect(() => {
    document.documentElement.classList.toggle("dark", t === "dark");
    localStorage.setItem(KEY, t);
  }, [t]);
  return [t, () => setT((v) => (v === "dark" ? "light" : "dark"))];
}
export function ThemeToggle() {
  const [t, toggle] = useTheme();
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-label={t === "dark" ? "Switch to light theme" : "Switch to dark theme"} className="w-8 px-0">
      {t === "dark" ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
    </Button>
  );
}
