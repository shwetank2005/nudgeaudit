/** Redeems an emailed sign-in link and sets the session cookie. */
import { type NextRequest, NextResponse } from "next/server";
import { clientIp, SCANNER_API_KEY, SCANNER_URL, SESSION_COOKIE, SIGNED_IN_COOKIE } from "@/lib/scanner";

// Behind a proxy req.url is http://localhost:3000/..., so redirect to the public address when it is set.
const PUBLIC_BASE = process.env.NEXT_PUBLIC_SITE_URL;

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const base = PUBLIC_BASE ?? req.url;
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, base));
  if (!/^[\w-]{20,100}$/.test(token)) return fail("link");
  const headers: Record<string, string> = { "x-api-key": SCANNER_API_KEY, "content-type": "application/json" };
  const ip = clientIp(req);
  if (ip) headers["x-client-ip"] = ip;
  try {
    const res = await fetch(`${SCANNER_URL}/api/account/verify`, { method: "POST", headers, body: JSON.stringify({ token }), cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return fail("link");
    const { session, owner } = (await res.json()) as { session: string; owner?: boolean };
    const out = NextResponse.redirect(new URL(owner ? "/orders" : "/account", base));
    out.cookies.set(SESSION_COOKIE, session, {
      httpOnly: true,
      secure: new URL(base).protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 3600,
    });
    out.cookies.set(SIGNED_IN_COOKIE, "1", { secure: new URL(base).protocol === "https:", sameSite: "lax", path: "/", maxAge: 30 * 24 * 3600 });
    out.headers.set("cache-control", "no-store");
    return out;
  } catch {
    return fail("busy");
  }
}
