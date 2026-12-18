"use client";

import { ArrowRight, Loader2, Mail } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Mark } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ERRORS: Record<string, string> = {
  link: "That sign-in link has expired or was already used. Enter your email for a new one.",
  busy: "We couldn't sign you in just now. Please try again.",
};

export function LoginForm() {
  const router = useRouter();
  // Already signed in: go straight to the account. If the session has expired there, it clears the flag and comes back.
  useEffect(() => {
    if (/(?:^|;\s*)na_signed_in=1/.test(document.cookie)) router.replace("/account");
  }, [router]);
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(ERRORS[params.get("error") ?? ""] ?? null);

  if (state === "sent") {
    return (
      <div className="rounded-2xl border border-border bg-white p-8 text-center shadow-sm">
        <Mail className="mx-auto size-8 text-accent" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Check your inbox</h1>
        <p className="mt-2 text-ink-2/80">
          We sent a sign-in link to <b className="text-ink">{email}</b>. It works once and expires in 15 minutes.
        </p>
        <button className="mt-6 text-sm text-accent underline underline-offset-2" onClick={() => setState("idle")}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-white p-8 shadow-sm">
      <Mark className="size-10" />
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">Sign in to NudgeAudit</h1>
      <p className="mt-2 text-sm text-ink-2/80">
        For paid audits: add your store, answer a short questionnaire and download your report and certificate. We&apos;ll email you a sign-in link,
        no password needed.
      </p>
      <form
        className="mt-6 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setState("sending");
          const res = await fetch("/api/account/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
          if (res?.ok) return setState("sent");
          setState("idle");
          setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Something went wrong. Please try again.");
        }}
      >
        <label htmlFor="email" className="text-sm font-medium">
          Work email
        </label>
        <Input id="email" type="email" required autoComplete="email" placeholder="you@yourstore.in" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" variant="default" className="h-11 w-full" disabled={state === "sending"}>
          {state === "sending" ? <Loader2 className="animate-spin" /> : null}
          Email me a sign-in link <ArrowRight />
        </Button>
      </form>
      <p className="mt-4 text-xs text-muted-foreground">Tip: an email at your store&apos;s own domain proves you own the store straight away.</p>
    </div>
  );
}
