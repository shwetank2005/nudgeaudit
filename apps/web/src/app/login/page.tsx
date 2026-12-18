import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/scanner";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage() {
  // Already signed in: go straight to the account. If the session has expired, the account page sends you back here.
  if ((await cookies()).get(SESSION_COOKIE)) redirect("/account");
  return (
    <div className="bg-muted/60">
      <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center px-5 pb-20 pt-32">
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
