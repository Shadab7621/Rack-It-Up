import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export type Theme = "light" | "dark";
const KEY = "obex-theme";
const listeners = new Set<() => void>();

const read = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

export function initTheme() {
  const t = (localStorage.getItem(KEY) as Theme | null) ?? "light";
  document.documentElement.classList.toggle("dark", t === "dark");
}
function setTheme(t: Theme) {
  const root = document.documentElement;
  root.classList.add("theming");
  root.classList.toggle("dark", t === "dark");
  localStorage.setItem(KEY, t);
  listeners.forEach((l) => l());
  window.setTimeout(() => root.classList.remove("theming"), 320);
}
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** One shared theme for the whole app, so the graph and charts re-read colours when it flips. */
export function useTheme(): [Theme, () => void] {
  const t = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  return [t, () => setTheme(t === "dark" ? "light" : "dark")];
}
export function ThemeToggle() {
  const [t, toggle] = useTheme();
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-label={t === "dark" ? "Switch to light theme" : "Switch to dark theme"} className="w-9 px-0">
      <span key={t} className="inline-flex animate-[spin-in_320ms_var(--ease)]">{t === "dark" ? <Sun size={17} strokeWidth={1.5} /> : <Moon size={17} strokeWidth={1.5} />}</span>
    </Button>
  );
}
