"use client";

import { useEffect, useState } from "react";

/** 1 January 2027, 00:00 IST. */
const DEADLINE = Date.UTC(2026, 11, 31, 18, 30);

/** The big rule date near the top of the home page, with a countdown until it passes. */
export function DeadlineBox() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const t0 = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, []);
  const left = now === null ? null : DEADLINE - now;
  const passed = left !== null && left <= 0;
  const s = Math.max(0, Math.floor((left ?? 0) / 1000));
  const cells: [string, number | null][] = [
    ["days", left === null ? null : Math.floor(s / 86400)],
    ["hrs", left === null ? null : Math.floor((s % 86400) / 3600)],
    ["min", left === null ? null : Math.floor((s % 3600) / 60)],
  ];
  return (
    <div className="flex max-w-xl flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-[#F3D9A4] bg-[#FFF6E5] px-5 py-4">
      <div>
        <p className="text-sm font-semibold text-[#7a5a12]">{passed ? "Yearly self-audit required since" : "Yearly self-audit required from"}</p>
        <p className="text-[2rem] font-bold leading-[1.05] tracking-[-0.03em] text-ink md:text-[2.5rem]">1 January 2027</p>
      </div>
      {!passed && (
        <div className="flex gap-1.5" aria-label="Time left until 1 January 2027">
          {cells.map(([label, v]) => (
            <div key={label} className="min-w-14 rounded-lg bg-ink px-2 py-2 text-center text-white">
              <p className="font-mono text-2xl font-bold leading-none tabular-nums">{v === null ? "--" : String(v).padStart(2, "0")}</p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-white/70">{label}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
