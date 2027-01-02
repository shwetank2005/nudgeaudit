/**
 * Proxies /api/pay/* to the scanner service.
 * - config, order, verify: from our own pages (same-origin check, JSON).
 * - webhook: from Razorpay's servers. The body is passed on byte for byte with its
 *   signature header, because the scanner checks the signature over the raw body.
 */
import { type NextRequest, NextResponse } from "next/server";
import { clientIp, SCANNER_API_KEY, SCANNER_URL } from "@/lib/scanner";
import { site } from "@/lib/site";

const ALLOWED_HOSTS = new Set([new URL(site.url).host, `www.${new URL(site.url).host}`]);
const ROUTES = new Set(["config", "order", "verify", "webhook"]);

type Ctx = { params: Promise<{ path: string[] }> };

async function forward(req: NextRequest, ctx: Ctx, method: "GET" | "POST") {
  const parts = (await ctx.params).path;
  const route = parts.length === 1 ? parts[0] : "";
  if (!ROUTES.has(route) || (route === "config") !== (method === "GET")) return NextResponse.json({ error: "not found" }, { status: 404 });
  const headers: Record<string, string> = { "x-api-key": SCANNER_API_KEY };
  const ip = clientIp(req);
  if (ip) headers["x-client-ip"] = ip;
  let body: string | undefined;
  if (method === "POST") {
    body = await req.text();
    headers["content-type"] = "application/json";
    if (route === "webhook") {
      if (body.length > 256 * 1024) return NextResponse.json({ error: "too large" }, { status: 413 });
      const sig = req.headers.get("x-razorpay-signature");
      if (!sig) return NextResponse.json({ error: "missing signature" }, { status: 400 });
      headers["x-razorpay-signature"] = sig;
    } else {
      if (body.length > 8192) return NextResponse.json({ error: "too large" }, { status: 413 });
      const origin = req.headers.get("origin");
      let host = "";
      try {
        host = origin ? new URL(origin).host : "";
      } catch {
        /* malformed Origin */
      }
      if (!host || !(ALLOWED_HOSTS.has(host) || host === req.nextUrl.host)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }
  let res: Response;
  try {
    res = await fetch(`${SCANNER_URL}/api/pay/${route}`, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(25_000) });
  } catch {
    return NextResponse.json({ error: "Our server is busy. Please try again in a minute." }, { status: 503 });
  }
  return new NextResponse(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json", "cache-control": "no-store" } });
}

export const GET = (req: NextRequest, ctx: Ctx) => forward(req, ctx, "GET");
export const POST = (req: NextRequest, ctx: Ctx) => forward(req, ctx, "POST");
