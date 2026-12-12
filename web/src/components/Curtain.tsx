import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, type LinkProps } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { LogoMark } from "@/components/Logo";

const Ctx = createContext<(to: string) => void>(() => {});

/** A full-screen curtain that wipes up, swaps the route underneath, then wipes away. */
export function CurtainProvider({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  const [cover, setCover] = useState(false);
  const busy = useRef(false);
  const go = (to: string) => {
    if (busy.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { nav(to); return; }
    busy.current = true;
    setCover(true);
    window.setTimeout(() => {
      nav(to);
      window.setTimeout(() => { setCover(false); busy.current = false; }, 380);
    }, 620);
  };
  return (
    <Ctx.Provider value={go}>
      {children}
      <AnimatePresence>
        {cover && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink text-canvas" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={{ duration: 0.6, ease: [0.76, 0, 0.24, 1] }}>
            <motion.div className="flex items-center gap-3" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3, duration: 0.4 }}>
              <LogoMark size={36} /><span className="font-brand text-[34px] font-bold tracking-tight">Obex</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Ctx.Provider>
  );
}

export function CurtainLink({ to, onClick, ...p }: LinkProps) {
  const go = useContext(Ctx);
  return <Link to={to} {...p} onClick={(e) => { onClick?.(e); if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.button !== 0) return; e.preventDefault(); go(String(to)); }} />;
}
