"use client";

import { ArrowRight, Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

/** URL box with the submit button inside it. `dark` is for use on the ink hero. */
export function ScanForm({ className, dark = false, idSuffix }: { className?: string; dark?: boolean; idSuffix?: string }) {
  const router = useRouter();
  const id = idSuffix ? `store-url-${idSuffix}` : dark ? "store-url" : "store-url-2";
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className={cn("w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const v = url.trim();
        if (!site.freeScanOpen) {
          setError(`Free scans open very soon. Write to ${site.contactEmail} and we'll scan your store first.`);
          return;
        }
        if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(v)) {
          setError("Enter your store's address, for example yourstore.in");
          return;
        }
        router.push(`/scan?url=${encodeURIComponent(v)}`);
      }}
    >
      <div
        className={cn(
          "group flex items-center gap-2 rounded-xl border p-1.5 transition-all duration-200",
          dark
            ? "border-white/15 bg-white/[0.06] shadow-[0_0_0_1px_rgb(255_255_255/0.02)_inset] backdrop-blur focus-within:border-accent-bright/60 focus-within:shadow-[0_0_0_4px_rgb(46_196_166/0.15)]"
            : "border-border-strong bg-white shadow-[0_1px_2px_rgb(5_11_20/0.05)] focus-within:border-accent focus-within:shadow-[0_0_0_4px_rgb(46_196_166/0.15)]",
        )}
      >
        <Globe className={cn("ml-2.5 size-4 shrink-0", dark ? "text-white/40" : "text-muted-foreground")} />
        <label htmlFor={id} className="sr-only">
          Your store&apos;s web address
        </label>
        <input
          id={id}
          inputMode="url"
          autoComplete="url"
          placeholder="yourstore.in"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          className={cn(
            "h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none",
            dark ? "text-white placeholder:text-white/35" : "text-ink placeholder:text-muted-foreground/70",
          )}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <Button type="submit" variant="accent" className="h-11 px-5">
          {site.freeScanOpen ? (
            <span>Scan<span className="hidden sm:inline"> my store</span></span>
          ) : (
            <span>Early access</span>
          )} <ArrowRight className="group-hover/btn:translate-x-0.5" />
        </Button>
      </div>
      {!site.freeScanOpen && !error && (
        <p className={cn("mt-3 text-[15px] font-medium", dark ? "text-accent-bright" : "text-accent")}>
          Free scans open very soon. Write to{" "}
          <a href={`mailto:${site.contactEmail}`} className="underline underline-offset-2">
            {site.contactEmail}
          </a>{" "}
          for early access.
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className={cn("mt-2 text-sm", dark ? "text-danger-bright" : "text-danger")}>
          {error}
        </p>
      )}
    </form>
  );
}
