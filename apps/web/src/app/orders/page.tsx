import type { Metadata } from "next";
import { OrdersView } from "./orders-view";

// The page itself holds no data: the scanner service only sends it to the owner's unlocked session.
export const metadata: Metadata = { title: "Orders", robots: { index: false, follow: false } };

export default function OrdersPage() {
  return (
    <div className="bg-muted/60">
      <div className="mx-auto min-h-[80vh] max-w-6xl px-5 pb-20 pt-32">
        <OrdersView />
      </div>
    </div>
  );
}
