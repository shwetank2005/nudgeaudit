"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function ScanForm({ className, dark = false }: { className?: string; dark?: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className={cn("w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const v = url.trim();
        if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(v)) {
          setError("Enter your store's address, for example yourstore.in");
          return;
        }
        router.push(`/scan?url=${encodeURIComponent(v)}`);
      }}
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="store-url" className="sr-only">
          Your store&apos;s web address
        </label>
        <Input
          id="store-url"
          inputMode="url"
          autoComplete="url"
          placeholder="yourstore.in"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          className={cn("h-12 text-base", dark && "border-white/20 bg-white/5 text-white placeholder:text-white/50")}
          aria-invalid={!!error}
          aria-describedby={error ? "store-url-error" : undefined}
        />
        <Button type="submit" size="lg" variant="accent" className="h-12">
          Scan my store <ArrowRight />
        </Button>
      </div>
      {error && (
        <p id="store-url-error" className={cn("mt-2 text-sm", dark ? "text-red-200" : "text-danger")}>
          {error}
        </p>
      )}
    </form>
  );
}
