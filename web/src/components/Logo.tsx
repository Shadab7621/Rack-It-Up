/** Obex mark: a path with a bar across it. Flat, one colour (currentColor). */
export function LogoMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <g fill="currentColor" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
        <circle cx="3.5" cy="12" r="1.9" stroke="none" />
        <path d="M6.2 12h3.3M14.5 12h3.3" />
        <rect x="10.75" y="3.5" width="2.5" height="17" rx="1.25" stroke="none" />
        <circle cx="20.5" cy="12" r="1.9" stroke="none" />
      </g>
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={22} />
      <span className="font-brand text-[21px] font-bold leading-none tracking-[-0.03em]">Obex</span>
    </span>
  );
}
