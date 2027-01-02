import type { Metadata } from "next";
import { Suspense } from "react";
import { ScanView } from "./scan-view";

export const metadata: Metadata = {
  title: "Your store scan",
  robots: { index: false },
};

export default function ScanPage() {
  return (
    <div className="relative bg-muted/60">
      <div className="mx-auto min-h-[70vh] relative max-w-5xl px-5 pb-20 pt-32">
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <ScanView />
        </Suspense>
      </div>
    </div>
  );
}
