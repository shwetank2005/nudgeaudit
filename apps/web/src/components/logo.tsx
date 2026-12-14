import { cn } from "@/lib/utils";

/** The lens-with-check mark, inlined so it makes no extra request. */
export function Mark({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden="true">
      <rect width="64" height="64" rx="16" fill={dark ? "#0F2A44" : "#0B1F33"} />
      {dark && <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="15.25" fill="none" stroke="#2EC4A6" strokeOpacity="0.35" strokeWidth="1.5" />}
      <circle cx="28" cy="28" r="15" fill="none" stroke="#2EC4A6" strokeWidth="5" />
      <line x1="39" y1="39" x2="50" y2="50" stroke="#2EC4A6" strokeWidth="6" strokeLinecap="round" />
      <path d="M21 28.5 L26 33.5 L35.5 23" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Mark dark={dark} />
      <span className={cn("text-[17px] font-semibold tracking-[-0.02em]", dark ? "text-white" : "text-ink")}>
        Nudge<span className={dark ? "text-accent-bright" : "text-accent"}>Audit</span>
      </span>
    </span>
  );
}
