"use client";

import { useEffect, useState } from "react";

/** 1 January 2027, 00:00 IST: when the yearly self-audit duty starts. */
const DEADLINE = Date.UTC(2026, 11, 31, 18, 30);

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** Live countdown to the rule date. Renders dashes until it mounts, so server and client markup match. */
export function DeadlineCountdown() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const t0 = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, []);
  const p = now === null ? null : parts(DEADLINE - now);
  const live = p !== null && DEADLINE - (now ?? 0) > 0;
  const cells: [string, number | undefined][] = [
    ["days", p?.d],
    ["hrs", p?.h],
    ["min", p?.m],
    ["sec", p?.s],
  ];
  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-2xl sm:gap-3 border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur" aria-live="off">
      <div className="w-full pr-1 sm:w-auto">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-white/70">{live || p === null ? "Rules apply in" : "Rules in force since"}</p>
        <p className="text-base font-semibold text-white">1 January 2027</p>
      </div>
      {cells.map(([label, v]) => (
        <div key={label} className="min-w-14 rounded-lg bg-white/[0.08] px-2.5 py-2 text-center">
          <p className="font-mono text-2xl font-semibold leading-none tabular-nums text-white">{v === undefined ? "--" : String(v).padStart(2, "0")}</p>
          <p className="mt-1 text-xs uppercase tracking-wider text-white/65">{label}</p>
        </div>
      ))}
    </div>
  );
}
