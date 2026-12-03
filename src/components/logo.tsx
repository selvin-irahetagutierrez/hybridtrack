/** HybridTrack mark: a split ring (strength + endurance) around a pulse line. */
export function LogoMark({ className = "size-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="var(--accent)" />
      <path d="M24 9a15 15 0 0 1 0 30" fill="none" stroke="var(--accent-ink)" strokeWidth="4" strokeLinecap="round" />
      <path d="M24 39a15 15 0 0 1 0-30" fill="none" stroke="var(--accent-ink)" strokeWidth="4" strokeLinecap="round" strokeDasharray="3 5" />
      <path d="M14 25h6l3-7 4 13 3-6h4" fill="none" stroke="var(--accent-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-3">
      <LogoMark />
      <span className="text-xl font-bold tracking-tight">HybridTrack</span>
    </div>
  );
}
