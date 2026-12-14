import { cn } from "@/lib/utils";

/** The lens-with-check mark, inlined so it inherits no external requests. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8", className)} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0B1F33" />
      <circle cx="28" cy="28" r="15" fill="none" stroke="#2EC4A6" strokeWidth="5" />
      <line x1="39" y1="39" x2="50" y2="50" stroke="#2EC4A6" strokeWidth="6" strokeLinecap="round" />
      <path d="M21 28.5 L26 33.5 L35.5 23" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Mark />
      <span className={cn("text-xl font-bold tracking-tight", dark ? "text-white" : "text-ink")}>
        Nudge<span className={dark ? "text-accent-bright" : "text-accent"}>Audit</span>
      </span>
    </span>
  );
}
