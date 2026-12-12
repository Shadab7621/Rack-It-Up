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
function setTheme(t: Theme, origin?: { x: number; y: number }) {
  const root = document.documentElement;
  const apply = () => {
    root.classList.toggle("dark", t === "dark");
    localStorage.setItem(KEY, t);
    listeners.forEach((l) => l());
  };
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }).startViewTransition;
  if (vt && origin && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.style.setProperty("--tx", `${origin.x}px`);
    root.style.setProperty("--ty", `${origin.y}px`);
    vt.call(document, apply);
  } else {
    root.classList.add("theming");
    apply();
    window.setTimeout(() => root.classList.remove("theming"), 320);
  }
}
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** One shared theme for the whole app, so the graph and charts re-read colours when it flips. */
export function useTheme(): [Theme, (origin?: { x: number; y: number }) => void] {
  const t = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  return [t, (origin) => setTheme(t === "dark" ? "light" : "dark", origin)];
}
export function ThemeToggle() {
  const [t, toggle] = useTheme();
  return (
    <Button variant="ghost" size="sm" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); toggle({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); }} aria-label={t === "dark" ? "Switch to light theme" : "Switch to dark theme"} className="w-9 px-0">
      <span key={t} className="inline-flex animate-[spin-in_320ms_var(--ease)]">{t === "dark" ? <Sun size={17} strokeWidth={1.5} /> : <Moon size={17} strokeWidth={1.5} />}</span>
    </Button>
  );
}
