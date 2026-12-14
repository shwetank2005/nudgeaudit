import type { Metadata } from "next";
import { Suspense } from "react";
import { ScanView } from "./scan-view";

export const metadata: Metadata = {
  title: "Your store scan",
  robots: { index: false },
};

export default function ScanPage() {
  return (
    <div className="bg-muted">
      <div className="mx-auto min-h-[70vh] max-w-5xl px-5 py-14">
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <ScanView />
        </Suspense>
      </div>
    </div>
  );
}
