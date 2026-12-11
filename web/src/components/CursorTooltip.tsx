import type { ReactNode } from "react";

export interface CursorTooltipState {
  x: number;
  y: number;
  content: ReactNode;
}

export function CursorTooltip({ tooltip }: { tooltip: CursorTooltipState | null }) {
  if (!tooltip) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const flipX = tooltip.x > vw - 290;
  const flipY = tooltip.y > vh - 140;

  return (
    <div
      className="cursor-tooltip"
      role="tooltip"
      style={{
        left: flipX ? tooltip.x - 14 : tooltip.x + 16,
        top: flipY ? tooltip.y - 12 : tooltip.y + 16,
        transform: `translate(${flipX ? "-100%" : "0"}, ${flipY ? "-100%" : "0"})`,
      }}
    >
      {tooltip.content}
    </div>
  );
}
