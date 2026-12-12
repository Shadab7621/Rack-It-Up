import { motion } from "motion/react";
import type { ReactNode } from "react";

/** Fade and rise when scrolled into view; `i` staggers siblings. */
export function Reveal({ children, i = 0, className }: { children: ReactNode; i?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay: i * 0.08, ease: [0.2, 0, 0, 1] }}>
      {children}
    </motion.div>
  );
}
