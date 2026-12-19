/** The live badge stores embed: it shows "Expired" or "Withdrawn" when that happens. */
import { SCANNER_API_KEY, SCANNER_URL } from "@/lib/scanner";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^NA-\d{4}-[0-9A-F]{6}$/.test(id)) return new Response("Not found", { status: 404 });
  try {
    const res = await fetch(`${SCANNER_URL}/api/verify/${id}/badge.svg`, { headers: { "x-api-key": SCANNER_API_KEY }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return new Response("Not found", { status: 404 });
    return new Response(await res.text(), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=3600" } });
  } catch {
    return new Response("Unavailable", { status: 503 });
  }
}
