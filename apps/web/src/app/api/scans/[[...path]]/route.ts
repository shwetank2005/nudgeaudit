/**
 * Proxies /api/scans/* to the scanner service so its address and API key stay
 * on the server. Screenshots are streamed through the same route.
 */
import { SCANNER_API_KEY, SCANNER_URL } from "@/lib/scanner";
import { site } from "@/lib/site";

type Ctx = { params: Promise<{ path?: string[] }> };

function target(path: string[] | undefined): string | null {
  const parts = path ?? [];
  // Allowed shapes: [], [id], [id, "unlock"], [id, "shots", file]
  if (parts.some((p) => !/^[\w.-]+$/.test(p))) return null;
  if (parts.length > 3) return null;
  return `${SCANNER_URL}/api/scans${parts.length ? `/${parts.join("/")}` : ""}`;
}

async function forward(req: Request, ctx: Ctx, method: "GET" | "POST") {
  const { path } = await ctx.params;
  const url = target(path);
  if (!url) return Response.json({ error: "not found" }, { status: 404 });
  const headers: Record<string, string> = { "x-api-key": SCANNER_API_KEY };
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  if (ip) headers["x-client-ip"] = ip;
  let body: string | undefined;
  if (method === "POST") {
    headers["content-type"] = "application/json";
    body = await req.text();
    if (body.length > 4096) return Response.json({ error: "too large" }, { status: 413 });
  }
  try {
    const res = await fetch(url, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const out = new Headers();
    for (const h of ["content-type", "cache-control", "retry-after"]) {
      const v = res.headers.get(h);
      if (v) out.set(h, v);
    }
    if (!out.has("cache-control")) out.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, headers: out });
  } catch {
    return Response.json({ error: "The scanner is busy or unreachable. Please try again in a minute." }, { status: 503 });
  }
}

export async function GET(req: Request, ctx: Ctx) {
  return forward(req, ctx, "GET");
}

export async function POST(req: Request, ctx: Ctx) {
  if (!site.freeScanOpen) return Response.json({ error: "Free scans open very soon." }, { status: 503 });
  return forward(req, ctx, "POST");
}
