import type { Metadata } from "next";
import { Suspense } from "react";
import { BuyForm } from "./buy-form";

export const metadata: Metadata = { title: "Buy", robots: { index: false } };

export default function BuyPage() {
  return (
    <div className="bg-muted/60">
      <div className="mx-auto flex min-h-[80vh] max-w-lg flex-col justify-center px-5 pb-20 pt-32">
        <Suspense fallback={null}>
          <BuyForm />
        </Suspense>
      </div>
    </div>
  );
}
