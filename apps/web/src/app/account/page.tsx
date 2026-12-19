import type { Metadata } from "next";
import { AccountView } from "./account-view";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

export default function AccountPage() {
  return (
    <div className="bg-muted/60">
      <div className="mx-auto min-h-[80vh] max-w-4xl px-5 pb-20 pt-32">
        <AccountView />
      </div>
    </div>
  );
}
