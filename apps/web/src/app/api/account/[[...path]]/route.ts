/**
 * Proxies /api/account/* to the scanner service, passing the session cookie as
 * x-session. The cookie is httpOnly, so page scripts never see the token.
 */
import { type NextRequest, NextResponse } from "next/server";
import { clientIp, SCANNER_API_KEY, SCANNER_URL, SESSION_COOKIE, SIGNED_IN_COOKIE } from "@/lib/scanner";
import { site } from "@/lib/site";

// Behind Caddy the app listens on 127.0.0.1:3000, so its own idea of its host is not the public one.
const ALLOWED_HOSTS = new Set([new URL(site.url).host, `www.${new URL(site.url).host}`]);

type Ctx = { params: Promise<{ path?: string[] }> };

async function forward(req: NextRequest, ctx: Ctx, method: "GET" | "POST" | "PUT" | "DELETE") {
  const parts = (await ctx.params).path ?? [];
  if (!parts.length || parts.length > 5 || parts.some((p) => !/^[\w.-]+$/.test(p))) return NextResponse.json({ error: "not found" }, { status: 404 });
  // Sign-in links are redeemed by /auth/verify, never from the browser.
  if (parts[0] === "verify") return NextResponse.json({ error: "not found" }, { status: 404 });
  // Cross-site requests can't change anything: the browser always sends Origin on these methods.
  if (method !== "GET") {
    const origin = req.headers.get("origin");
    let host = "";
    try {
      host = origin ? new URL(origin).host : "";
    } catch {
      /* malformed Origin */
    }
    if (!host || !(ALLOWED_HOSTS.has(host) || host === req.nextUrl.host)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const headers: Record<string, string> = { "x-api-key": SCANNER_API_KEY };
  const session = req.cookies.get(SESSION_COOKIE)?.value;
  if (session) headers["x-session"] = session;
  const ip = clientIp(req);
  if (ip) headers["x-client-ip"] = ip;
  let body: string | undefined;
  if (method === "POST" || method === "PUT") {
    headers["content-type"] = "application/json";
    body = await req.text();
    if (body.length > 8192) return NextResponse.json({ error: "too large" }, { status: 413 });
  }
  let res: Response;
  try {
    res = await fetch(`${SCANNER_URL}/api/account/${parts.join("/")}`, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch {
    return NextResponse.json({ error: "Our server is busy. Please try again in a minute." }, { status: 503 });
  }
  const out = new Headers({ "cache-control": "no-store" });
  for (const h of ["content-type", "content-disposition", "retry-after"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  const response = new NextResponse(res.body, { status: res.status, headers: out });
  // Keep the header's "Your account" flag in step with a working session (covers sessions made before the flag existed).
  if (parts[0] === "me" && res.ok && !req.cookies.get(SIGNED_IN_COOKIE)) {
    response.cookies.set(SIGNED_IN_COOKIE, "1", { secure: req.headers.get("x-forwarded-proto") === "https" || site.url.startsWith("https:"), sameSite: "lax", path: "/", maxAge: 30 * 24 * 3600 });
  }
  if (parts[0] === "logout" || res.status === 401) {
    response.cookies.delete(SESSION_COOKIE);
    response.cookies.delete(SIGNED_IN_COOKIE);
  }
  return response;
}

export const GET = (req: NextRequest, ctx: Ctx) => forward(req, ctx, "GET");
export const POST = (req: NextRequest, ctx: Ctx) => forward(req, ctx, "POST");
export const PUT = (req: NextRequest, ctx: Ctx) => forward(req, ctx, "PUT");
export const DELETE = (req: NextRequest, ctx: Ctx) => forward(req, ctx, "DELETE");
